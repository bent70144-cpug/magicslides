import PptxGenJS from 'pptxgenjs';
import { SlidesContent, Slide, SlideTheme, slideLayout, themeById } from '@/lib/types';
import { chartPalette, mix, textColorOnFill } from '@/lib/palette';

// PPTX builder that mirrors the on-screen SlideView layouts: native charts,
// shape-based diagrams, stat cards, quote slides, AI images and decorated
// headline slides — so the exported deck actually looks like the preview.

export async function buildPptx(title: string, content: SlidesContent): Promise<Buffer> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';
  pptx.title = title;
  pptx.author = 'Quartet AI Studio';

  const theme = themeById(content.theme);
  const W = 10;
  const H = 5.625;

  content.slides.forEach((slide, idx) => {
    const s = pptx.addSlide();
    s.background = { color: theme.bg };
    const layout = slideLayout(slide);
    addLayout(pptx, s, slide, { theme, W, H, idx, sectionNo: sectionNoOf(content.slides, idx) });

    if (slide.notes && slide.notes.trim()) s.addNotes(slide.notes.trim());
  });

  const out = await pptx.write({ outputType: 'nodebuffer' } as Parameters<PptxGenJS['write']>[0]);
  if (Buffer.isBuffer(out)) return out;
  if (out instanceof ArrayBuffer) return Buffer.from(out);
  if (out instanceof Uint8Array) return Buffer.from(out);
  return Buffer.from(String(out), 'binary');
}

function sectionNoOf(slides: Slide[], index: number): number {
  let n = 0;
  for (let i = 0; i <= index && i < slides.length; i++) {
    if (slideLayout(slides[i]) === 'section') n++;
  }
  return Math.max(1, n);
}

interface Ctx {
  theme: SlideTheme;
  W: number;
  H: number;
  idx: number;
  sectionNo: number;
}

function addLayout(pptx: PptxGenJS, s: PptxGenJS.Slide, slide: Slide, ctx: Ctx) {
  const { theme: t, W, H } = ctx;
  const layout = slideLayout(slide);

  switch (layout) {
    case 'title':
    case 'closing':
      return headline(pptx, s, slide, ctx, layout === 'title');
    case 'section':
      return section(pptx, s, slide, ctx);
    case 'quote':
      return quote(pptx, s, slide, ctx);
    default:
      break;
  }

  // content slides share the heading block
  s.addText(slide.title || 'Untitled slide', {
    x: 0.6, y: 0.42, w: W - 1.2, h: 0.75,
    fontSize: 26, bold: true, color: t.fg,
  });
  s.addShape(pptx.ShapeType.rect, {
    x: 0.62, y: 1.2, w: 0.55, h: 0.045, fill: { color: t.accent },
  });

  switch (layout) {
    case 'two-column': return twoColumn(pptx, s, slide, ctx);
    case 'stats': return stats(pptx, s, slide, ctx);
    case 'chart': return chart(pptx, s, slide, ctx);
    case 'diagram': return diagram(pptx, s, slide, ctx);
    case 'image-right':
    case 'image-left': return imageSlide(pptx, s, slide, ctx, layout === 'image-right');
    default: return bullets(pptx, s, slide, ctx);
  }
}

// ------------------------------------------------------------------
// Headline layouts
// ------------------------------------------------------------------

function headline(pptx: PptxGenJS, s: PptxGenJS.Slide, slide: Slide, ctx: Ctx, isTitle: boolean) {
  const { theme: t, W, H } = ctx;

  // decorative rings, top right
  s.addShape(pptx.ShapeType.ellipse, {
    x: W - 2.3, y: -0.75, w: 2.7, h: 2.7,
    fill: { type: 'none' }, line: { color: t.accent, width: 1, transparency: 72 },
  });
  s.addShape(pptx.ShapeType.ellipse, {
    x: W - 1.75, y: -0.2, w: 1.6, h: 1.6,
    fill: { color: t.accent, transparency: 90 }, line: { color: t.accent, width: 1, transparency: 50 },
  });
  // dot row, bottom left
  for (let i = 0; i < 5; i++) {
    s.addShape(pptx.ShapeType.ellipse, {
      x: 0.55 + i * 0.19, y: H - 0.55, w: 0.055, h: 0.055,
      fill: { color: t.accent, transparency: 45 }, line: { type: 'none' },
    });
  }

  s.addText(slide.title || 'Untitled slide', {
    x: 0.7, y: H / 2 - 1.05, w: W - 1.4, h: 1.1,
    fontSize: isTitle ? 40 : 34, bold: true, color: t.fg, align: 'center', valign: 'middle',
  });
  s.addShape(pptx.ShapeType.rect, {
    x: W / 2 - 0.5, y: H / 2 + 0.35, w: 1, h: 0.05, fill: { color: t.accent },
  });
  if (slide.subtitle) {
    s.addText(slide.subtitle, {
      x: 1, y: H / 2 + 0.55, w: W - 2, h: 0.6,
      fontSize: 18, color: t.muted, align: 'center',
    });
  }
}

