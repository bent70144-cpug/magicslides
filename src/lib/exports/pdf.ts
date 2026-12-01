import PDFDocument from 'pdfkit';
import path from 'path';
import fs from 'fs';
import { Block, PdfContent } from '@/lib/types';
import { parseInline } from '@/lib/richtext';

const GREEN = '#059669';
const DARK = '#18181b';
const MUTED = '#52525b';

const FONT_DIR = path.join(process.cwd(), 'resources', 'fonts');

function fontFile(name: string): string {
  const p = path.join(FONT_DIR, name);
  if (!fs.existsSync(p)) throw new Error(`Font missing: ${p}`);
  return p;
}

interface Ctx {
  doc: PDFKit.PDFDocument;
  bottom: number; // y limit for content
  left: number;
  width: number;
}

function ensureSpace(ctx: Ctx, needed: number) {
  if (ctx.doc.y + needed > ctx.bottom) ctx.doc.addPage();
}

// ------------------------------------------------------------------
// Inline rich text rendering (bold / italic / links)
// ------------------------------------------------------------------

function drawInline(ctx: Ctx, text: string, opts: { size: number; color: string; bold?: boolean; italic?: boolean; indent?: number; align?: 'left' | 'center' }) {
  const doc = ctx.doc;
  const runs = parseInline(text);
  doc.save();
  doc.font(opts.bold ? 'body-bold' : 'body').fontSize(opts.size).fillColor(opts.color);
  for (const run of runs) {
    doc.font(run.bold || opts.bold ? 'body-bold' : 'body');
    if (run.italic || opts.italic) {
      // pdfkit has no italic variant registered — fake with the regular face
      doc.font('body');
    }
    doc.fillColor(run.link ? '#0d9488' : opts.color);
    doc.text(run.text, {
      continued: true,
      underline: !!run.link,
      link: run.link || undefined,
      indent: opts.indent,
      align: opts.align,
      width: ctx.width - (opts.indent ?? 0),
    });
  }
  // close the continued sequence
  doc.text('', { continued: false });
  doc.restore();
}

// ------------------------------------------------------------------
// Block height estimation (for page-break decisions)
// ------------------------------------------------------------------

function blockHeight(doc: PDFKit.PDFDocument, b: Block, width: number): number {
  switch (b.kind) {
    case 'heading1':
      doc.font('body-bold').fontSize(16);
      return doc.heightOfString(b.text, { width }) + 18;
    case 'heading2':
      doc.font('body-bold').fontSize(12.5);
      return doc.heightOfString(b.text, { width }) + 14;
    case 'quote':
      doc.font('body').fontSize(10.5);
      return doc.heightOfString(b.text, { width: width - 40 }) + 16;
    case 'callout':
      doc.font('body').fontSize(10.5);
      return doc.heightOfString(b.text, { width: width - 32 }) + 24;
    case 'table': {
      const rows = b.rows ?? [];
      const cols = Math.max(1, rows[0]?.length ?? 1);
      const cellW = (width - 8) / cols;
      doc.font('body').fontSize(9.5);
      let h = 0;
      for (const row of rows) {
        h += Math.max(...row.map(cell => doc.heightOfString(String(cell), { width: cellW - 12 }) + 14), 20);
      }
      return h + 8;
    }
    case 'image':
      return 250;
    case 'bullets':
      doc.font('body').fontSize(10.5);
      return (b.items ?? []).reduce((sum, item) => sum + doc.heightOfString(item, { width: width - 22 }) + 5, 0) + 8;
    case 'paragraph':
    default:
      doc.font('body').fontSize(10.5);
      return doc.heightOfString(b.text, { width }) + 10;
  }
}

// ------------------------------------------------------------------
// Block renderers
// ------------------------------------------------------------------

