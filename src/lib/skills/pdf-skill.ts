// PDF skill — report generation guidance, PDF import (text extraction) and
// annotation/model editing.

import zlib from 'zlib';
import { Block, PdfContent } from '../types';
import { SkillDef } from './registry';
import { validatePdf } from '../validate';

export const PDF_SKILL = {
  meta: {
    id: 'pdf',
    docType: 'pdf',
    name: 'PDF Skill',
    description:
      'Creates professional multi-page PDF reports with styled headings, tables, callouts and images. Extracts and analyzes text from existing PDFs and supports annotations, comments and page setup.',
    capabilities: [
      'Prompt-driven formatted reports with title blocks and page numbers',
      'Headings, paragraphs, bullet lists, quotes, callouts, data tables and images',
      'Reader annotations / comments exported as highlighted note boxes',
      'Page setup: A4/Letter, portrait/landscape, margins, page-number footers',
      'Extracts text (with heading heuristics) from existing PDFs for analysis and conversion',
    ],
    operations: [
      'generate report from prompt + outline',
      'import / analyze pdf (text, headings, bullets, tables-as-text)',
      'add / remove annotations and comments',
      'change page size, orientation, margins and footers',
      'AI contextual edits (summarize, rewrite, professionalize)',
      'convert to/from other formats via the harness',
    ],
    dependencies: ['pdfkit', 'zlib (stream decoding)', 'resources/fonts (Noto Sans SC)', 'z-ai-web-dev-sdk'],
    integration: [
      'src/lib/prompts.ts — report prompt builders',
      'src/lib/harness — generation, edit and conversion routing',
      'src/components/editors/pdf-editor.tsx — paper editor, preview and annotations',
      'src/app/api/export — pdf build',
      'src/app/api/render — live pdf preview',
      'src/app/api/import — pdf text extraction',
    ],
    imports: ['.pdf'],
    exportFormat: 'pdf',
    exportMime: 'application/pdf',
  } as SkillDef,

  editGuidance: `You are editing an existing PDF report. Keep the JSON schema EXACTLY: {"title":"...","subtitle":"...","blocks":[...],"annotations":[...],"settings":{...}}.
Block kinds: heading1, heading2, paragraph (inline **bold**, *italic*, [label](url) allowed), bullets (items[]), quote, callout, table (rows[][] with rows[0] the header), image (text = one-line image description).
annotations is a list of {id,text,author?,targetBlock?} comment notes rendered at the end of the PDF; settings stays as-is unless asked. Keep unchanged blocks byte-identical.`,

  validate: validatePdf,

  // ------------------------------------------------------------------
  // Import: best-effort text extraction from an existing PDF
  // ------------------------------------------------------------------
  importPdf,
};

// ------------------------------------------------------------------
// PDF text extraction helpers
// ------------------------------------------------------------------

const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

interface ExtractedLine { size: number; text: string }

/** Decode a PDF literal string body (escapes: \\ \( \) \n \r \t \b \f \ooo). */
function decodePdfString(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (c !== '\\') { out += c; continue; }
    const next = raw[++i];
    if (next === undefined) break;
    if (next === 'n') out += '\n';
    else if (next === 'r') out += '\r';
    else if (next === 't') out += '\t';
    else if (next === 'b') out += '\b';
    else if (next === 'f') out += '\f';
    else if (next >= '0' && next <= '7') {
      let oct = next;
      while (oct.length < 3 && raw[i + 1] >= '0' && raw[i + 1] <= '7') oct += raw[++i];
      out += String.fromCharCode(parseInt(oct, 8));
    } else out += next; // covers \\ \( \) and unknown escapes
  }
  return out;
}

/** Extract (…) literal strings honoring escapes and nested parens. */
function extractStrings(opStream: string): { text: string; start: number; end: number }[] {
  const out: { text: string; start: number; end: number }[] = [];
  let i = 0;
  while (i < opStream.length) {
    if (opStream[i] === '(') {
      let depth = 1, j = i + 1, body = '';
      while (j < opStream.length && depth > 0) {
        const c = opStream[j];
        if (c === '\\') { body += c + (opStream[j + 1] ?? ''); j += 2; continue; }
        if (c === '(') depth++;
        else if (c === ')') { depth--; if (depth === 0) break; }
        body += c;
        j++;
      }
      out.push({ text: decodePdfString(body), start: i, end: j + 1 });
      i = j + 1;
    } else i++;
  }
  return out;
}