function section(pptx: PptxGenJS, s: PptxGenJS.Slide, slide: Slide, ctx: Ctx) {
  const { theme: t, W, H, sectionNo } = ctx;
  const num = String(sectionNo).padStart(2, '0');
  const ghost = mix(t.accent, t.bg, 0.55);

  s.addShape(pptx.ShapeType.line, {
    x: 0, y: H - 0.6, w: 2.4, h: 0.6, line: { color: t.accent, width: 1, transparency: 70 },
  });
  s.addShape(pptx.ShapeType.ellipse, {
    x: W - 1.5, y: H - 1.5, w: 1.9, h: 1.9,
    fill: { color: t.accent, transparency: 92 }, line: { color: t.accent, width: 1, transparency: 60 },
  });

  s.addText(`SECTION ${num}`, {
    x: 0.75, y: 1.35, w: 3, h: 0.35, fontSize: 12, bold: true, charSpacing: 4, color: t.accent,
  });
  s.addText(slide.title || 'Untitled section', {
    x: 0.75, y: 1.75, w: 6.4, h: 0.85, fontSize: 30, bold: true, color: t.fg,
  });
  s.addShape(pptx.ShapeType.rect, {
    x: 0.77, y: 2.72, w: 0.8, h: 0.05, fill: { color: t.accent },
  });
  if (slide.subtitle) {
    s.addText(slide.subtitle, {
      x: 0.75, y: 2.95, w: 5.4, h: 0.5, fontSize: 14, color: t.muted,
    });
  }
  s.addText(num, {
    x: 6.6, y: 2.8, w: 2.9, h: 2.3, fontSize: 120, bold: true,
    color: ghost, align: 'right', valign: 'bottom', transparency: 25,
  });
}

function quote(pptx: PptxGenJS, s: PptxGenJS.Slide, slide: Slide, ctx: Ctx) {
  const { theme: t, W, H } = ctx;
  const q = slide.quote;

  if (slide.title) {
    s.addText(slide.title.toUpperCase(), {
      x: 1, y: 0.85, w: W - 2, h: 0.3, fontSize: 11, bold: true, charSpacing: 4,
      color: t.accent, align: 'center',
    });
  }
  s.addText('“', {
    x: 1.45, y: 1.15, w: 1.2, h: 1.0, fontSize: 72, bold: true, italic: true, color: t.accent, align: 'center',
  });
  s.addText(q?.text || 'Add a memorable quote in the editor.', {
    x: 1.15, y: 2.05, w: W - 2.3, h: 1.5,
    fontSize: 23, italic: true, color: t.fg, align: 'center', valign: 'middle', lineSpacingMultiple: 1.15,
  });
  if (q?.author) {
    s.addText(`— ${q.author}`, {
      x: 1, y: 3.7, w: W - 2, h: 0.35, fontSize: 13, color: t.muted, align: 'center',
    });
  }
  s.addShape(pptx.ShapeType.rect, {
    x: W / 2 - 0.5, y: H - 1.05, w: 1, h: 0.05, fill: { color: t.accent },
  });
}

// ------------------------------------------------------------------
// Content layouts
// ------------------------------------------------------------------