function renderTable(ctx: Ctx, b: Block) {
  const doc = ctx.doc;
  const rows = (b.rows ?? []).filter(r => r.length > 0);
  if (rows.length === 0) return;
  const cols = Math.max(...rows.map(r => r.length));
  const cellW = ctx.width / cols;
  const rowHs: number[] = [];

  doc.font('body-bold').fontSize(9.5);
  for (const row of rows) {
    const h = Math.max(...Array.from({ length: cols }, (_, c) =>
      doc.heightOfString(String(row[c] ?? ''), { width: cellW - 12 }) + 12), 22);
    rowHs.push(h);
  }

  ensureSpace(ctx, rowHs.reduce((a, b2) => a + b2, 0) + 8);
  let y = doc.y;
  const x0 = ctx.left;

  rows.forEach((row, ri) => {
    const h = rowHs[ri];
    if (y + h > ctx.bottom) {
      doc.addPage();
      y = doc.page.margins.top;
    }
    // row background / borders
    doc.save();
    if (ri === 0) {
      doc.rect(x0, y, ctx.width, h).fill('#065f46');
    } else if (ri % 2 === 0) {
      doc.rect(x0, y, ctx.width, h).fill('#f6fdf9');
    }
    doc.rect(x0, y, ctx.width, h).stroke('#d4d4d8');
    for (let c = 1; c < cols; c++) {
      doc.moveTo(x0 + c * cellW, y).lineTo(x0 + c * cellW, y + h).stroke('#e4e4e7');
    }
    doc.restore();

    Array.from({ length: cols }, (_, c) => String(row[c] ?? '')).forEach((cellText, c) => {
      const color = ri === 0 ? '#fafafa' : DARK;
      const font = ri === 0 ? 'body-bold' : 'body';
      doc.font(font).fontSize(9.5).fillColor(color);
      doc.text(cellText, x0 + c * cellW + 6, y + 6, { width: cellW - 12, height: h - 12, ellipsis: true, lineBreak: true });
    });
    y += h;
  });

  doc.y = y;
  doc.moveDown(0.6);
}

async function renderImage(ctx: Ctx, b: Block) {
  const doc = ctx.doc;
  const url = b.url ?? '';
  let buffer: Buffer | undefined;

  if (url.startsWith('data:')) {
    try {
      buffer = Buffer.from(url.split(',')[1] ?? '', 'base64');
    } catch {
      buffer = undefined;
    }
  }

  if (buffer) {
    ensureSpace(ctx, 250);
    try {
      const maxW = Math.min(ctx.width, 420);
      doc.image(buffer, ctx.left, doc.y, { width: maxW, align: 'center' });
      // pdfkit advances doc.y after image draw
      doc.y = doc.y + 10;
    } catch {
      buffer = undefined;
    }
  }

  if (!buffer) {
    ensureSpace(ctx, 60);
    doc.save();
    doc.roundedRect(ctx.left, doc.y, ctx.width, 46, 5).fillAndStroke('#f4f4f5', '#d4d4d8');
    doc.font('body').fontSize(9.5).fillColor(MUTED);
    doc.text(`[image] ${b.caption || b.text || 'image placeholder'}`, ctx.left + 10, doc.y + 14, { width: ctx.width - 20 });
    doc.restore();
    doc.y += 50;
  }

  if (b.caption) {
    doc.font('body').fontSize(9).fillColor('#a1a1aa');
    doc.text(b.caption, { width: ctx.width, align: 'center' });
    doc.moveDown(0.5);
  } else {
    doc.moveDown(0.4);
  }
}

function renderAnnotations(ctx: Ctx, content: PdfContent) {
  const anns = content.annotations ?? [];
  if (anns.length === 0) return;
  const doc = ctx.doc;

  ensureSpace(ctx, 60);
  doc.font('body-bold').fontSize(13).fillColor(DARK);
  doc.text('Annotations', { width: ctx.width });
  doc.moveDown(0.4);

  for (const ann of anns) {
    if (!ann.text.trim()) continue;
    doc.font('body').fontSize(10.5);
    const textH = doc.heightOfString(ann.text, { width: ctx.width - 32 });
    const boxH = textH + 30;
    ensureSpace(ctx, boxH + 8);

    const y0 = doc.y;
    doc.save();
    doc.roundedRect(ctx.left, y0, ctx.width, boxH, 6).fill('#fef9c3');
    doc.roundedRect(ctx.left, y0, 4, boxH, 2).fill('#eab308');
    doc.restore();
    doc.font('body-bold').fontSize(8.5).fillColor('#854d0e');
    doc.text(`Comment${ann.author ? ` — ${ann.author}` : ''}`, ctx.left + 12, y0 + 8, { width: ctx.width - 24, lineBreak: false });
    doc.font('body').fontSize(10).fillColor('#3f3f46');
    doc.text(ann.text, ctx.left + 12, y0 + 22, { width: ctx.width - 24 });
    doc.y = y0 + boxH + 10;
  }
}

// ------------------------------------------------------------------
// Document assembly
// ------------------------------------------------------------------

