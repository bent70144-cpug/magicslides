import PDFDocument from 'pdfkit';
import path from 'path';
import fs from 'fs';
import {
  ChartSpec, Slide, SlidesContent, slideLayout, themeById,
} from '@/lib/types';

// Deck → PDF export: one themed 16:9 page per slide (960×540 pt, the same
// 13.33in × 7.5in page as a PowerPoint deck). Renders every layout in the
// catalog — title, section, bullets, two-column, stats, chart, diagram,
// image-right/left, quote, closing — with the deck's theme colors, so the
// PDF matches the editor and the PPTX export.

const FONT_DIR = path.join(process.cwd(), 'resources', 'fonts');

function fontFile(name: string): string {
  const p = path.join(FONT_DIR, name);
  if (!fs.existsSync(p)) throw new Error(`Font missing: ${p}`);
  return p;
}

// 16:9 slide page in points (13.333in × 7.5in at 72 pt/in)
const PAGE_W = 960;
const PAGE_H = 540;
const MARGIN = 72;

interface DeckCtx {
  doc: PDFKit.PDFDocument;
  fg: string;
  muted: string;
  accent: string;
  faint: string;
  /** raw hex values (no #) of the theme — for full-page fills */
  bg: string;
}

/** Single-line text that ellipsizes when it exceeds the box. */
function drawLine(
  ctx: DeckCtx, text: string,
  x: number, y: number, w: number,
  opts: { size: number; color: string; bold?: boolean; align?: 'left' | 'center'; maxLines?: number },
) {
  const { doc } = ctx;
  const lines = opts.maxLines ?? 1;
  doc.save();
  doc.font(opts.bold ? 'body-bold' : 'body').fontSize(opts.size).fillColor(opts.color);
  if (lines === 1) {
    let t = text;
    while (t.length > 4 && doc.widthOfString(t) > w) t = t.slice(0, -1);
    if (t !== text) t = t.replace(/\s+$/, '') + '…';
    doc.text(t, x, y, { width: w, align: opts.align, lineBreak: false });
  } else {
    doc.text(text, x, y, { width: w, align: opts.align, height: lines * opts.size * 1.35, ellipsis: true });
  }
  doc.restore();
}

function accentRule(ctx: DeckCtx, x: number, y: number, w = 44) {
  const { doc } = ctx;
  doc.save();
  doc.rect(x, y, w, 4).fill(ctx.accent);
  doc.restore();
}

function bulletDot(ctx: DeckCtx, x: number, y: number) {
  const { doc } = ctx;
  doc.save();
  doc.circle(x, y, 3.2).fill(ctx.accent);
  doc.restore();
}

// ------------------------------------------------------------------
// Layout renderers
// ------------------------------------------------------------------

function drawTitleSlide(ctx: DeckCtx, s: Slide, deckTitle: string) {
  const cx = MARGIN, cw = PAGE_W - 2 * MARGIN;
  drawLine(ctx, deckTitle, cx, 168, cw, { size: 30, color: ctx.fg, bold: true, align: 'center', maxLines: 2 });
  accentRule(ctx, PAGE_W / 2 - 36, 236, 72);
  if (s.subtitle) {
    drawLine(ctx, s.subtitle, cx, 264, cw, { size: 15, color: ctx.muted, align: 'center', maxLines: 2 });
  }
}

function drawSectionSlide(ctx: DeckCtx, s: Slide, n: number) {
  const cx = MARGIN, cw = PAGE_W - 2 * MARGIN;
  const { doc } = ctx;
  doc.save();
  doc.font('body-bold').fontSize(110).fillColor(ctx.faint);
  doc.text(String(n).padStart(2, '0'), cx, 140, { width: cw, lineBreak: false });
  doc.restore();
  drawLine(ctx, s.title, cx, 296, cw, { size: 26, color: ctx.fg, bold: true, maxLines: 2 });
  accentRule(ctx, cx, 372, 56);
}