/** All PDF objects with their (inflated) streams, keyed by object number.
 *  Streams are located via object headers — the bare word "stream" also
 *  appears as random bytes inside compressed binary data. */
function parseObjects(buf: Buffer): Map<number, { dict: string; stream?: string }> {
  const bin = buf.toString('latin1');
  const objects = new Map<number, { dict: string; stream?: string }>();

  const objRe = /(\d+)\s+\d+\s+obj\b/g;
  let m: RegExpExecArray | null;
  while ((m = objRe.exec(bin)) !== null) {
    const objNum = Number(m[1]);
    const objStart = m.index;
    const objEnd = bin.indexOf('endobj', objStart);
    if (objEnd === -1) continue;
    const objText = bin.slice(objStart, objEnd);

    const streamIdx = objText.search(/stream\r?\n/);
    if (streamIdx === -1) {
      objects.set(objNum, { dict: objText });
    } else {
      const dict = objText.slice(0, streamIdx);
      const marker = objText.slice(streamIdx).match(/stream\r?\n/)?.[0] ?? 'stream\n';
      const dataStart = objStart + streamIdx + marker.length;
      const dataEnd = bin.indexOf('endstream', dataStart);
      if (dataEnd === -1) continue;
      const slice = bin.slice(dataStart, dataEnd);
      let data: Buffer;
      try {
        const bytes = Buffer.from(slice, 'latin1');
        data = /\/FlateDecode/.test(dict) ? zlib.inflateSync(bytes) : bytes;
      } catch {
        try {
          data = zlib.inflateSync(Buffer.from(slice, 'latin1'), { finishFlush: zlib.constants.Z_SYNC_FLUSH });
        } catch {
          data = Buffer.from('');
        }
      }
      objects.set(objNum, { dict, stream: data.toString('latin1') });
      objRe.lastIndex = dataEnd;
    }
  }
  return objects;
}

// ------------------------------------------------------------------
// ToUnicode CMap parsing — maps CID codes (hex) to unicode text.
// Needed for subset fonts (pdfkit and most modern PDF generators).
// ------------------------------------------------------------------

function hexToString(hex: string): string {
  const clean = hex.replace(/\s+/g, '');
  let out = '';
  if (clean.length % 4 === 0) {
    // UTF-16 code units: 4 hex digits each (<0054> = 'T', surrogate pairs ok)
    for (let i = 0; i + 4 <= clean.length; i += 4) {
      out += String.fromCharCode(parseInt(clean.slice(i, i + 4), 16));
    }
  } else {
    // legacy 2-hex-digit codes (<54> = 'T')
    for (let i = 0; i + 2 <= clean.length; i += 2) {
      out += String.fromCharCode(parseInt(clean.slice(i, i + 2), 16));
    }
  }
  return out;
}

/** Parse one CMap stream body into a CID → text table. */
function parseCMap(cmap: string): Map<string, string> {
  const map = new Map<string, string>();

  // bfchar: <cid> <unicode>
  const bfcharBlocks = cmap.match(/beginbfchar([\s\S]*?)endbfchar/g) ?? [];
  for (const block of bfcharBlocks) {
    const pairs = block.match(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g) ?? [];
    for (const pair of pairs) {
      const m = pair.match(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/);
      if (m) map.set(m[1].toUpperCase(), hexToString(m[2]));
    }
  }

  // bfrange: <start> <end> <base> or <start> <end> [<u1> <u2> ...]
  const bfrangeBlocks = cmap.match(/beginbfrange([\s\S]*?)endbfrange/g) ?? [];
  for (const block of bfrangeBlocks) {
    const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
    for (const line of lines) {
      const arrayMatch = line.match(/^<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*\[(.*)\]$/);
      if (arrayMatch) {
        const targets = arrayMatch[3].match(/<([0-9A-Fa-f]+)>/g) ?? [];
        const start = parseInt(arrayMatch[1], 16);
        targets.forEach((t, i) => {
          const cid = start + i;
          map.set(cid.toString(16).toUpperCase().padStart(arrayMatch[1].length, '0'), hexToString(t.slice(1, -1)));
        });
        continue;
      }
      const baseMatch = line.match(/^<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>$/);
      if (baseMatch) {
        const start = parseInt(baseMatch[1], 16);
        const end = parseInt(baseMatch[2], 16);
        const base = parseInt(baseMatch[3], 16);
        for (let cid = start; cid <= end; cid++) {
          map.set(cid.toString(16).toUpperCase().padStart(baseMatch[1].length, '0'), String.fromCharCode(base + (cid - start)));
        }
      }
    }
  }
  return map;
}