export async function buildPdf(title: string, content: PdfContent): Promise<Buffer> {
  const settings = content.settings ?? {};
  const pageSize = settings.pageSize === 'LETTER' ? 'LETTER' : 'A4';
  const landscape = settings.orientation === 'landscape';
  const margin = settings.margin !== undefined ? settings.margin : 56;

  const doc = new PDFDocument({
    size: pageSize,
    layout: landscape ? 'landscape' : 'portrait',
    margins: { top: Math.max(margin, 48), bottom: Math.max(margin - 12, 40), left: margin, right: margin },
    bufferPages: true,
    info: { Title: title, Creator: 'Quartet AI Studio' },
  });

  doc.registerFont('body', fontFile('NotoSansSC-Regular.ttf'));
  doc.registerFont('body-bold', fontFile('NotoSansSC-Bold.ttf'));

  const ctx: Ctx = {
    doc,
    left: doc.page.margins.left,
    width: doc.page.width - doc.page.margins.left - doc.page.margins.right,
    bottom: doc.page.height - doc.page.margins.bottom,
  };

  // ---- Title block ----
  doc.font('body-bold').fontSize(24).fillColor(DARK);
  doc.text(title, { width: ctx.width });
  if (content.subtitle) {
    doc.font('body').fontSize(11).fillColor(MUTED);
    doc.text(content.subtitle, { width: ctx.width });
  }
  doc.font('body').fontSize(9).fillColor('#a1a1aa');
  doc.text(new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }), { width: ctx.width });
  doc.moveDown(0.5);
  doc.moveTo(ctx.left, doc.y).lineTo(ctx.left + ctx.width, doc.y).lineWidth(1.2).strokeColor(GREEN).stroke();
  doc.moveDown(1);

  // ---- Blocks ----
  for (const b of content.blocks) {
    const h = blockHeight(doc, b, ctx.width);
    ensureSpace(ctx, Math.min(h, 400));

    switch (b.kind) {
      case 'heading1': {
        doc.font('body-bold').fontSize(16).fillColor(DARK);
        doc.text(b.text, { width: ctx.width });
        doc.moveDown(0.35);
        break;
      }
      case 'heading2': {
        doc.font('body-bold').fontSize(12.5).fillColor(DARK);
        doc.text(b.text, { width: ctx.width });
        doc.moveDown(0.25);
        break;
      }
      case 'quote': {
        const y0 = doc.y;
        doc.font('body').fontSize(10.5).fillColor(MUTED);
        doc.text(b.text, { width: ctx.width - 40, indent: 28 });
        const y1 = doc.y;
        doc.moveTo(ctx.left + 10, y0 - 2).lineTo(ctx.left + 10, y1 + 2).lineWidth(2).strokeColor(GREEN).stroke();
        doc.moveDown(0.6);
        break;
      }
      case 'callout': {
        const pad = 12;
        doc.font('body').fontSize(10.5);
        const textH = doc.heightOfString(b.text, { width: ctx.width - 2 * pad });
        const boxH = textH + 2 * pad;
        if (doc.y + boxH > ctx.bottom) doc.addPage();
        const y0 = doc.y;
        const r = 6;
        const x = ctx.left, w = ctx.width;
        doc.save();
        doc.roundedRect(x, y0, w, boxH, r).fill('#ecfdf5');
        doc.roundedRect(x, y0, 4, boxH, 2).fill(GREEN);
        doc.restore();
        doc.fillColor('#065f46').font('body-bold');
        doc.text(b.text, x + pad + 4, y0 + pad, { width: w - 2 * pad - 8 });
        doc.y = y0 + boxH;
        doc.moveDown(0.8);
        break;
      }
      case 'table': {
        renderTable(ctx, b);
        break;
      }
      case 'image': {
        await renderImage(ctx, b);
        break;
      }
      case 'bullets': {
        for (const item of b.items ?? []) {
          ensureSpace(ctx, 18);
          doc.font('body').fontSize(10.5).fillColor(DARK);
          doc.text(item, { width: ctx.width - 18, indent: 12, bulletIndent: 4 });
          doc.moveDown(0.12);
        }
        doc.moveDown(0.3);
        break;
      }
      case 'paragraph':
      default: {
        drawInline(ctx, b.text, { size: 10.5, color: DARK });
        doc.moveDown(0.5);
        break;
      }
    }
  }

  // ---- Annotations ----
  renderAnnotations(ctx, content);

  // ---- Page numbers ----
  if (settings.showPageNumbers !== false) {
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      // Temporarily clear the bottom margin so writing inside the margin zone
      // does not auto-trigger a page break.
      const prevBottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      doc.font('body').fontSize(8.5).fillColor('#a1a1aa');
      doc.text(`${i + 1} / ${range.count}`, ctx.left, doc.page.height - 30, { width: ctx.width, align: 'center', lineBreak: false });
      doc.page.margins.bottom = prevBottom;
    }
  }

  // ---- Collect into Buffer ----
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>(resolve => doc.on('end', () => resolve(Buffer.concat(chunks))));
  doc.end();
  return done;
}
