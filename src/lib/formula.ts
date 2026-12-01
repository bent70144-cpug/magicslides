// Spreadsheet formula engine — tokenizer, recursive-descent parser and evaluator.
// Shared by the sheet editor (live values) and the server (validation + XLSX export).
// Pure TypeScript, no DOM or node dependencies.

import { WorksheetContent } from './types';

export type FormulaValue = number | string | boolean;

export const ERRORS = {
  div0: '#DIV/0!',
  value: '#VALUE!',
  name: '#NAME?',
  ref: '#REF!',
  cycle: '#CYCLE!',
  parse: '#ERROR!',
} as const;

export class FormulaError extends Error {
  constructor(public readonly kind: keyof typeof ERRORS) {
    super(ERRORS[kind]);
  }
}

const ERROR_VALUES: string[] = Object.values(ERRORS);

export function isFormulaError(v: unknown): boolean {
  return typeof v === 'string' && ERROR_VALUES.includes(v);
}

// ------------------------------------------------------------------
// Context: resolves cell references to raw values
// ------------------------------------------------------------------

export interface FormulaContext {
  /** raw value at (1-based) row/col; sheet === null means "current sheet" */
  cell(sheet: string | null, row: number, col: number): string | number | undefined;
  /** names of all sheets in the workbook (for name resolution) */
  sheetNames(): string[];
}

// ------------------------------------------------------------------
// Tokenizer
// ------------------------------------------------------------------

type TokKind = 'num' | 'str' | 'ref' | 'name' | 'sheet' | 'op' | 'lp' | 'rp' | 'comma' | 'colon';
interface Tok { kind: TokKind; v: string }

const OPERATORS = ['>=', '<=', '<>', '=', '>', '<', '+', '-', '*', '/', '^', '&', '%'];

function tokenize(src: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') { i++; continue; }
    // string literal
    if (c === '"') {
      let j = i + 1, out = '';
      while (j < n) {
        if (src[j] === '"') {
          if (src[j + 1] === '"') { out += '"'; j += 2; continue; }
          break;
        }
        out += src[j]; j++;
      }
      if (j >= n) throw new FormulaError('parse');
      toks.push({ kind: 'str', v: out });
      i = j + 1;
      continue;
    }
    // number
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] ?? ''))) {
      let j = i;
      while (j < n && /[0-9.]/.test(src[j])) j++;
      if (src[j] === 'e' || src[j] === 'E') {
        j++;
        if (src[j] === '+' || src[j] === '-') j++;
        while (j < n && /[0-9]/.test(src[j])) j++;
      }
      toks.push({ kind: 'num', v: src.slice(i, j) });
      i = j;
      continue;
    }
    // sheet-qualified ref: 'Sheet name'!A1 or Sheetname!A1
    if (c === "'") {
      let j = i + 1, out = '';
      while (j < n) {
        if (src[j] === "'") {
          if (src[j + 1] === "'") { out += "'"; j += 2; continue; }
          break;
        }
        out += src[j]; j++;
      }
      if (src[j] !== "'") throw new FormulaError('parse');
      j++;
      if (src[j] !== '!') throw new FormulaError('parse');
      toks.push({ kind: 'sheet', v: out });
      i = j + 1;
      continue;
    }
    if (/[A-Za-z_$]/.test(c)) {
      // bare sheet prefix (letters followed by !) or function name / TRUE / FALSE
      let j = i;
      while (j < n && /[A-Za-z0-9_$.]/.test(src[j])) j++;
      let word = src.slice(i, j);
      if (src[j] === '!') {
        toks.push({ kind: 'sheet', v: word });
        i = j + 1;
        continue;
      }
      // cell ref? e.g. A1, AB12, $A$1
      const ref = word.match(/^(\$?)([A-Za-z]{1,3})(\$?)(\d{1,7})$/);
      if (ref) {
        toks.push({ kind: 'ref', v: word.toUpperCase().replace(/\$/g, '') });
        i = j;
        continue;
      }
      toks.push({ kind: 'name', v: word.toUpperCase() });
      i = j;
      continue;
    }
    if (c === '(') { toks.push({ kind: 'lp', v: c }); i++; continue; }
    if (c === ')') { toks.push({ kind: 'rp', v: c }); i++; continue; }
    if (c === ',') { toks.push({ kind: 'comma', v: c }); i++; continue; }
    if (c === ':') { toks.push({ kind: 'colon', v: c }); i++; continue; }
    const op = OPERATORS.find(o => src.startsWith(o, i));
    if (op) { toks.push({ kind: 'op', v: op }); i += op.length; continue; }
    throw new FormulaError('parse');
  }
  return toks;
}