function drawBullets(ctx: DeckCtx, s: Slide) {
  const cx = MARGIN, cw = PAGE_W - 2 * MARGIN;
  drawLine(ctx, s.title, cx, 84, cw, { size: 20, color: ctx.fg, bold: true, maxLines: 2 });
  accentRule(ctx, cx, 122);
  let y = 172;
  for (const b of (s.bullets ?? []).filter(b => b.trim())) {
    bulletDot(ctx, cx + 7, y + 8);
    drawLine(ctx, b, cx + 22, y, cw - 22, { size: 13.5, color: ctx.fg, maxLines: 2 });
    y += 42;
  }
}

function drawTwoColumn(ctx: DeckCtx, s: Slide) {
  const cx = MARGIN, cw = PAGE_W - 2 * MARGIN;
  drawLine(ctx, s.title, cx, 84, cw, { size: 20, color: ctx.fg, bold: true, maxLines: 2 });
  accentRule(ctx, cx, 122);
  const colW = (cw - 48) / 2;
  const col = (items: string[], x: number) => {
    let y = 176;
    for (const b of items.filter(i => i.trim())) {
      bulletDot(ctx, x + 7, y + 8);
      drawLine(ctx, b, x + 22, y, colW - 22, { size: 12.5, color: ctx.fg, maxLines: 3 });
      y += 44;
    }
  };
  col(s.bullets ?? [], cx);
  col(s.bullets2 ?? [], cx + colW + 48);
  const { doc } = ctx;
  doc.save();
  doc.rect(cx + colW + 20, 168, 2, 300).fill(ctx.faint);
  doc.restore();
}

function drawStats(ctx: DeckCtx, s: Slide) {
  const cx = MARGIN, cw = PAGE_W - 2 * MARGIN;
  drawLine(ctx, s.title, cx, 84, cw, { size: 20, color: ctx.fg, bold: true, maxLines: 2 });
  accentRule(ctx, cx, 122);
  const stats = (s.stats ?? []).slice(0, 4);
  if (stats.length === 0) return;
  const cardW = (cw - 24 * (stats.length - 1)) / stats.length;
  const { doc } = ctx;
  stats.forEach((st, i) => {
    const x = cx + i * (cardW + 24);
    doc.save();
    doc.roundedRect(x, 190, cardW, 150, 10).fill(ctx.faint);
    doc.restore();
    drawLine(ctx, st.value, x, 218, cardW, { size: 30, color: ctx.accent, bold: true, align: 'center' });
    drawLine(ctx, st.label, x + 12, 278, cardW - 24, { size: 11.5, color: ctx.fg, align: 'center', maxLines: 2 });
    if (st.sub) drawLine(ctx, st.sub, x + 12, 306, cardW - 24, { size: 9, color: ctx.muted, align: 'center' });
  });
}

function chartPalette(ctx: DeckCtx): string[] {
  return [ctx.accent, ctx.fg, ctx.muted];
}

function axisFrame(ctx: DeckCtx, x: number, y: number, w: number, h: number, maxV: number) {
  const { doc } = ctx;
  doc.save();
  doc.strokeColor(ctx.faint).lineWidth(1);
  doc.moveTo(x, y + h).lineTo(x + w, y + h).stroke();
  doc.moveTo(x, y).lineTo(x, y + h).stroke();
  doc.restore();
  drawLine(ctx, String(maxV), x - 48, y - 4, 42, { size: 8.5, color: ctx.muted, align: 'right' });
  drawLine(ctx, '0', x - 48, y + h - 10, 42, { size: 8.5, color: ctx.muted, align: 'right' });
}

function axisLabels(ctx: DeckCtx, x: number, yBaseline: number, w: number, data: { label: string }[]) {
  const slot = w / Math.max(data.length, 1);
  data.forEach((d, i) => {
    drawLine(ctx, d.label, x + i * slot, yBaseline + 10, slot, { size: 10.5, color: ctx.muted, align: 'center' });
  });
}