/** Resolve per-font CID tables: resource name (/F2) → CID → text.
 *  Walks page resource dicts → font objects → their ToUnicode CMaps. Also
 *  returns a merged table as fallback for unknown fonts. */
function buildFontMaps(objects: Map<number, { dict: string; stream?: string }>): {
  byName: Map<string, Map<string, string>>;
  merged: Map<string, string>;
} {
  const byName = new Map<string, Map<string, string>>();
  const merged = new Map<string, string>();

  // font name → font object number, from every resource dict in the file
  const fontRefs = new Map<string, number>();
  for (const { dict } of objects.values()) {
    const fontDict = dict.match(/\/Font\s*<<([\s\S]*?)>>/);
    if (!fontDict) continue;
    const pairs = fontDict[1].matchAll(/\/(F\d+)\s+(\d+)\s+0\s+R/g);
    for (const [, name, num] of pairs) {
      if (!fontRefs.has(name)) fontRefs.set(name, Number(num));
    }
  }

  for (const [name, num] of fontRefs) {
    const fontObj = objects.get(num);
    if (!fontObj) continue;
    const toUni = fontObj.dict.match(/\/ToUnicode\s+(\d+)\s+0\s+R/)?.[1];
    if (!toUni) continue;
    const cmapObj = objects.get(Number(toUni));
    if (!cmapObj?.stream || !cmapObj.stream.includes('begincmap')) continue;
    const map = parseCMap(cmapObj.stream);
    byName.set(name, map);
    for (const [k, v] of map) {
      if (!merged.has(k)) merged.set(k, v);
    }
  }
  return { byName, merged };
}

/** Decode a PDF hex string into text using the CID table. */
function decodeHexString(hex: string, cids: Map<string, string>): string {
  const clean = hex.replace(/\s+/g, '');
  if (clean.length === 0) return '';
  const digits = clean.length % 4 === 0 ? 4 : 2;
  let out = '';
  for (let i = 0; i + digits <= clean.length; i += digits) {
    const code = clean.slice(i, i + digits).toUpperCase();
    const mapped = cids.get(code) ?? cids.get(code.slice(-2)) ?? cids.get(code.padStart(4, '0'));
    if (mapped) out += mapped;
  }
  return out;
}

/** Lines of text with the font size that showed them. Tracks the active font
 *  resource so each hex string decodes through the correct font's CMap. */
function extractLines(stream: string, fonts: { byName: Map<string, Map<string, string>>; merged: Map<string, string> }): ExtractedLine[] {
  const lines: ExtractedLine[] = [];
  const btBlocks = stream.match(/BT[\s\S]*?ET/g) ?? [stream];
  for (const bt of btBlocks) {
    let size = 0;
    let activeMap = fonts.merged;
    let pending: string[] = [];
    const flush = () => {
      const text = pending.join(' ').trim();
      if (text) lines.push({ size, text });
      pending = [];
    };
    // operators that change the text matrix end the current visual line
    const opRe = /\/(F\d+)\s+([\d.]+)\s+Tf|\(((?:[^()\\]|\\.)*)\)\s*Tj|<([0-9A-Fa-f\s]+)>\s*Tj|\[([\s\S]*?)\]\s*TJ|T\*|\bTd\b|\bTD\b|\bTm\b/g;
    let m: RegExpExecArray | null;
    while ((m = opRe.exec(bt)) !== null) {
      if (m[1] !== undefined) {
        const fs = Number(m[2]);
        if (fs > 0) size = fs;
        activeMap = fonts.byName.get(m[1]) ?? fonts.merged;
      } else if (m[3] !== undefined) {
        // literal string
        const text = decodePdfString(m[3]);
        if (text.trim()) pending.push(text);
      } else if (m[4] !== undefined) {
        // hex string with direct Tj
        const text = decodeHexString(m[4], activeMap);
        if (text.trim()) pending.push(text);
      } else if (m[5] !== undefined) {
        // TJ array — one text run; concatenate parts directly (kern numbers
        // between parts are letter adjustments, not spaces)
        const inner = m[5];
        let run = '';
        const partRe = /<([0-9A-Fa-f\s]+)>|\(((?:[^()\\]|\\.)*)\)/g;
        let pm: RegExpExecArray | null;
        while ((pm = partRe.exec(inner)) !== null) {
          if (pm[1] !== undefined) {
            run += decodeHexString(pm[1], activeMap);
          } else if (pm[2] !== undefined) {
            run += decodePdfString(pm[2]);
          }
        }
        if (run.trim()) pending.push(run);
      } else {
        // line-move operator (T*, Td, TD, Tm)
        flush();
      }
    }
    flush();
  }
  return lines.filter(l => l.text.length > 0);
}