// ------------------------------------------------------------------
// Parser / evaluator (AST-free direct evaluation)
// ------------------------------------------------------------------

class Parser {
  pos = 0;
  constructor(private toks: Tok[], private ctx: FormulaContext) {}

  private peek(): Tok | undefined { return this.toks[this.pos]; }
  private next(): Tok | undefined { return this.toks[this.pos++]; }
  private expect(kind: TokKind): Tok {
    const t = this.next();
    if (!t || t.kind !== kind) throw new FormulaError('parse');
    return t;
  }

  /** entry point */
  parse(): FormulaValue { return this.expr(); }

  // precedence: comparison < concat < additive < multiplicative < power < unary < postfix %
  private expr(): FormulaValue {
    let left = this.concat();
    while (true) {
      const t = this.peek();
      if (t && t.kind === 'op' && ['=', '<>', '>', '<', '>=', '<='].includes(t.v)) {
        this.next();
        const right = this.concat();
        left = compare(t.v, left, right);
      } else return left;
    }
  }

  private concat(): FormulaValue {
    let left = this.additive();
    while (true) {
      const t = this.peek();
      if (t && t.kind === 'op' && t.v === '&') {
        this.next();
        const right = this.additive();
        left = `${stringify(left)}${stringify(right)}`;
      } else return left;
    }
  }

  private additive(): FormulaValue {
    let left = this.multiplicative();
    while (true) {
      const t = this.peek();
      if (t && t.kind === 'op' && (t.v === '+' || t.v === '-')) {
        this.next();
        const right = this.multiplicative();
        left = t.v === '+' ? numericAdd(left, right) : numericSub(left, right);
      } else return left;
    }
  }

  private multiplicative(): FormulaValue {
    let left = this.power();
    while (true) {
      const t = this.peek();
      if (t && t.kind === 'op' && (t.v === '*' || t.v === '/')) {
        this.next();
        const right = this.power();
        if (t.v === '*') left = numericMul(left, right);
        else left = numericDiv(left, right);
      } else return left;
    }
  }

  private power(): FormulaValue {
    const base = this.unary();
    const t = this.peek();
    if (t && t.kind === 'op' && t.v === '^') {
      this.next();
      const exp = this.power(); // right associative
      return Math.pow(toNumber(base), toNumber(exp));
    }
    return base;
  }

  private unary(): FormulaValue {
    const t = this.peek();
    if (t && t.kind === 'op' && t.v === '-') {
      this.next();
      return -toNumber(this.unary());
    }
    if (t && t.kind === 'op' && t.v === '+') {
      this.next();
      return toNumber(this.unary());
    }
    return this.postfix();
  }

  private postfix(): FormulaValue {
    let val = this.primary();
    while (true) {
      const t = this.peek();
      if (t && t.kind === 'op' && t.v === '%') {
        this.next();
        val = toNumber(val) / 100;
      } else return val;
    }
  }