function drawChart(ctx: DeckCtx, s: Slide) {
  const cx = MARGIN, cw = PAGE_W - 2 * MARGIN;
  drawLine(ctx, s.title, cx, 84, cw, { size: 20, color: ctx.fg, bold: true, maxLines: 2 });
  accentRule(ctx, cx, 122);
  const chart: ChartSpec = s.chart!;
  const plotX = cx + 46, plotY = 172, plotW = cw - 46, plotH = 240;
  const data = chart.data.filter(d => Number.isFinite(d.value));
  if (data.length === 0) return;
  const values = data.map(d => d.value);
  const maxV = Math.max(...values, 1);
  const { doc } = ctx;

  if (chart.kind === 'pie' || chart.kind === 'donut') {
    const total = values.reduce((a, b) => a + Math.max(b, 0), 0) || 1;
    const r = 112, rIn = chart.kind === 'donut' ? 56 : 0;
    const cxp = PAGE_W / 2 - 110, cyp = 300;
    let angle = -Math.PI / 2;
    const palette = chartPalette(ctx);
    data.forEach((d, i) => {
      const sweep = (Math.max(d.value, 0) / total) * Math.PI * 2;
      if (sweep <= 0.002) return;
      const steps = Math.max(10, Math.ceil(sweep / 0.08));
      const pts: [number, number][] = [];
      for (let k = 0; k <= steps; k++) {
        const a = angle + (sweep * k) / steps;
        pts.push([cxp + r * Math.cos(a), cyp + r * Math.sin(a)]);
      }
      for (let k = steps; k >= 0; k--) {
        const a = angle + (sweep * k) / steps;
        pts.push([cxp + rIn * Math.cos(a), cyp + rIn * Math.sin(a)]);
      }
      doc.save();
      doc.fillColor(palette[i % palette.length]);
      doc.polygon(...pts);
      doc.fill();
      doc.restore();
      angle += sweep;
    });
    // legend
    let ly = 212;
    data.forEach((d, i) => {
      doc.save();
      doc.rect(PAGE_W / 2 + 40, ly + 1, 14, 14).fill(palette[i % palette.length]);
      doc.restore();
      drawLine(ctx, `${d.label} — ${d.value}${chart.unit ?? ''}`, PAGE_W / 2 + 62, ly, MARGIN - 20, { size: 12, color: ctx.fg, maxLines: 2 });
      ly += 30;
    });
  } else if (chart.kind === 'line' || chart.kind === 'area') {
    axisFrame(ctx, plotX, plotY, plotW, plotH, maxV);
    const step = data.length > 1 ? plotW / (data.length - 1) : plotW;
    const pt = (i: number): [number, number] => [
      plotX + i * step,
      plotY + plotH - (Math.max(data[i].value, 0) / maxV) * plotH,
    ];
    doc.save();
    if (chart.kind === 'area') {
      const areaPts: [number, number][] = [[plotX, plotY + plotH]];
      data.forEach((_, i) => areaPts.push(pt(i)));
      areaPts.push([plotX + plotW, plotY + plotH]);
      doc.fillColor(ctx.accent);
      doc.fillOpacity(0.22);
      doc.polygon(...areaPts);
      doc.fill();
      doc.fillOpacity(1);
    }
    doc.strokeColor(ctx.accent).lineWidth(2.5);
    data.forEach((_, i) => {
      const [x, y] = pt(i);
      if (i === 0) doc.moveTo(x, y); else doc.lineTo(x, y);
    });
    doc.stroke();
    data.forEach((_, i) => {
      const [x, y] = pt(i);
      doc.circle(x, y, 3.5).fill(ctx.accent);
    });
    doc.restore();
    axisLabels(ctx, plotX, plotY + plotH, plotW, data);
  } else {
    // bar charts and the radar fallback all render as vertical bars
    axisFrame(ctx, plotX, plotY, plotW, plotH, maxV);
    const palette = chartPalette(ctx);
    const slot = plotW / data.length;
    data.forEach((d, i) => {
      const barW = Math.min(slot * 0.55, 64);
      const h = (Math.max(d.value, 0) / maxV) * plotH;
      const x = plotX + i * slot + (slot - barW) / 2;
      doc.save();
      doc.roundedRect(x, plotY + plotH - h, barW, h, 4).fill(palette[i % palette.length]);
      doc.restore();
    });
    axisLabels(ctx, plotX, plotY + plotH, plotW, data);
  }

  if (chart.caption) {
    drawLine(ctx, chart.caption, cx, 456, cw, { size: 10.5, color: ctx.muted, align: 'center' });
  }
}