function bullets(pptx: PptxGenJS, s: PptxGenJS.Slide, slide: Slide, ctx: Ctx) {
  const { theme: t, W, H } = ctx;
  const items = (slide.bullets ?? []).map(b => b.trim()).filter(Boolean);
  if (items.length === 0) return;
  s.addText(
    items.map(b => ({ text: b, options: { bullet: { code: '2022' }, breakLine: true } })),
    {
      x: 0.85, y: 1.55, w: W - 1.7, h: H - 2.2,
      fontSize: 15, color: t.fg, lineSpacingMultiple: 1.35, valign: 'top',
    },
  );
}

function twoColumn(pptx: PptxGenJS, s: PptxGenJS.Slide, slide: Slide, ctx: Ctx) {
  const { theme: t, W, H } = ctx;
  const colW = (W - 1.7) / 2 - 0.35;
  const addList = (items: string[] | undefined, x: number) => {
    const list = (items ?? []).map(b => b.trim()).filter(Boolean);
    if (list.length === 0) return;
    s.addText(
      list.map(b => ({ text: b, options: { bullet: { code: '2022' }, breakLine: true } })),
      {
        x, y: 1.6, w: colW, h: H - 2.3,
        fontSize: 13.5, color: t.fg, lineSpacingMultiple: 1.3, valign: 'top',
      },
    );
  };
  addList(slide.bullets, 0.85);
  addList(slide.bullets2, W / 2 + 0.35);
  s.addShape(pptx.ShapeType.line, {
    x: W / 2, y: 1.7, w: 0, h: H - 2.6,
    line: { color: mix(t.fg, t.bg, 0.75), width: 0.75 },
  });
}

function stats(pptx: PptxGenJS, s: PptxGenJS.Slide, slide: Slide, ctx: Ctx) {
  const { theme: t } = ctx;
  const stats = (slide.stats ?? []).filter(st => st.value || st.label);
  if (stats.length === 0) return;

  const cols = stats.length <= 2 ? 1 : 2;
  const colW = cols === 1 ? 8.4 : 4.15;
  const rows = Math.ceil(stats.length / cols);
  const rowH = Math.min(1.45, 3.7 / rows);

  stats.forEach((st, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = 0.75 + col * (colW + 0.3);
    const y = 1.55 + row * (rowH + 0.12);

    s.addShape(pptx.ShapeType.rect, {
      x, y: y + 0.12, w: 0.055, h: rowH - 0.35, fill: { color: t.accent },
    });
    s.addText(st.value || '—', {
      x: x + 0.22, y, w: colW - 0.3, h: 0.62,
      fontSize: 32, bold: true, color: t.accent, valign: 'top',
    });
    s.addText(st.label, {
      x: x + 0.22, y: y + 0.62, w: colW - 0.3, h: 0.32,
      fontSize: 13, bold: true, color: t.fg, valign: 'top',
    });
    if (st.sub) {
      s.addText(st.sub, {
        x: x + 0.22, y: y + 0.94, w: colW - 0.3, h: 0.3,
        fontSize: 10.5, color: t.muted, valign: 'top',
      });
    }
  });
}

// ------------------------------------------------------------------
// Charts — native PowerPoint charts
// ------------------------------------------------------------------