  private primary(): FormulaValue {
    const t = this.next();
    if (!t) throw new FormulaError('parse');
    if (t.kind === 'num') return Number(t.v);
    if (t.kind === 'str') return t.v;
    if (t.kind === 'ref') return this.refValue(null, t.v);
    if (t.kind === 'sheet') {
      const sheetName = t.v;
      const refTok = this.next();
      if (!refTok || refTok.kind !== 'ref') throw new FormulaError('parse');
      return this.refValue(sheetName, refTok.v);
    }
    if (t.kind === 'name') {
      if (t.v === 'TRUE') return true;
      if (t.v === 'FALSE') return false;
      return this.callFn(t.v);
    }
    if (t.kind === 'lp') {
      const v = this.expr();
      this.expect('rp');
      return v;
    }
    throw new FormulaError('parse');
  }

  /** cell reference or range — returns value or flattens a 1x1 range */
  private refValue(sheet: string | null, ref: string): FormulaValue {
    const range = this.tryRange(sheet, ref);
    if (range) {
      if (range.length === 1) return range[0];
      throw new FormulaError('value'); // bare multi-cell range outside a function
    }
    return this.cellValue(sheet, ref);
  }

  /** if the next token is `:ref`, collect the whole range */
  private tryRange(sheet: string | null, first: string): FormulaValue[] | null {
    const t = this.peek();
    if (!t || t.kind !== 'colon') return null;
    // look ahead for second ref
    const save = this.pos;
    this.next();
    const second = this.next();
    if (!second || second.kind !== 'ref') {
      this.pos = save;
      return null;
    }
    return this.rangeValues(sheet, first, second.v);
  }

  private cellValue(sheet: string | null, ref: string): FormulaValue {
    const { row, col } = parseRef(ref);
    const raw = this.ctx.cell(sheet, row, col);
    if (raw === undefined) return 0;
    return rawToValue(raw);
  }

  private rangeValues(sheet: string | null, a: string, b: string): FormulaValue[] {
    const pa = parseRef(a);
    const pb = parseRef(b);
    const r1 = Math.min(pa.row, pb.row), r2 = Math.max(pa.row, pb.row);
    const c1 = Math.min(pa.col, pb.col), c2 = Math.max(pa.col, pb.col);
    if ((r2 - r1 + 1) * (c2 - c1 + 1) > 20000) throw new FormulaError('ref');
    const out: FormulaValue[] = [];
    for (let r = r1; r <= r2; r++) {
      for (let c = c1; c <= c2; c++) {
        const raw = this.ctx.cell(sheet, r, c);
        if (raw !== undefined) out.push(rawToValue(raw));
      }
    }
    return out;
  }

  private callFn(name: string): FormulaValue {
    this.expect('lp');
    // IF / IFERROR / AND / OR evaluate lazily where needed
    if (name === 'IF') {
      const cond = this.expr();
      this.expect('comma');
      const then = this.expr();
      const t = this.peek();
      let els: FormulaValue = false;
      if (t && t.kind === 'comma') {
        this.next();
        els = this.expr();
      }
      this.expect('rp');
      return cond === true || (typeof cond === 'number' && cond !== 0) ? then : els;
    }
    if (name === 'IFERROR') {
      // argument errors must be caught, not thrown — evaluate the first arg
      // through a guarded wrapper that converts FormulaError to its error string
      const first = this.guardedArg();
      this.expect('comma');
      const fallback = this.expr();
      this.expect('rp');
      if (isFormulaError(first)) return fallback;
      return first;
    }
    // eager args: flat list, ranges stay flattened
    const args: (FormulaValue | FormulaValue[])[] = [];
    if (this.peek()?.kind !== 'rp') {
      args.push(this.fnArg());
      while (this.peek()?.kind === 'comma') {
        this.next();
        args.push(this.fnArg());
      }
    }
    this.expect('rp');
    return applyFn(name, args);
  }

  /** function argument that traps formula errors (for IFERROR) */
  private guardedArg(): FormulaValue {
    try {
      return this.fnArg() as FormulaValue;
    } catch (err) {
      if (err instanceof FormulaError) return ERRORS[err.kind];
      throw err;
    }
  }