function drawDiagram(ctx: DeckCtx, s: Slide) {
  const cx = MARGIN, cw = PAGE_W - 2 * MARGIN;
  drawLine(ctx, s.title, cx, 84, cw, { size: 20, color: ctx.fg, bold: true, maxLines: 2 });
  accentRule(ctx, cx, 122);
  const spec = s.diagram!;
  const nodes = (spec.nodes ?? []).filter(n => n.trim());
  if (nodes.length === 0) return;
  const kind = spec.kind ?? 'flow';
  const palette = chartPalette(ctx);
  const { doc } = ctx;

  const box = (label: string, x: number, y: number, w: number, h: number) => {
    doc.save();
    doc.roundedRect(x, y, w, h, 8).fill(ctx.faint);
    doc.roundedRect(x, y, w, h, 8).lineWidth(1.4).strokeColor(ctx.accent);
    doc.restore();
    drawLine(ctx, label, x + 8, y + h / 2 - 9, w - 16, { size: 11.5, color: ctx.fg, align: 'center', maxLines: 3 });
  };
  const arrow = (x1: number, y1: number, x2: number, y2: number) => {
    doc.save();
    doc.strokeColor(ctx.accent).lineWidth(1.6);
    doc.moveTo(x1, y1).lineTo(x2, y2).stroke();
    const ang = Math.atan2(y2 - y1, x2 - x1);
    const head = 7;
    doc.moveTo(x2, y2);
    doc.lineTo(x2 - head * Math.cos(ang - 0.42), y2 - head * Math.sin(ang - 0.42));
    doc.lineTo(x2 - head * Math.cos(ang + 0.42), y2 - head * Math.sin(ang + 0.42));
    doc.closePath().fill(ctx.accent);
    doc.restore();
  };

  if (kind === 'pyramid' || kind === 'funnel') {
    const n = Math.min(nodes.length, 5);
    const rowH = Math.min(60, 300 / Math.max(n, 1));
    nodes.slice(0, n).forEach((label, i) => {
      const shrink = kind === 'pyramid'
        ? 1 - i * (0.6 / Math.max(n - 1, 1))
        : 1 - i * (0.72 / Math.max(n, 1));
      const w = cw * shrink;
      const x = cx + (cw - w) / 2;
      const y = 172 + i * (rowH + 10);
      doc.save();
      doc.fillColor(palette[i % palette.length]);
      doc.roundedRect(x, y, w, rowH, 6).fill();
      doc.restore();
      drawLine(ctx, label, x + 8, y + rowH / 2 - 8, w - 16, {
        size: 12, color: kind === 'pyramid' ? ctx.fg : ctx.fg, align: 'center', maxLines: 2,
      });
    });
  } else if (kind === 'timeline') {
    const y = 250;
    doc.save();
    doc.strokeColor(ctx.faint).lineWidth(3);
    doc.moveTo(cx + 40, y).lineTo(cx + cw - 40, y).stroke();
    doc.restore();
    const n = Math.min(nodes.length, 6);
    const step = n > 1 ? (cw - 80) / (n - 1) : 0;
    nodes.slice(0, n).forEach((label, i) => {
      const x = cx + 40 + i * step;
      doc.save();
      doc.circle(x, y, 7).fill(ctx.accent);
      doc.restore();
      drawLine(ctx, label, x - 70, y + 22, 140, { size: 11, color: ctx.fg, align: 'center', maxLines: 3 });
    });
  } else if (kind === 'cycle') {
    const n = Math.min(nodes.length, 5);
    const rx = cw * 0.36, ry = 118, ccx = PAGE_W / 2, ccy = 296;
    const pos = (i: number): [number, number] => {
      const a = (i / n) * Math.PI * 2 - Math.PI / 2;
      return [ccx + rx * Math.cos(a), ccy + ry * Math.sin(a)];
    };
    nodes.slice(0, n).forEach((label, i) => {
      const [x, y] = pos(i);
      box(label, x - 96, y - 26, 192, 52);
      const [x2, y2] = pos((i + 1) % n);
      if (n > 1) arrow(x + 96, y, x2 - 96 + (x2 > x ? 0 : 0), y2);
    });
  } else {
    // flow / steps: horizontal chain, wrapping to rows
    const n = nodes.length;
    const perRow = Math.min(n, 4);
    const rows = Math.ceil(n / perRow);
    const boxW = Math.min(178, (cw - 16 * (perRow - 1)) / perRow);
    const boxH = 58;
    const rowY = (row: number) => 186 + row * (boxH + 38);
    nodes.forEach((label, i) => {
      const row = Math.floor(i / perRow);
      const col = i % perRow;
      const x = cx + col * (boxW + 16);
      const y = rowY(row);
      box(label, x, y, boxW, boxH);
      if (col < perRow - 1 && i < n - 1) arrow(x + boxW + 2, y + boxH / 2, x + boxW + 14, y + boxH / 2);
    });
    if (kind === 'steps') {
      nodes.forEach((_, i) => {
        const row = Math.floor(i / perRow);
        const col = i % perRow;
        const x = cx + col * (boxW + 16);
        const y = rowY(row);
        doc.save();
        doc.circle(x + boxW / 2, y - 14, 11).fill(ctx.accent);
        doc.font('body-bold').fontSize(11).fillColor(ctx.fg);
        doc.text(String(i + 1), x + boxW / 2 - 11, y - 19, { width: 22, align: 'center', lineBreak: false });
        doc.restore();
      });
    }
  }
}

