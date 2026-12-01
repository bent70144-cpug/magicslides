'use client';

import { useMemo, useState } from 'react';
import {
  ArrowDownAZ, ArrowUpAZ, BarChart3, Copy, Filter, Plus, Sigma, Trash2, X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useApp } from '@/store/app-store';
import { ChartKind, CHART_KINDS, SheetContent, StoredDoc, WorksheetContent, migrateSheetContent } from '@/lib/types';
import { computeWorkbook, displayValue, isFormulaError, cellLabel } from '@/lib/formula';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

type Cell = string | number;
type SortDir = 'asc' | 'desc';

// Spreadsheet editor: multi-worksheet tabs, formula bar with live evaluation,
// cell editing, row/column ops, sorting, filtering, charts and error highlighting.

export function SheetEditor({ doc }: { doc: StoredDoc }) {
  const updateContent = useApp(s => s.updateContent);

  // migrate legacy single-sheet content on first render
  const content = useMemo<SheetContent>(
    () => migrateSheetContent(doc.content),
    [doc.content],
  );
  const sheets = content.sheets;

  const [activeSheet, setActiveSheet] = useState(0);
  const [active, setActive] = useState<{ r: number; c: number } | null>(null);
  const [editing, setEditing] = useState<{ r: number; c: number } | null>(null);
  const [filterText, setFilterText] = useState('');

  const idx = Math.min(activeSheet, sheets.length - 1);
  const sheet = sheets[idx] ?? { name: 'Sheet1', headers: [], rows: [] };
  const headers = sheet.headers;
  const rows = sheet.rows;

  const update = (patch: Partial<SheetContent>) => updateContent({ sheets: sheets, ...patch });
  const updateSheet = (si: number, patch: Partial<WorksheetContent>) => {
    const next = sheets.map((s, i) => (i === si ? { ...s, ...patch } : s));
    updateContent({ sheets: next });
  };

  // live computation of all formulas in the workbook
  const computed = useMemo(() => computeWorkbook(sheets), [sheets]);
  const grid = computed.grids[idx] ?? [];
  const errorCells = useMemo(
    () => new Set(computed.errors.filter(e => sheets[e.sheet] ? true : false).map(e => `${e.sheet}!${e.cell}`)),
    [computed, sheets],
  );

  const setCell = (r: number, c: number, raw: string) => {
    const value: Cell = raw !== '' && /^-?\d+(\.\d+)?$/.test(raw.trim()) ? Number(raw) : raw;
    const next = rows.map((row, i) => (i === r ? row.map((cell, j) => (j === c ? value : cell)) : row));
    updateSheet(idx, { rows: next });
  };

  // ---------- row / column ops ----------
  const addRow = () => updateSheet(idx, { rows: [...rows, Array.from({ length: headers.length }, () => '')] });
  const removeRow = (r: number) => updateSheet(idx, { rows: rows.filter((_, i) => i !== r) });
  const addColumn = () => updateSheet(idx, {
    headers: [...headers, `Column ${headers.length + 1}`],
    rows: rows.map(row => [...row, '']),
  });
  const removeColumn = (c: number) => {
    if (headers.length <= 2) return;
    updateSheet(idx, {
      headers: headers.filter((_, j) => j !== c),
      rows: rows.map(row => row.filter((_, j) => j !== c)),
    });
  };

  // ---------- sheet tabs ----------
  const addSheet = () => {
    const name = `Sheet${sheets.length + 1}`;
    updateContent({ sheets: [...sheets, { name, headers: ['Column 1', 'Column 2', 'Column 3'], rows: [['', '', '']] }] });
    setActiveSheet(sheets.length);
  };
  const renameSheet = (name: string) => updateSheet(idx, { name: name.slice(0, 28) || `Sheet${idx + 1}` });
  const duplicateSheet = () => {
    const copy: WorksheetContent = { ...sheet, name: `${sheet.name} copy`.slice(0, 28) };
    const next = [...sheets];
    next.splice(idx + 1, 0, copy);
    updateContent({ sheets: next });
    setActiveSheet(idx + 1);
    toast.success(`Duplicated "${sheet.name}"`);
  };
  const deleteSheet = () => {
    if (sheets.length <= 1) {
      toast.error('A workbook needs at least one sheet.');
      return;
    }
    updateContent({ sheets: sheets.filter((_, i) => i !== idx) });
    setActiveSheet(Math.max(0, idx - 1));
  };

  // ---------- sort & filter ----------
  const sortBy = (c: number, dir: SortDir) => {
    const sorted = [...rows].sort((a, b) => {
      const av = a[c], bv = b[c];
      let cmp: number;
      if (typeof av === 'number' && typeof bv === 'number') cmp = av - bv;
      else cmp = String(av).localeCompare(String(bv), undefined, { numeric: true });
      return dir === 'asc' ? cmp : -cmp;
    });
    updateSheet(idx, { rows: sorted });
    toast.success(`Sorted by "${headers[c]}" (${dir === 'asc' ? 'ascending' : 'descending'})`);
  };

  const filteredRows = useMemo(() => {
    if (!filterText.trim()) return rows.map((row, i) => ({ row, i }));
    const q = filterText.toLowerCase();
    return rows
      .map((row, i) => ({ row, i }))
      .filter(({ row }) => row.some(cell => String(cell).toLowerCase().includes(q)));
  }, [rows, filterText]);

  // ---------- stats footer ----------
  const sums = useMemo(() => {
    return headers.map((_, c) => {
      const values = rows.map(row => row[c]);
      if (values.length > 0 && values.every(v => typeof v === 'number')) {
        return (values as number[]).reduce((a, b) => a + b, 0);
      }
      return null;
    });
  }, [headers, rows]);

  const activeLabel = active ? cellLabel(active.r + 1, active.c + 1) : '—';
  const activeRaw = active ? rows[active.r]?.[active.c] : undefined;
  const activeComputed = active ? grid[active.r]?.[active.c] : undefined;

  const chart = sheet.chart;
  const setChart = (patch: Partial<NonNullable<WorksheetContent['chart']>>) =>
    updateSheet(idx, { chart: { kind: chart?.kind ?? 'bar', data: chart?.data ?? [], caption: chart?.caption, unit: chart?.unit, ...patch } });

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Sheet tabs */}
      <div className="flex items-center gap-1 border-b px-3 py-1.5">
        <div className="scrollbar-slim flex flex-1 items-center gap-0.5 overflow-x-auto">
          {sheets.map((s, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setActiveSheet(i)}
              className={cn(
                'flex shrink-0 items-center gap-1.5 rounded-md border-b-2 px-3 py-1.5 text-xs font-medium transition-colors',
                i === idx
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-transparent text-muted-foreground hover:bg-muted/60 hover:text-foreground',
              )}
              aria-current={i === idx}
              aria-label={`Open sheet ${s.name}`}
            >
              {s.name}
            </button>
          ))}
          <Button variant="ghost" size="sm" className="h-7 shrink-0 gap-1 px-2 text-xs" onClick={addSheet}>
            <Plus className="size-3.5" /> Sheet
          </Button>
        </div>
        <div className="ml-2 flex shrink-0 items-center gap-1">
          <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={duplicateSheet}>
            <Copy className="size-3.5" /> Duplicate
          </Button>
          <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs text-destructive" onClick={deleteSheet}>
            <Trash2 className="size-3.5" /> Delete
          </Button>
        </div>
      </div>

      {/* Toolbar: sheet name, filter, chart, row/col add */}
      <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
        <Input
          value={sheet.name}
          onChange={e => renameSheet(e.target.value)}
          className="h-8 w-44 text-sm font-medium"
          aria-label="Sheet tab name"
        />
        <span className="text-xs text-muted-foreground">
          {rows.length} rows × {headers.length} columns
          {computed.errors.length > 0 && (
            <span className="ml-1 rounded-full bg-red-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-red-600 dark:text-red-400">
              {computed.errors.length} formula error{computed.errors.length > 1 ? 's' : ''}
            </span>
          )}
        </span>

        <div className="ml-auto flex items-center gap-1.5">
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className="h-7 gap-1 px-2 text-xs">
                <Filter className="size-3.5" /> Filter
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-64" align="end">
              <Input
                value={filterText}
                onChange={e => setFilterText(e.target.value)}
                placeholder="Filter rows containing…"
                className="h-8 text-sm"
                aria-label="Filter text"
              />
              <p className="mt-2 text-xs text-muted-foreground">
                {filterText ? `${filteredRows.length} of ${rows.length} rows shown` : 'Showing all rows'}
              </p>
              {filterText && (
                <Button variant="ghost" size="sm" className="mt-2 h-7 gap-1 px-2 text-xs" onClick={() => setFilterText('')}>
                  <X className="size-3" /> Clear
                </Button>
              )}
            </PopoverContent>
          </Popover>

          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className="h-7 gap-1 px-2 text-xs">
                <BarChart3 className="size-3.5" /> Chart
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-72" align="end">
              <div className="space-y-3">
                <div>
                  <p className="mb-1.5 text-xs font-medium text-muted-foreground">Chart type</p>
                  <Select value={chart?.kind ?? 'bar'} onValueChange={v => setChart({ kind: v as ChartKind })}>
                    <SelectTrigger className="h-8 text-sm"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {CHART_KINDS.map(k => <SelectItem key={k} value={k}>{k}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <p className="mb-1.5 text-xs font-medium text-muted-foreground">Build from column</p>
                  <Select
                    value={chart?.data?.[0]?.label ?? ''}
                    onValueChange={colName => {
                      const c = headers.indexOf(colName);
                      if (c < 0) return;
                      // first numeric column provides values; a text column provides labels
                      let labelCol = headers.findIndex((h, ci) => ci !== c && rows.some(r => typeof r[ci] === 'string' && r[ci] !== ''));
                      if (labelCol < 0) labelCol = -1;
                      const data = filteredRows.slice(0, 12).map(({ row }) => ({
                        label: String(labelCol >= 0 ? row[labelCol] : row[0] ?? ''),
                        value: typeof row[c] === 'number' ? row[c] as number : Number(row[c]) || 0,
                      }));
                      setChart({ data });
                      toast.success(`Chart built from "${colName}"`);
                    }}
                  >
                    <SelectTrigger className="h-8 text-sm"><SelectValue placeholder="Pick a numeric column" /></SelectTrigger>
                    <SelectContent>
                      {headers.map((h, c) => (
                        <SelectItem key={h + c} value={h}>
                          {h}{rows.some(r => typeof r[c] === 'number') ? ' (numeric)' : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {chart && chart.data.length > 0 && (
                  <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs text-destructive" onClick={() => updateSheet(idx, { chart: undefined })}>
                    <Trash2 className="size-3" /> Remove chart
                  </Button>
                )}
              </div>
            </PopoverContent>
          </Popover>

          <Button variant="outline" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={addRow}>
            <Plus className="size-3.5" /> Row
          </Button>
          <Button variant="outline" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={addColumn}>
            <Plus className="size-3.5" /> Column
          </Button>
        </div>
      </div>

      {/* Formula bar */}
      <div className="flex items-center gap-2 border-b px-3 py-1.5">
        <span className="w-14 shrink-0 font-mono text-xs text-muted-foreground">{activeLabel}</span>
        <Sigma className="size-3.5 shrink-0 text-muted-foreground" />
        <input
          value={editing ? String(rows[editing.r]?.[editing.c] ?? '') : String(activeRaw ?? '')}
          onChange={e => {
            if (editing) setCell(editing.r, editing.c, e.target.value);
          }}
          onFocus={() => active && setEditing(active)}
          onBlur={() => setEditing(null)}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === 'Tab') {
              setEditing(null);
              (e.target as HTMLInputElement).blur();
            }
          }}
          placeholder="Value or =FORMULA (e.g. =SUM(A1:A5), =AVERAGE(B2:B9), ='Sheet2'!C1)"
          className="h-8 flex-1 bg-transparent px-2 font-mono text-sm outline-none placeholder:font-sans placeholder:text-muted-foreground/70"
          aria-label="Formula bar"
        />
        {active && (
          <span className={cn('shrink-0 font-mono text-xs', isFormulaError(activeComputed) ? 'text-red-500' : 'text-muted-foreground')}>
            = {activeComputed !== undefined ? displayValue(activeComputed) : '—'}
          </span>
        )}
      </div>

      {/* Grid */}
      <div className="scrollbar-slim min-h-0 flex-1 overflow-auto p-4">
        <table className="mb-4 w-max min-w-full border-separate border-spacing-0 text-sm">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 w-10 border-b border-r bg-muted/60 text-center text-xs font-medium text-muted-foreground">
                #
              </th>
              {headers.map((h, c) => (
                <th key={c} className="group relative border-b border-r border-border bg-muted/60 p-0 min-w-[150px]">
                  <div className="flex items-center">
                    <Input
                      value={h}
                      onChange={e => updateSheet(idx, { headers: headers.map((x, j) => (j === c ? e.target.value : x)) })}
                      className="h-9 rounded-none border-0 bg-transparent px-3 text-sm font-semibold shadow-none focus-visible:ring-1"
                      aria-label={`Column ${c + 1} header`}
                    />
                    <div className="absolute right-14 top-0.5 hidden items-center gap-0.5 group-hover:flex">
                      <button
                        type="button"
                        onClick={() => sortBy(c, 'asc')}
                        className="rounded p-0.5 text-muted-foreground hover:text-foreground"
                        aria-label={`Sort by ${h} ascending`}
                      >
                        <ArrowUpAZ className="size-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => sortBy(c, 'desc')}
                        className="rounded p-0.5 text-muted-foreground hover:text-foreground"
                        aria-label={`Sort by ${h} descending`}
                      >
                        <ArrowDownAZ className="size-3" />
                      </button>
                    </div>
                  </div>
                  {headers.length > 2 && (
                    <button
                      type="button"
                      onClick={() => removeColumn(c)}
                      className="absolute right-1 top-1 hidden rounded p-0.5 text-muted-foreground hover:text-destructive group-hover:block"
                      aria-label={`Delete column ${c + 1}`}
                    >
                      <Trash2 className="size-3" />
                    </button>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filteredRows.map(({ row, i: r }) => (
              <tr key={r} className="group/row">
                <td className="sticky left-0 z-10 w-10 border-b border-r bg-muted/30 text-center text-xs tabular-nums text-muted-foreground">
                  <span className="group-hover/row:hidden">{r + 1}</span>
                  <button
                    type="button"
                    onClick={() => removeRow(r)}
                    className="hidden rounded p-1 text-destructive hover:bg-destructive/10 group-hover/row:inline-flex"
                    aria-label={`Delete row ${r + 1}`}
                  >
                    <Trash2 className="size-3" />
                  </button>
                </td>
                {row.map((cell, c) => {
                  const computedValue = grid[r]?.[c];
                  const isError = typeof cell === 'string' && cell.trim().startsWith('=') && isFormulaError(computedValue);
                  const isFormula = typeof cell === 'string' && cell.trim().startsWith('=');
                  // Excel semantics: show the computed value; reveal the raw
                  // formula only while the cell is being edited
                  const editingThis = editing?.r === r && editing?.c === c;
                  const shown = isFormula && !editingThis && computedValue !== undefined
                    ? displayValue(computedValue)
                    : String(cell);
                  return (
                    <td
                      key={c}
                      className={cn(
                        'border-b border-r border-border p-0',
                        active?.r === r && active?.c === c && 'ring-1 ring-inset ring-primary z-[1]',
                      )}
                    >
                      <div
                        onClick={() => setActive({ r, c })}
                        className="contents"
                      >
                        <input
                          value={shown}
                          onChange={e => setCell(r, c, e.target.value)}
                          onFocus={() => { setActive({ r, c }); setEditing({ r, c }); }}
                          onBlur={() => setEditing(null)}
                          className={cn(
                            'h-9 w-full min-w-[150px] bg-transparent px-3 text-sm outline-none',
                            isFormula ? 'font-mono text-primary/90' : typeof cell === 'number' ? 'text-right font-mono tabular-nums' : 'text-left',
                            isError && 'bg-red-500/10 text-red-600 dark:text-red-400',
                            r % 2 === 1 && !isFormula && 'bg-muted/15',
                          )}
                          aria-label={`Row ${r + 1}, column ${c + 1}`}
                        />
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td className="sticky left-0 z-10 w-10 border-r border-t-2 border-primary/70 bg-primary/10 px-2 py-2 text-center">
                <Sigma className="ml-auto size-3.5 text-primary" />
              </td>
              {sums.map((s, c) => (
                <td key={c} className="min-w-[150px] border-r border-t-2 border-primary/70 bg-primary/10 px-3 py-2 text-right">
                  {s !== null ? (
                    <span className="font-mono text-sm font-semibold tabular-nums text-primary">
                      {s.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                    </span>
                  ) : (
                    <span className="text-xs text-muted-foreground/60">—</span>
                  )}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>

        {/* Computed values legend */}
        <p className="mb-6 text-xs text-muted-foreground">
          Formulas evaluate live; errors show in red. Try <code className="rounded bg-muted px-1 py-0.5 font-mono">=SUM(A1:A10)</code>
          {sheets.length > 1 && <> or cross-sheet <code className="rounded bg-muted px-1 py-0.5 font-mono">=&apos;{sheets[0]?.name}&apos;!B2</code></>}
          {errorCells.size > 0 && ' · fix red cells or ask the AI to fix formulas'}.
        </p>
      </div>
    </div>
  );
}