  /** function argument: value or range (range collects as flat list) */
  private fnArg(): FormulaValue | FormulaValue[] {
    const t = this.peek();
    if (!t) throw new FormulaError('parse');
    if (t.kind === 'ref') {
      this.next();
      const range = this.tryRange(null, t.v);
      if (range) return range;
      return this.cellValue(null, t.v);
    }
    if (t.kind === 'sheet') {
      this.next();
      const refTok = this.next();
      if (!refTok || refTok.kind !== 'ref') throw new FormulaError('parse');
      const range = this.tryRange(t.v, refTok.v);
      if (range) return range;
      return this.cellValue(t.v, refTok.v);
    }
    return this.expr();
  }
}

// ------------------------------------------------------------------
// Function library
// ------------------------------------------------------------------

function flatten(args: (FormulaValue | FormulaValue[])[]): FormulaValue[] {
  return args.flat();
}

function numbers(args: (FormulaValue | FormulaValue[])[]): number[] {
  return flatten(args)
    .filter(v => typeof v === 'number' || (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))))
    .map(v => typeof v === 'number' ? v : Number(v));
}

function applyFn(name: string, rawArgs: (FormulaValue | FormulaValue[])[]): FormulaValue {
  // Excel semantics: an error value inside any argument propagates
  const flatArgs = flatten(rawArgs);
  const errorArg = flatArgs.find(v => isFormulaError(v));
  if (errorArg !== undefined) return errorArg;

  const fns: Record<string, (args: (FormulaValue | FormulaValue[])[]) => FormulaValue> = {
    SUM: a => numbers(a).reduce((x, y) => x + y, 0),
    AVERAGE: a => { const ns = numbers(a); if (!ns.length) throw new FormulaError('div0'); return ns.reduce((x, y) => x + y, 0) / ns.length; },
    MIN: a => { const ns = numbers(a); return ns.length ? Math.min(...ns) : 0; },
    MAX: a => { const ns = numbers(a); return ns.length ? Math.max(...ns) : 0; },
    COUNT: a => numbers(a).length,
    COUNTA: a => flatten(a).filter(v => v !== '' && v !== undefined && v !== null).length,
    ROUND: a => { const ns = flatten(a).map(toNumber); const d = ns.length > 1 ? Math.floor(ns[1]) : 0; const p = 10 ** d; return Math.round(ns[0] * p) / p; },
    ABS: a => Math.abs(toNumber(flatten(a)[0])),
    SQRT: a => { const v = toNumber(flatten(a)[0]); if (v < 0) throw new FormulaError('value'); return Math.sqrt(v); },
    POWER: a => { const ns = flatten(a).map(toNumber); return Math.pow(ns[0], ns[1]); },
    AND: a => flatten(a).every(v => truthy(v)),
    OR: a => flatten(a).some(v => truthy(v)),
    NOT: a => !truthy(flatten(a)[0]),
    CONCAT: a => flatten(a).map(stringify).join(''),
    CONCATENATE: a => flatten(a).map(stringify).join(''),
    LEN: a => String(flatten(a)[0] ?? '').length,
    UPPER: a => String(flatten(a)[0] ?? '').toUpperCase(),
    LOWER: a => String(flatten(a)[0] ?? '').toLowerCase(),
    LEFT: a => { const ns = flatten(a); return String(ns[0] ?? '').slice(0, Math.floor(toNumber(ns[1] ?? 1))); },
    RIGHT: a => { const ns = flatten(a); const s = String(ns[0] ?? ''); const k = Math.floor(toNumber(ns[1] ?? 1)); return k >= s.length ? s : s.slice(s.length - k); },
    MOD: a => { const ns = flatten(a).map(toNumber); if (ns[1] === 0) throw new FormulaError('div0'); return ns[0] % ns[1]; },
    INT: a => Math.floor(toNumber(flatten(a)[0])),
    PI: () => Math.PI,
  };
  const fn = fns[name];
  if (!fn) throw new FormulaError('name');
  return fn(rawArgs);
}

// ------------------------------------------------------------------
// Small helpers
// ------------------------------------------------------------------