function chart(pptx: PptxGenJS, s: PptxGenJS.Slide, slide: Slide, ctx: Ctx) {
  const { theme: t, W } = ctx;
  const spec = slide.chart;
  if (!spec || spec.data.length < 2) return;

  const labels = spec.data.map(d => d.label);
  const values = spec.data.map(d => d.value);
  const seriesName = spec.caption || 'Series';
  const data = [{ name: seriesName, labels, values }];
  const x = 0.6, y = 1.42, w = W - 1.2, h = 3.2;

  const axisCommon = {
    catAxisLabelColor: t.fg,
    catAxisLabelFontSize: 10,
    catAxisLineColor: mix(t.fg, t.bg, 0.7),
    valAxisLabelColor: t.muted,
    valAxisLabelFontSize: 10,
    valAxisLineShow: false,
    valGridLine: { color: mix(t.fg, t.bg, 0.85), style: 'dash' as const },
    showLegend: false,
    showTitle: false,
  };

  const unitFormat = spec.unit === '$' || spec.unit === '¥' || spec.unit === '€'
    ? `"${spec.unit}"#,##0`
    : spec.unit === '%' ? '0"%"' : '#,##0';

  switch (spec.kind) {
    case 'pie':
    case 'donut':
      s.addChart(spec.kind === 'pie' ? pptx.ChartType.pie : pptx.ChartType.doughnut, data, {
        x, y, w, h,
        chartColors: chartPalette(t.accent, spec.data.length),
        showLegend: true, legendPos: 'r', legendColor: t.fg, legendFontSize: 11,
        showTitle: false, showValue: false, showPercent: true,
        dataLabelColor: t.fg, dataLabelFontSize: 10,
        ...(spec.kind === 'donut' ? { doughnutHoleSize: 60 } : {}),
      });
      break;
    case 'radar':
      s.addChart(pptx.ChartType.radar, data, {
        x, y, w, h,
        chartColors: [t.accent],
        radarStyle: 'standard',
        ...axisCommon,
      });
      break;
    case 'line':
    case 'area':
      s.addChart(spec.kind === 'line' ? pptx.ChartType.line : pptx.ChartType.area, data, {
        x, y, w, h,
        chartColors: [t.accent],
        lineSize: 3,
        lineDataSymbol: 'circle',
        lineDataSymbolSize: 7,
        ...(spec.kind === 'area' ? { chartColorsOpacity: 30 } : {}),
        ...axisCommon,
      });
      break;
    default:
      s.addChart(pptx.ChartType.bar, data, {
        x, y, w, h,
        chartColors: [t.accent],
        barGapWidthPct: 40,
        showValue: true,
        dataLabelPosition: 'outEnd',
        dataLabelColor: t.fg,
        dataLabelFontSize: 10,
        dataLabelFormatCode: unitFormat,
        ...axisCommon,
      });
      break;
  }

  if (spec.caption) {
    s.addText(spec.caption, {
      x: 1, y: 4.7, w: W - 2, h: 0.3,
      fontSize: 10.5, italic: true, color: t.muted, align: 'center',
    });
  }
}

// ------------------------------------------------------------------
// Diagrams — built from native shapes
// ------------------------------------------------------------------

function diagram(pptx: PptxGenJS, s: PptxGenJS.Slide, slide: Slide, ctx: Ctx) {
  const spec = slide.diagram;
  if (!spec || spec.nodes.length < 2) return;
  switch (spec.kind) {
    case 'steps': return stepsDiagram(pptx, s, spec.nodes, ctx);
    case 'timeline': return timelineDiagram(pptx, s, spec.nodes, ctx);
    case 'pyramid': return pyramidDiagram(pptx, s, spec.nodes, ctx);
    case 'funnel': return funnelDiagram(pptx, s, spec.nodes, ctx);
    case 'cycle': return cycleDiagram(pptx, s, spec.nodes, ctx);
    default: return flowDiagram(pptx, s, spec.nodes, ctx);
  }
}

function flowDiagram(pptx: PptxGenJS, s: PptxGenJS.Slide, nodes: string[], ctx: Ctx) {
  const { theme: t } = ctx;
  const n = nodes.length;
  const areaX = 0.6, areaW = 8.8;
  const nodeW = areaW / n;
  const y = 2.35, h = 1.15;
  const ramp = chartPalette(t.accent, n);

  nodes.forEach((label, i) => {
    s.addText(label, {
      shape: pptx.ShapeType.chevron,
      x: areaX + i * nodeW, y, w: nodeW, h,
      fill: { color: ramp[i], transparency: 74 },
      line: { color: ramp[i], width: 1.25 },
      fontSize: 10.5, bold: true, color: t.fg, align: 'center', valign: 'middle',
      margin: 0.04,
    });
  });
}

