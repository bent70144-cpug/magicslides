import PDFDocument from 'pdfkit';
import path from 'path';
import fs from 'fs';
import { Block, PdfContent } from '@/lib/types';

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
    case 'bullets':
      doc.font('body').fontSize(10.5);
      return (b.items ?? []).reduce((sum, item) => sum + doc.heightOfString(item, { width: width - 22 }) + 5, 0) + 8;
    case 'paragraph':
    default:
      doc.font('body').fontSize(10.5);
      return doc.heightOfString(b.text, { width }) + 10;
  }
}

export async function buildPdf(title: string, content: PdfContent): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 60, bottom: 56, left: 56, right: 56 },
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
    ensureSpace(ctx, h);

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
        doc.font('body').fontSize(10.5).fillColor(DARK);
        doc.text(b.text, { width: ctx.width });
        doc.moveDown(0.5);
        break;
      }
    }
  }

  // ---- Page numbers ----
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

  // ---- Collect into Buffer ----
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>(resolve => doc.on('end', () => resolve(Buffer.concat(chunks))));
  doc.end();
  return done;
}