function drawImageSlide(ctx: DeckCtx, s: Slide, imageLeft: boolean) {
  const cx = MARGIN, cw = PAGE_W - 2 * MARGIN;
  const textW = cw * 0.5;
  const imgW = cw - textW - 28;
  const textX = imageLeft ? cx + imgW + 28 : cx;
  const imgX = imageLeft ? cx : cx + textW + 28;

  drawLine(ctx, s.title, textX, 84, textW, { size: 19, color: ctx.fg, bold: true, maxLines: 2 });
  accentRule(ctx, textX, 122);
  let y = 168;
  for (const b of (s.bullets ?? []).filter(b => b.trim())) {
    bulletDot(ctx, textX + 7, y + 8);
    drawLine(ctx, b, textX + 22, y, textW - 22, { size: 12.5, color: ctx.fg, maxLines: 3 });
    y += 40;
  }

  const imgY = 84, imgH = 340;
  const { doc } = ctx;
  let drawn = false;
  const dataUrl = s.image?.dataUrl;
  if (dataUrl?.startsWith('data:image/')) {
    try {
      const buf = Buffer.from(dataUrl.split(',')[1] ?? '', 'base64');
      doc.image(buf, imgX, imgY, { fit: [imgW, imgH], align: 'center', valign: 'center' });
      drawn = true;
    } catch {
      drawn = false;
    }
  }
  if (!drawn) {
    doc.save();
    doc.roundedRect(imgX, imgY, imgW, imgH, 10).fill(ctx.faint);
    doc.strokeColor(ctx.muted);
    doc.opacity(0.6);
    doc.lineWidth(1.4);
    doc.roundedRect(imgX, imgY, imgW, imgH, 10).stroke();
    doc.restore();
    drawLine(ctx, 'Image', imgX, imgY + imgH / 2 - 26, imgW, { size: 13, color: ctx.muted, align: 'center' });
    if (s.image?.prompt) {
      drawLine(ctx, s.image.prompt, imgX + 14, imgY + imgH / 2 + 2, imgW - 28, { size: 9.5, color: ctx.muted, align: 'center', maxLines: 3 });
    }
  }
}