function stepsDiagram(pptx: PptxGenJS, s: PptxGenJS.Slide, nodes: string[], ctx: Ctx) {
  const { theme: t } = ctx;
  const n = nodes.length;
  const areaX = 0.75, areaW = 8.5;
  const step = areaW / n;
  const cy = 2.1, d = 0.62;
  const ramp = chartPalette(t.accent, n);

  s.addShape(pptx.ShapeType.line, {
    x: areaX + d / 2, y: cy + d / 2, w: areaW - d, h: 0,
    line: { color: mix(t.fg, t.bg, 0.6), width: 1.75 },
  });
  nodes.forEach((label, i) => {
    const cx = areaX + step * i + step / 2 - d / 2;
    s.addText(String(i + 1), {
      shape: pptx.ShapeType.ellipse,
      x: cx, y: cy, w: d, h: d,
      fill: { color: ramp[i] }, line: { color: t.bg, width: 2.5 },
      fontSize: 15, bold: true, color: t.mode === 'dark' ? t.bg : t.fg, align: 'center', valign: 'middle',
      margin: 0,
    });
    s.addText(label, {
      x: areaX + step * i + 0.06, y: cy + d + 0.28, w: step - 0.12, h: 0.85,
      fontSize: 10.5, color: t.fg, align: 'center', valign: 'top', lineSpacingMultiple: 1.05,
    });
  });
}

function timelineDiagram(pptx: PptxGenJS, s: PptxGenJS.Slide, nodes: string[], ctx: Ctx) {
  const { theme: t, W } = ctx;
  const n = nodes.length;
  const y = 2.85;
  const x0 = 1.0, x1 = W - 1.0;
  const ramp = chartPalette(t.accent, n);

  s.addShape(pptx.ShapeType.line, {
    x: x0, y, w: x1 - x0, h: 0, line: { color: t.accent, width: 2.5, transparency: 40 },
  });
  nodes.forEach((label, i) => {
    const cx = x0 + ((x1 - x0) / (n - 1)) * i;
    const above = i % 2 === 0;
    s.addShape(pptx.ShapeType.ellipse, {
      x: cx - 0.1, y: y - 0.1, w: 0.2, h: 0.2,
      fill: { color: ramp[i] }, line: { color: t.bg, width: 2 },
    });
    const boxW = (x1 - x0) / Math.max(2, n - 1) + 0.5;
    const bx = Math.min(Math.max(cx - boxW / 2, 0.4), W - boxW - 0.4);
    s.addText(label, {
      shape: pptx.ShapeType.roundRect,
      x: bx, y: above ? y - 1.25 : y + 0.45, w: boxW, h: 0.8,
      fill: { color: t.fg, transparency: 94 },
      line: { color: t.fg, width: 0.75, transparency: 75 },
      fontSize: 10.5, color: t.fg, align: 'center', valign: 'middle',
      rectRadius: 0.08, margin: 0.05,
    });
    s.addShape(pptx.ShapeType.line, {
      x: cx, y: above ? y - 0.45 : y + 0.1, w: 0, h: 0.35,
      line: { color: t.muted, width: 0.75, transparency: 60 },
    });
  });
}

function pyramidDiagram(pptx: PptxGenJS, s: PptxGenJS.Slide, nodes: string[], ctx: Ctx) {
  const { theme: t } = ctx;
  const n = nodes.length;
  const ramp = chartPalette(t.accent, n);
  const top = 1.35, bottom = 5.05;
  const levelH = (bottom - top) / n;
  const halfAt = (y: number) => Math.max(0.25, ((y - top) / (bottom - top)) * 4.1);

  nodes.forEach((label, i) => {
    const yT = top + i * levelH;
    const hB = halfAt(yT + levelH);
    s.addText(label, {
      shape: pptx.ShapeType.trapezoid,
      x: 5 - hB, y: yT, w: hB * 2, h: levelH - 0.05,
      fill: { color: ramp[i] },
      line: { color: t.bg, width: 1.5 },
      fontSize: 10.5, bold: true, color: textColorOnFill(ramp[i], t.mode),
      align: 'center', valign: 'middle', margin: 0.03,
    });
  });
}

function funnelDiagram(pptx: PptxGenJS, s: PptxGenJS.Slide, nodes: string[], ctx: Ctx) {
  const { theme: t } = ctx;
  const n = nodes.length;
  const ramp = chartPalette(t.accent, n);
  const top = 1.35, bottom = 5.05;
  const levelH = (bottom - top) / n;

  nodes.forEach((label, i) => {
    const y = top + i * levelH;
    const w = 6.4 * (1 - (i / Math.max(1, n - 0.4)) * 0.55);
    s.addText(label, {
      shape: pptx.ShapeType.roundRect,
      x: 5 - w / 2, y, w, h: levelH - 0.07,
      fill: { color: ramp[i] },
      line: { color: t.bg, width: 1.5 },
      fontSize: 11, bold: true, color: textColorOnFill(ramp[i], t.mode),
      align: 'center', valign: 'middle', rectRadius: 0.1, margin: 0.03,
    });
    if (i < n - 1) {
      s.addShape(pptx.ShapeType.triangle, {
        x: 4.93, y: y + levelH - 0.06, w: 0.14, h: 0.12, flipV: true,
        fill: { color: t.accent }, line: { type: 'none' },
      });
    }
  });
}