function importPdf(buffer: Buffer | ArrayBuffer): { content: PdfContent; issues: string[] } {
  const buf = buffer instanceof Buffer ? buffer : Buffer.from(new Uint8Array(buffer as ArrayBuffer));
  if (buf.subarray(0, 5).toString('latin1') !== '%PDF-') {
    throw new Error('Not a PDF file.');
  }

  const issues: string[] = [];
  const objects = parseObjects(buf);
  const fonts = buildFontMaps(objects);
  // page content streams: objects with stream data that contain text ops
  const contentStreams = [...objects.values()]
    .map(o => o.stream)
    .filter((s): s is string => !!s && /\bBT\b|\bTf\b|\bTj\b|\bTJ\b/.test(s));
  const allLines: ExtractedLine[] = contentStreams.flatMap(s => extractLines(s, fonts));

  if (allLines.length === 0) {
    throw new Error('No extractable text found — this PDF may be scanned or fully encrypted.');
  }

  // Drop page-number-only lines like "2 / 7" at small sizes
  const body = allLines.filter(l => !/^\d+\s\/\s\d+$/.test(l.text));

  // median font size → heading threshold
  const sizes = body.map(l => l.size).filter(s => s > 0).sort((a, b) => a - b);
  const median = sizes.length ? sizes[Math.floor(sizes.length / 2)] : 10;

  // Group consecutive same-size lines into blocks
  const blocks: Block[] = [];
  let group: { size: number; texts: string[] } | null = null;

  const flushGroup = () => {
    if (!group || group.texts.length === 0) { group = null; return; }
    const text = group.texts.join(' ').replace(/\s+/g, ' ').trim();
    const first = group.texts[0] ?? '';
    if (/^[•▪◦‣·]\s*/.test(first) || /^[-–]\s+/.test(first)) {
      const items = group.texts.map(t => t.replace(/^[•▪◦‣·]\s*/, '').replace(/^[-–]\s+/, '').trim()).filter(Boolean);
      if (items.length > 0) { blocks.push({ id: newId(), kind: 'bullets', text: '', items }); }
    } else if (group.size >= median * 1.45 && text.length < 90) {
      blocks.push({ id: newId(), kind: 'heading1', text });
    } else if (group.size >= median * 1.2 && text.length < 120) {
      blocks.push({ id: newId(), kind: 'heading2', text });
    } else {
      blocks.push({ id: newId(), kind: 'paragraph', text });
    }
    group = null;
  };

  for (const line of body) {
    if (!group || group.size !== line.size) {
      flushGroup();
      group = { size: line.size, texts: [line.text] };
    } else {
      group.texts.push(line.text);
    }
  }
  flushGroup();

  // First big line becomes title + subtitle
  let title = 'Imported PDF';
  let subtitle = '';
  const firstHeading = blocks.findIndex(b => b.kind === 'heading1');
  if (firstHeading === 0) {
    title = blocks[0].text;
    blocks.shift();
    if (blocks.length > 0 && blocks[0].kind === 'paragraph' && blocks[0].text.length < 120) {
      subtitle = blocks[0].text;
      blocks.shift();
    }
  }

  issues.push('Extracted text with heading heuristics; images, vector graphics and exact layout are not carried over.');

  return {
    content: { title, subtitle, blocks },
    issues,
  };
}