function drawQuoteSlide(ctx: DeckCtx, s: Slide) {
  const cx = MARGIN + 30, cw = PAGE_W - 2 * MARGIN - 60;
  const { doc } = ctx;
  doc.save();
  doc.font('body-bold').fontSize(110).fillColor(ctx.faint);
  doc.text('“', cx - 18, 104, { lineBreak: false });
  doc.restore();
  drawLine(ctx, s.quote?.text ?? '', cx, 196, cw, { size: 20, color: ctx.fg, maxLines: 4 });
  accentRule(ctx, cx + 8, 352, 48);
  if (s.quote?.author) {
    drawLine(ctx, `— ${s.quote.author}`, cx + 8, 374, cw, { size: 13, color: ctx.muted });
  }
}

function drawClosingSlide(ctx: DeckCtx, s: Slide) {
  const cx = MARGIN, cw = PAGE_W - 2 * MARGIN;
  drawLine(ctx, s.title, cx, 200, cw, { size: 30, color: ctx.fg, bold: true, align: 'center', maxLines: 2 });
  accentRule(ctx, PAGE_W / 2 - 36, 268, 72);
  if (s.subtitle) {
    drawLine(ctx, s.subtitle, cx, 296, cw, { size: 14, color: ctx.muted, align: 'center', maxLines: 2 });
  }
}

// ------------------------------------------------------------------
// Assembly
// ------------------------------------------------------------------

export async function buildSlidesPdf(title: string, content: SlidesContent): Promise<Buffer> {
  const slides = Array.isArray(content.slides) ? content.slides : [];
  const theme = themeById(typeof content.theme === 'string' ? content.theme : 'carbon');

  const doc = new PDFDocument({
    size: [PAGE_W, PAGE_H],
    margin: 0,
    bufferPages: true,
    info: { Title: title, Creator: 'Quartet AI Studio' },
  });
  doc.registerFont('body', fontFile('NotoSansSC-Regular.ttf'));
  doc.registerFont('body-bold', fontFile('NotoSansSC-Bold.ttf'));

  const ctx: DeckCtx = {
    doc,
    bg: `#${theme.bg}`,
    fg: `#${theme.fg}`,
    muted: `#${theme.muted}`,
    accent: `#${theme.accent}`,
    faint: theme.mode === 'dark' ? '#26262b' : '#e8e8ec',
  };

  let sectionCount = 0;
  let first = true;
  for (const s of slides) {
    const layout = slideLayout(s);
    if (layout === 'section') sectionCount++;
    // pdfkit creates the first page on construction — only add pages from slide 2 on
    if (first) first = false;
    else doc.addPage({ size: [PAGE_W, PAGE_H], margin: 0 });
    doc.save();
    doc.rect(0, 0, PAGE_W, PAGE_H).fill(ctx.bg);
    doc.restore();

    switch (layout) {
      case 'title': drawTitleSlide(ctx, s, title); break;
      case 'section': drawSectionSlide(ctx, s, sectionCount); break;
      case 'two-column': drawTwoColumn(ctx, s); break;
      case 'stats': drawStats(ctx, s); break;
      case 'chart': drawChart(ctx, s); break;
      case 'diagram': drawDiagram(ctx, s); break;
      case 'image-right': drawImageSlide(ctx, s, false); break;
      case 'image-left': drawImageSlide(ctx, s, true); break;
      case 'quote': drawQuoteSlide(ctx, s); break;
      case 'closing': drawClosingSlide(ctx, s); break;
      case 'bullets':
      default: drawBullets(ctx, s); break;
    }
  }

  // page numbers, bottom right inside the safe area
  const range = doc.bufferedPageRange();
  const total = range.count;
  for (let i = range.start; i < range.start + total; i++) {
    doc.switchToPage(i);
    doc.save();
    doc.font('body').fontSize(9).fillColor(ctx.muted);
    doc.opacity(0.85);
    doc.text(`${i + 1} / ${total}`, PAGE_W - MARGIN - 60, PAGE_H - 34, { width: 60, align: 'right', lineBreak: false });
    doc.restore();
  }

  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>(resolve => doc.on('end', () => resolve(Buffer.concat(chunks))));
  doc.end();
  return done;
}