function cycleDiagram(pptx: PptxGenJS, s: PptxGenJS.Slide, nodes: string[], ctx: Ctx) {
  const { theme: t } = ctx;
  const n = nodes.length;
  const cx = 5, cy = 3.15, R = 1.62;
  const nodeW = 1.95, nodeH = 0.82;
  const ramp = chartPalette(t.accent, n);

  s.addShape(pptx.ShapeType.ellipse, {
    x: cx - R, y: cy - R, w: R * 2, h: R * 2,
    fill: { type: 'none' }, line: { color: t.muted, width: 1, dashType: 'dash', transparency: 40 },
  });
  s.addShape(pptx.ShapeType.ellipse, {
    x: cx - 0.11, y: cy - 0.11, w: 0.22, h: 0.22, fill: { color: t.accent }, line: { type: 'none' },
  });

  nodes.forEach((label, i) => {
    const ang = (-90 + (360 / n) * i) * (Math.PI / 180);
    const nx = cx + R * Math.cos(ang) - nodeW / 2;
    const ny = cy + R * Math.sin(ang) - nodeH / 2;
    s.addText(label, {
      shape: pptx.ShapeType.roundRect,
      x: nx, y: ny, w: nodeW, h: nodeH,
      fill: { color: ramp[i], transparency: 74 },
      line: { color: ramp[i], width: 1.25 },
      fontSize: 10, bold: true, color: t.fg, align: 'center', valign: 'middle',
      rectRadius: 0.09, margin: 0.03,
    });
    // tangent chevron between node i and i+1
    const midDeg = -90 + (360 / n) * (i + 0.5);
    const midAng = midDeg * (Math.PI / 180);
    const ax = cx + R * Math.cos(midAng);
    const ay = cy + R * Math.sin(midAng);
    s.addShape(pptx.ShapeType.chevron, {
      x: ax - 0.13, y: ay - 0.13, w: 0.26, h: 0.26,
      fill: { color: t.accent }, line: { type: 'none' }, rotate: midDeg + 90,
    });
  });
}

// ------------------------------------------------------------------
// Image layouts
// ------------------------------------------------------------------

function imageSlide(pptx: PptxGenJS, s: PptxGenJS.Slide, slide: Slide, ctx: Ctx, imageOnRight: boolean) {
  const { theme: t } = ctx;
  const imgX = imageOnRight ? 6.0 : 0.6;
  const txtX = imageOnRight ? 0.85 : 5.75;
  const imgW = 3.4, imgH = 3.35, imgY = 1.5;

  const items = (slide.bullets ?? []).map(b => b.trim()).filter(Boolean);
  if (items.length > 0) {
    s.addText(
      items.map(b => ({ text: b, options: { bullet: { code: '2022' }, breakLine: true } })),
      {
        x: txtX, y: 1.6, w: 3.9, h: 3.2,
        fontSize: 13, color: t.fg, lineSpacingMultiple: 1.3, valign: 'top',
      },
    );
  }

  const dataUrl = slide.image?.dataUrl;
  if (dataUrl) {
    s.addImage({
      data: dataUrl.replace(/^data:/, ''),
      x: imgX, y: imgY, w: imgW, h: imgH,
      sizing: { type: 'cover', w: imgW, h: imgH },
    });
  } else {
    s.addText('AI image placeholder — generate it in the editor', {
      shape: pptx.ShapeType.roundRect,
      x: imgX, y: imgY, w: imgW, h: imgH,
      fill: { color: t.accent, transparency: 94 },
      line: { color: t.accent, width: 1, dashType: 'dash', transparency: 40 },
      fontSize: 10.5, italic: true, color: t.muted, align: 'center', valign: 'middle',
      rectRadius: 0.12,
    });
  }
}