function truthy(v: FormulaValue): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'string') return v !== '' && v !== 'FALSE';
  return false;
}

function stringify(v: FormulaValue): string {
  if (typeof v === 'number') return formatNumber(v);
  return String(v);
}

export function formatNumber(n: number): string {
  if (Number.isInteger(n)) return String(n);
  return String(Math.round(n * 1e8) / 1e8);
}

function rawToValue(raw: string | number): FormulaValue {
  if (typeof raw === 'number') return raw;
  const s = raw.trim();
  if (s === '') return '';
  if (s === 'TRUE') return true;
  if (s === 'FALSE') return false;
  if (Number.isFinite(Number(s))) return Number(s);
  return raw;
}

function toNumber(v: FormulaValue): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string') {
    const n = Number(v.trim());
    if (Number.isFinite(n) && v.trim() !== '') return n;
  }
  throw new FormulaError('value');
}

function numericAdd(a: FormulaValue, b: FormulaValue): FormulaValue {
  // Excel semantics: '+' on a non-numeric string is #VALUE!; use '&' to concat
  return toNumber(a) + toNumber(b);
}
function numericSub(a: FormulaValue, b: FormulaValue): number { return toNumber(a) - toNumber(b); }
function numericMul(a: FormulaValue, b: FormulaValue): number { return toNumber(a) * toNumber(b); }
function numericDiv(a: FormulaValue, b: FormulaValue): number {
  const d = toNumber(b);
  if (d === 0) throw new FormulaError('div0');
  return toNumber(a) / d;
}

function compare(op: string, a: FormulaValue, b: FormulaValue): boolean {
  let x: FormulaValue = a, y: FormulaValue = b;
  if (typeof a === 'string' && typeof b === 'string') {
    x = a.toLowerCase(); y = b.toLowerCase();
  } else if (typeof a !== 'string' && typeof b !== 'string') {
    x = toNumber(a); y = toNumber(b);
  } else {
    // mixed: string > number in Excel; keep simple string compare
    x = stringify(a); y = stringify(b);
  }
  switch (op) {
    case '=': return x === y;
    case '<>': return x !== y;
    case '>': return x > y;
    case '<': return x < y;
    case '>=': return x >= y;
    case '<=': return x <= y;
    default: return false;
  }
}

// ------------------------------------------------------------------
// Public API
// ------------------------------------------------------------------

