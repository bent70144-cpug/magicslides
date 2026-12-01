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

/** All content streams in the file, inflated where needed. */
function contentStreams(buf: Buffer): string[] {
  const bin = buf.toString('latin1');
  const streams: string[] = [];
  const re = /stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(bin)) !== null) {
    const start = m.index + m[0].length;
    const end = bin.indexOf('endstream', start);
    if (end === -1) break;
    const slice = bin.slice(start, end);
    const dictStart = Math.max(0, m.index - 600);
    const dict = bin.slice(dictStart, m.index);
    const isFlate = /\/FlateDecode/.test(dict);
    try {
      const bytes = Buffer.from(slice, 'latin1');
      const data = isFlate ? zlib.inflateSync(bytes) : bytes;
      streams.push(data.toString('latin1'));
    } catch {
      try {
        streams.push(zlib.inflateSync(Buffer.from(slice, 'latin1')).toString('latin1'));
      } catch {
        // undecodable stream — skip
      }
    }
    re.lastIndex = end;
  }
  return streams;
}

/** Lines of text with the font size that showed them. */
function extractLines(stream: string): ExtractedLine[] {
  const lines: ExtractedLine[] = [];
  // process each BT…ET text block
  const btBlocks = stream.match(/BT[\s\S]*?ET/g) ?? [stream];
  for (const bt of btBlocks) {
    let size = 0;
    const ops = bt;
    // walk through the block, tracking the last Tf size and emitting Tj/TJ text
    const tokens = ops.match(/\/[A-Za-z0-9.#+-]+\s+([\d.]+)\s+Tf|\((?:[^()\\]|\\.|\((?:[^()\\]|\\.)*\))*\)\s*Tj|\[.*?\]\s*TJ|T\*|Td|TD/g) ?? [];
    let pending: string[] = [];
    const flush = () => {
      if (pending.length) {
        lines.push({ size, text: pending.join(' ').trim() });
        pending = [];
      }
    };
    for (const tok of tokens) {
      if (/Tf$/.test(tok)) {
        const fs = Number(tok.match(/([\d.]+)\s+Tf$/)?.[1] ?? 0);
        if (fs > 0) size = fs;
        continue;
      }
      if (/Tj$/.test(tok)) {
        const inner = tok.slice(0, -3).trim();
        const parts = extractStrings(inner);
        const text = parts.map(p => p.text).join('');
        if (text.trim()) pending.push(text);
        continue;
      }
      if (/TJ$/.test(tok)) {
        const inner = tok.slice(0, -3).trim();
        const parts = extractStrings(inner);
        const text = parts.map(p => p.text).join('');
        if (text.trim()) pending.push(text);
        continue;
      }
      if (/^(T\*|Td|TD)/.test(tok)) {
        // line-move operator ends the current visual line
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
  const streams = contentStreams(buf);
  const allLines: ExtractedLine[] = streams.flatMap(extractLines);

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