export function colLetters(col: number): string {
  let s = '';
  let c = col;
  while (c > 0) {
    const m = (c - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    c = Math.floor((c - 1) / 26);
  }
  return s || 'A';
}

export function parseRef(ref: string): { row: number; col: number } {
  const m = ref.match(/^([A-Z]+)(\d+)$/);
  if (!m) throw new FormulaError('ref');
  let col = 0;
  for (const ch of m[1]) col = col * 26 + (ch.charCodeAt(0) - 64);
  return { row: Number(m[2]), col };
}

export function cellLabel(row: number, col: number): string {
  return `${colLetters(col)}${row}`;
}

/** Evaluate a formula body (without the leading '='). Formula errors are
 *  returned as their error-string values (matching Excel semantics) instead of
 *  thrown; use evalFormulaStrict when throwing is needed. */
export function evalFormula(body: string, ctx: FormulaContext): FormulaValue {
  try {
    return evalFormulaStrict(body, ctx);
  } catch (err) {
    if (err instanceof FormulaError) return ERRORS[err.kind];
    return ERRORS.parse;
  }
}

/** Throwing variant used internally where errors must propagate. */
function evalFormulaStrict(body: string, ctx: FormulaContext): FormulaValue {
  const toks = tokenize(body);
  if (toks.length === 0) throw new FormulaError('parse');
  const p = new Parser(toks, ctx);
  const v = p.parse();
  if (p.pos !== toks.length) throw new FormulaError('parse'); // trailing garbage
  return v;
}

/** Evaluate a raw cell value; non-formulas pass through. Never throws. */
export function evalCell(raw: string | number | undefined, ctx: FormulaContext): FormulaValue {
  if (raw === undefined) return 0;
  if (typeof raw === 'number') return raw;
  const s = raw.trim();
  if (s.startsWith('=')) {
    try {
      return evalFormula(s.slice(1), ctx);
    } catch (err) {
      if (err instanceof FormulaError) return ERRORS[err.kind];
      return ERRORS.parse;
    }
  }
  return rawToValue(raw);
}

// ------------------------------------------------------------------
// Whole-workbook computation with memoization + cycle detection
// ------------------------------------------------------------------

export interface ComputedWorkbook {
  /** computed value per sheet per row/col (parallel to sheets[i].rows) */
  grids: FormulaValue[][][];
  /** error cells: [sheetName, label, errorValue] */
  errors: { sheet: string; cell: string; error: string; formula: string }[];
}

export function computeWorkbook(sheets: WorksheetContent[]): ComputedWorkbook {
  const names = sheets.map(s => s.name || 'Sheet1');
  const memo = new Map<string, FormulaValue>();
  const inProgress = new Set<string>();
  const errors: ComputedWorkbook['errors'] = [];

  const rawAt = (sheetIdx: number, row: number, col: number): string | number | undefined => {
    const sheet = sheets[sheetIdx];
    const r = sheet.rows[row - 1];
    return r ? r[col - 1] : undefined;
  };

  const key = (sheetIdx: number, row: number, col: number) => `${sheetIdx}!${row}!${col}`;

  const computeCell = (sheetIdx: number, row: number, col: number): FormulaValue => {
    const k = key(sheetIdx, row, col);
    const cached = memo.get(k);
    if (cached !== undefined) return cached;
    if (inProgress.has(k)) return ERRORS.cycle;
    const raw = rawAt(sheetIdx, row, col);
    if (raw === undefined) { memo.set(k, 0); return 0; }
    if (typeof raw !== 'string' || !raw.trim().startsWith('=')) {
      const v = rawToValue(raw);
      memo.set(k, v);
      return v;
    }
    inProgress.add(k);
    const ctx: FormulaContext = {
      cell: (sheetName, r, c) => {
        const idx = sheetName === null ? sheetIdx : resolveSheet(sheetName);
        if (idx < 0) throw new FormulaError('ref');
        // computing a referenced formula cell recursively
        const rawRef = rawAt(idx, r, c);
        if (rawRef === undefined) return undefined;
        if (typeof rawRef === 'string' && rawRef.trim().startsWith('=')) {
          return computeCell(idx, r, c) as string | number;
        }
        return rawRef;
      },
      sheetNames: () => names,
    };
    let value: FormulaValue;
    try {
      value = evalFormula(raw.trim().slice(1), ctx);
      if (typeof value === 'number' && !Number.isFinite(value)) value = ERRORS.parse;
    } catch (err) {
      value = err instanceof FormulaError ? ERRORS[err.kind] : ERRORS.parse;
    }
    inProgress.delete(k);
    memo.set(k, value);
    return value;
  };

  const resolveSheet = (name: string): number => {
    const target = name.trim().toLowerCase();
    return names.findIndex(n => n.toLowerCase() === target);
  };

  const grids: (FormulaValue[])[][] = sheets.map(() => []);
  sheets.forEach((sheet, si) => {
    sheet.rows.forEach((row, ri) => {
      const out: FormulaValue[] = [];
      row.forEach((cell, ci) => {
        const v = computeCell(si, ri + 1, ci + 1);
        out.push(v);
        if (typeof cell === 'string' && cell.trim().startsWith('=') && isFormulaError(v)) {
          errors.push({ sheet: names[si], cell: cellLabel(ri + 1, ci + 1), error: String(v), formula: cell.trim() });
        }
      });
      grids[si].push(out);
    });
  });

  return { grids, errors };
}

/** Display value for one cell of a computed workbook. */
export function displayValue(v: FormulaValue): string {
  if (typeof v === 'number') return formatNumber(v);
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  return v;
}
