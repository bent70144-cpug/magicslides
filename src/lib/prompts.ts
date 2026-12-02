import {
  Block, BlockKind, ChartPoint, ChartSpec, DiagramSpec, DocContent, GenParams, Outline, PdfContent, SheetContent,
  SlidesContent, Slide, SlideLayout, StatItem, isChartKind, isDiagramKind, isSlideLayout,
} from './types';

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

const asString = (v: unknown, fallback = ''): string => {
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return fallback;
};

const asStringArray = (v: unknown): string[] => {
  if (!Array.isArray(v)) return [];
  return v.map(x => asString(x)).filter(s => s.length > 0);
};

// ------------------------------------------------------------------
// Prompt building
// ------------------------------------------------------------------

function baseContext(p: GenParams): string {
  const lengthSpec = {
    slides: `${p.length} slides total (including the opening title slide and a closing slide)`,
    doc: `approximately ${p.length} words`,
    sheet: `approximately ${p.length} data rows`,
    pdf: `${p.length} sections plus a title block`,
  }[p.type];

  return [
    `TOPIC / REQUEST: ${p.prompt}`,
    `AUDIENCE: ${p.audience}`,
    `TONE: ${p.tone}`,
    `OUTPUT LANGUAGE: ${p.language} — every string you produce must be written in ${p.language}.`,
    `TARGET SIZE: ${lengthSpec}.`,
    p.extra ? `ADDITIONAL INSTRUCTIONS: ${p.extra}` : '',
  ].filter(Boolean).join('\n');
}

export function buildOutlinePrompt(p: GenParams): string {
  const ctx = baseContext(p);

  if (p.type === 'slides') {
    return `${ctx}

TASK: Design the outline of a presentation.
For every slide pick a "layout" that makes the deck visually varied and engaging:
title (only the first slide) | section (chapter divider) | bullets | two-column | stats (big highlight numbers) | chart (data visualization) | diagram (flow/timeline/pyramid/funnel/cycle) | image-right (text + generated image) | quote (pull quote) | closing (only the last slide).
Return JSON exactly in this shape:
{"kind":"slides","title":"deck title","subtitle":"one-line deck subtitle","slides":[{"title":"slide title","summary":"what this slide covers, 1 sentence","layout":"bullets"}]}
Rules: first slide layout "title", last slide layout "closing". Vary the middle layouts: include at least one "chart", one "diagram", one "stats", one "image-right" and one "quote" (scale down for very small decks), and sprinkle "section" dividers every 4-5 slides in longer decks. No more, no fewer than ${p.length} slides. JSON only.`;
  }

  if (p.type === 'sheet') {
    return `${ctx}

TASK: Design the plan for a data spreadsheet.
Return JSON exactly in this shape:
{"kind":"sheet","title":"sheet title","sheetName":"short tab name","description":"1 sentence on what the data shows","headers":["Column 1","Column 2","..."],"rowCount":${p.length}}
Rules: 3 to 8 column headers that fit the topic, use realistic column names (include units in headers when numeric, e.g. "Revenue (USD)"). rowCount must be exactly ${p.length}. JSON only.`;
  }

  if (p.type === 'doc') {
    return `${ctx}

TASK: Design the outline of a document.
Return JSON exactly in this shape:
{"kind":"doc","title":"document title","subtitle":"one-line subtitle","sections":[{"heading":"section heading","summary":"what this section will contain, 1 sentence"}]}
Rules: 3 to 8 sections. JSON only.`;
  }

  return `${ctx}

TASK: Design the outline of a formatted PDF report.
Return JSON exactly in this shape:
{"kind":"pdf","title":"report title","subtitle":"one-line subtitle","sections":[{"heading":"section heading","summary":"what this section will contain, 1 sentence"}]}
Rules: ${p.length} sections. JSON only.`;
}

export function buildContentPrompt(p: GenParams, outline: Outline): string {
  const ctx = baseContext(p);

  if (p.type === 'slides') {
    return `${ctx}

APPROVED OUTLINE (follow its slide titles and layouts exactly):
${JSON.stringify(outline)}

TASK: Write the full deck as a visual, presentation-grade slide sequence. Every slide object uses a "layout" and ONLY the fields that layout needs:
- "title": {"layout":"title","title":"...","subtitle":"...","notes":"..."}
- "section": {"layout":"section","title":"...","subtitle":"optional chapter hint","notes":"..."}
- "bullets": {"layout":"bullets","title":"...","bullets":["3-5 concise bullets, max 14 words each"],"notes":"..."}
- "two-column": {"layout":"two-column","title":"...","bullets":[3-4 left column items],"bullets2":[3-4 right column items],"notes":"..."}
- "stats": {"layout":"stats","title":"...","stats":[{"value":"42%","label":"what it measures","sub":"optional context"}],"notes":"..."} — exactly 3 or 4 stats with plausible, concrete values (units allowed in value).
- "chart": {"layout":"chart","title":"...","chart":{"kind":"bar|line|area|pie|donut|radar","caption":"optional chart caption","unit":"optional unit like $ or %","data":[{"label":"Q1 2025","value":120}]},"notes":"..."} — 4 to 8 data points with realistic labels and numbers. Pick the kind that fits the story: bar for comparisons, line/area for trends over time, pie/donut for shares of a whole, radar for multi-dimension comparisons.
- "diagram": {"layout":"diagram","title":"...","diagram":{"kind":"flow|steps|timeline|pyramid|funnel|cycle","nodes":["short labels, 2-6 words each"]},"notes":"..."} — exactly 3 to 6 nodes. Use flow for processes, steps for numbered how-to, timeline for history/roadmap, pyramid for hierarchy/levels, funnel for conversion stages, cycle for loops/feedback.
- "image-right" / "image-left": {"layout":"...","title":"...","bullets":["2-4 short bullets"],"imagePrompt":"a concrete, camera-ready scene or flat illustration idea for this slide, max 20 words, no text inside the image","notes":"..."}
- "quote": {"layout":"quote","title":"...","quote":{"text":"a memorable one-sentence insight","author":"optional attribution"},"notes":"..."} — use a real, widely known quote ONLY if you are certain of it; otherwise write an original insight and attribute it to the presenting team (e.g. "The product team"). Never attribute invented quotes to real people.
- "closing": {"layout":"closing","title":"...","subtitle":"...","notes":"..."}
Return JSON exactly in this shape:
{"slides":[{"layout":"...","title":"...","subtitle":"...","bullets":["..."],"bullets2":["..."],"stats":[{"value":"...","label":"...","sub":"..."}],"chart":{"kind":"...","caption":"...","unit":"...","data":[{"label":"...","value":0}]},"diagram":{"kind":"...","nodes":["..."]},"quote":{"text":"...","author":"..."},"imagePrompt":"...","notes":"..."}]
Rules: keep the same number of slides and the same titles as the outline; every content slide gets 2-4 sentence speaker notes; never invent precise statistics — use clearly plausible, round indicative numbers. JSON only.`;
  }

  if (p.type === 'sheet') {
    return `${ctx}

APPROVED OUTLINE (follow it exactly):
${JSON.stringify(outline)}

TASK: Fill the spreadsheet with realistic, plausible data. Vary values; do not repeat identical rows.
Return JSON exactly in this shape:
{"sheetName":"tab name","headers":["same as outline"],"rows":[["cell","cell",123],["cell","cell",456]]}
Rules: rows must be arrays of the SAME length as headers, exactly ${p.length} rows. Use real numbers (no units, no currency symbols) in numeric columns so spreadsheets can compute them; text cells stay text. JSON only.`;
  }

  if (p.type === 'doc') {
    return `${ctx}

APPROVED OUTLINE (follow it exactly):
${JSON.stringify(outline)}

TASK: Write the full document using these block kinds:
- "heading1" / "heading2": section headings (text = heading)
- "paragraph": one solid paragraph, 3-6 sentences (text = paragraph body; inline **bold**, *italic* and [label](http://…url) links are allowed)
- "bullets": a group of 3-6 bullet items (items = array of strings)
- "quote": a notable quote or key statement (text = quote)
- "callout": a highlighted key insight box (text = insight)
- "table": a data table — {"kind":"table","rows":[["HeaderA","HeaderB"],["a","1"],["b","2"]]} with rows[0] the header row; use when the user asks for a comparison/pricing/data table
- "image": a picture — {"kind":"image","caption":"optional caption","text":"one-line description of a fitting visual (used to generate the image later)"}
Return JSON exactly in this shape:
{"blocks":[{"kind":"...","text":"...","items":["..."],"rows":[["..."]],"caption":"..."}]}
Rules: cover every section of the outline, ${p.length} words overall, start with a heading1 and an intro paragraph. JSON only.`;
  }

  return `${ctx}

APPROVED OUTLINE (follow it exactly):
${JSON.stringify(outline)}

TASK: Write the full report using these block kinds:
- "heading1" / "heading2": section headings
- "paragraph": one solid paragraph, 3-6 sentences
- "bullets": 3-6 bullet items (items = array of strings)
- "quote": notable statement
- "callout": highlighted key insight box
- "table": data table — {"kind":"table","rows":[["HeaderA","HeaderB"],["a","1"]]} with rows[0] the header row
- "image": picture — {"kind":"image","caption":"optional caption","text":"one-line description of a fitting visual"}
Return JSON exactly in this shape:
{"blocks":[{"kind":"...","text":"...","items":["..."],"rows":[["..."]],"caption":"..."}]}
Rules: cover every section of the outline. Use concrete facts, numbers and structure suited to a formatted PDF report. JSON only.`;
}

// ------------------------------------------------------------------
// Normalizers: coerce model output into our content shapes
// ------------------------------------------------------------------

export function normalizeOutline(p: GenParams, data: unknown): Outline {
  const d = (data ?? {}) as Record<string, unknown>;

  if (p.type === 'slides') {
    const slides = Array.isArray(d.slides)
      ? d.slides.map((s: Record<string, unknown>) => ({
        title: asString(s.title),
        summary: asString(s.summary),
        layout: coerceOutlineLayout(s.layout),
      }))
      : [];
    if (slides.length === 0) slides.push({ title: asString(d.title) || p.prompt, summary: '', layout: 'bullets' as SlideLayout });
    // first is always the title slide, last always closing
    slides[0].layout = 'title';
    if (slides.length > 1) slides[slides.length - 1].layout = 'closing';
    return {
      kind: 'slides',
      title: asString(d.title) || p.prompt.slice(0, 60),
      subtitle: asString(d.subtitle),
      slides: slides.slice(0, 24),
    };
  }

  if (p.type === 'sheet') {
    let headers = asStringArray(d.headers).slice(0, 10);
    if (headers.length < 2) headers = ['Item', 'Category', 'Value'];
    let rowCount = Number(d.rowCount);
    if (!Number.isFinite(rowCount) || rowCount < 4) rowCount = 8;
    return {
      kind: 'sheet',
      title: asString(d.title) || p.prompt.slice(0, 60),
      sheetName: asString(d.sheetName) || 'Sheet1',
      description: asString(d.description),
      headers,
      rowCount: Math.min(Math.round(rowCount), 60),
    };
  }

  const sectionsRaw = Array.isArray(d.sections)
    ? d.sections
    // salvage: a single section-shaped object at the top level (the parse fell
    // back to an inner fragment of a broken response)
    : d.heading !== undefined && d.sections === undefined
      ? [d]
      : d.sections && typeof d.sections === 'object'
        ? [d.sections]
        : [];
  const sections = sectionsRaw
    .map((s: Record<string, unknown>) => ({ heading: asString(s.heading), summary: asString(s.summary) }))
    .filter(s => s.heading.length > 0);
  return {
    kind: p.type === 'doc' ? 'doc' : 'pdf',
    title: asString(d.title) || p.prompt.slice(0, 60),
    subtitle: asString(d.subtitle),
    sections: sections.length > 0 ? sections : [{ heading: 'Overview', summary: '' }],
  };
}

function normalizeBlock(b: unknown): Block | null {
  if (!b || typeof b !== 'object') return null;
  const r = b as Record<string, unknown>;
  let kindRaw = asString(r.kind ?? r.type ?? r.block).toLowerCase().replace(/[\s_-]/g, '');
  let kind: BlockKind;
  switch (kindRaw) {
    case 'h1': case 'heading1': case 'heading': case 'title': kind = 'heading1'; break;
    case 'h2': case 'heading2': case 'subheading': case 'subtitle': kind = 'heading2'; break;
    case 'para': case 'paragraph': case 'text': case 'body': kind = 'paragraph'; break;
    case 'bullet': case 'bullets': case 'list': case 'bulletlist': case 'listitem': kind = 'bullets'; break;
    case 'quote': case 'quotation': kind = 'quote'; break;
    case 'callout': case 'note': case 'highlight': case 'insight': case 'keyinsight': kind = 'callout'; break;
    case 'table': kind = 'table'; break;
    case 'image': case 'picture': case 'figure': case 'img': kind = 'image'; break;
    default: kind = 'paragraph';
  }
  const text = asString(r.text ?? r.content);
  const items = asStringArray(r.items);
  const rowsRaw = Array.isArray(r.rows) ? r.rows : [];
  const rows = rowsRaw
    .map((row: unknown) => (Array.isArray(row) ? row.map(cell => asString(cell)) : []))
    .filter(row => row.length > 0)
    .slice(0, 40);
  const url = asString(r.url ?? r.src);
  const caption = asString(r.caption ?? r.alt);
  if (kind === 'table' && rows.length > 0) {
    return { id: uid(), kind, text: '', rows };
  }
  if (kind === 'image') {
    // only real http(s)/data URLs belong in url; a prose description stays in
    // text — the exporters render it as a labeled image placeholder.
    const realUrl = /^(https?:\/\/|data:)/i.test(url) ? url : '';
    if (!realUrl && !text) return null;
    return { id: uid(), kind, text: realUrl ? text : text || caption, url: realUrl || undefined, caption: caption || undefined };
  }
  if (kind === 'bullets' && items.length === 0 && text) {
    return { id: uid(), kind, text: '', items: text.split(/\n+/).map(s => s.replace(/^[-•*]\s*/, '').trim()).filter(Boolean) };
  }
  if (!text && items.length === 0) return null;
  if (kind === 'bullets' && items.length === 0) return null;
  return { id: uid(), kind, text, items: kind === 'bullets' ? items : undefined };
}

export function normalizeBlocks(data: unknown): Block[] {
  const d = (data ?? {}) as Record<string, unknown>;
  // salvage: a single block-shaped object at the top level (the parse fell
  // back to an inner fragment of a truncated/corrupt response)
  const raw = Array.isArray(d.blocks)
    ? d.blocks
    : Array.isArray(data)
      ? data
      : d.kind !== undefined && d.blocks === undefined
        ? [d]
        : [];
  const blocks = raw.map(normalizeBlock).filter((b): b is Block => b !== null);
  return blocks.slice(0, 80);
}

export function normalizeSlidesContent(data: unknown, fallbackTitle: string): SlidesContent {
  const d = (data ?? {}) as Record<string, unknown>;
  const raw = Array.isArray(d.slides) ? d.slides : [];
  const slides: SlidesContent['slides'] = raw.map((s: Record<string, unknown>) => {
    const kindRaw = asString(s.kind ?? s.type).toLowerCase();
    const legacyKind: Slide['kind'] | undefined =
      kindRaw === 'title' || kindRaw === 'closing' ? kindRaw : kindRaw === 'content' ? 'content' : undefined;

    let layout = isSlideLayout(s.layout) ? s.layout : undefined;
    // normalize "image" shorthand
    if (layout === ('image' as SlideLayout)) layout = 'image-right';
    if (!layout && legacyKind) layout = legacyKind === 'content' ? 'bullets' : legacyKind;

    const imagePrompt = asString(s.imagePrompt ?? (s.image as Record<string, unknown> | undefined)?.prompt);
    const imageRaw = s.image as Record<string, unknown> | undefined;
    const image: Slide['image'] = imageRaw
      ? { prompt: asString(imageRaw.prompt) || imagePrompt, dataUrl: asString(imageRaw.dataUrl) || undefined }
      : imagePrompt ? { prompt: imagePrompt } : undefined;

    const slide: Slide = {
      layout: layout ?? 'bullets',
      title: asString(s.title, 'Untitled slide'),
      subtitle: asString(s.subtitle) || undefined,
      bullets: asStringArray(s.bullets).slice(0, 8),
      bullets2: asStringArray(s.bullets2).slice(0, 8),
      notes: asString(s.notes) || undefined,
      image: image && image.prompt ? image : undefined,
    };
    if (slide.bullets && slide.bullets.length === 0) delete slide.bullets;
    if (slide.bullets2 && slide.bullets2.length === 0) delete slide.bullets2;

    const chart = normalizeChart(s.chart);
    if (chart) slide.chart = chart;
    const diagram = normalizeDiagram(s.diagram);
    if (diagram) slide.diagram = diagram;
    const stats = normalizeStats(s.stats);
    if (stats) slide.stats = stats;
    const quote = normalizeQuote(s.quote);
    if (quote) slide.quote = quote;

    return slide;
  }).slice(0, 40);

  if (slides.length === 0) {
    slides.push({ layout: 'title', title: fallbackTitle, subtitle: '' });
  }
  // Guarantee first is title, last is closing
  slides[0] = { ...slides[0], layout: 'title' };
  if (slides.length > 1) {
    const last = slides.length - 1;
    slides[last] = { ...slides[last], layout: 'closing' };
  }

  return {
    theme: 'carbon',
    slides,
  };
}

function coerceOutlineLayout(v: unknown): SlideLayout | undefined {
  const raw = asString(v).toLowerCase().replace(/[\s_-]/g, '');
  if (raw === 'image' || raw === 'imageleft' || raw === 'textimage') return 'image-left';
  if (raw === 'imageright' || raw === 'imagestext') return 'image-right';
  if (raw === 'twocolumn' || raw === 'columns' || raw === 'compare') return 'two-column';
  return isSlideLayout(raw) ? raw : undefined;
}

function normalizeChart(v: unknown): ChartSpec | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const r = v as Record<string, unknown>;
  const kind = isChartKind(r.kind) ? r.kind : 'bar';
  const raw = Array.isArray(r.data) ? r.data : [];
  const data: ChartPoint[] = raw
    .map((p: Record<string, unknown>) => ({
      label: asString(p.label ?? p.name ?? p.x),
      value: Math.round((Number(p.value ?? p.y) + Number.EPSILON) * 100) / 100,
    }))
    .filter(p => p.label.length > 0 && Number.isFinite(p.value))
    .slice(0, 12);
  if (data.length < 2) return undefined;
  const spec: ChartSpec = { kind, data };
  const caption = asString(r.caption);
  if (caption) spec.caption = caption;
  const unit = asString(r.unit);
  if (unit) spec.unit = unit;
  return spec;
}

function normalizeDiagram(v: unknown): DiagramSpec | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const r = v as Record<string, unknown>;
  const kind = isDiagramKind(r.kind) ? r.kind : 'flow';
  const nodes = asStringArray(r.nodes ?? r.steps ?? r.items)
    .map(n => n.replace(/^\d+[.):]\s*/, '').trim())
    .filter(Boolean)
    .slice(0, 8);
  if (nodes.length < 2) return undefined;
  return { kind, nodes };
}

function normalizeStats(v: unknown): StatItem[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const stats = v
    .map((it: Record<string, unknown>) => ({
      value: asString(it.value ?? it.number),
      label: asString(it.label ?? it.name),
      sub: asString(it.sub ?? it.detail ?? it.description) || undefined,
    }))
    .filter(it => it.value.length > 0 && it.label.length > 0)
    .slice(0, 6);
  return stats.length >= 2 ? stats : undefined;
}

function normalizeQuote(v: unknown): { text: string; author?: string } | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const r = v as Record<string, unknown>;
  const text = asString(r.text ?? r.quote);
  if (!text) return undefined;
  return { text, author: asString(r.author ?? r.attribution) || undefined };
}

export function normalizeSheetContent(data: unknown, outlineHeaders: string[], rowCount: number): SheetContent {
  const d = (data ?? {}) as Record<string, unknown>;
  let headers = asStringArray(d.headers);
  if (headers.length < 2) headers = outlineHeaders;
  const colCount = headers.length;

  const coerce = (v: unknown): string | number => {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string') {
      const s = v.trim();
      if (s !== '' && /^-?\d{1,3}(,\d{3})*(\.\d+)?$|^-?\d+(\.\d+)?$/.test(s)) {
        const n = Number(s.replace(/,/g, ''));
        if (Number.isFinite(n)) return n;
      }
      return s;
    }
    return '';
  };

  const rawRows = Array.isArray(d.rows) ? d.rows : [];
  const rows = rawRows
    .map((r: unknown) => {
      const arr = Array.isArray(r) ? r : [];
      const cells = arr.map(coerce);
      while (cells.length < colCount) cells.push('');
      return cells.slice(0, colCount);
    })
    .slice(0, 100);

  while (rows.length < Math.min(rowCount, 4)) {
    rows.push(Array.from({ length: colCount }, () => ''));
  }

  const sheetName = asString(d.sheetName) || 'Sheet1';
  const chart = normalizeChart(d.chart);
  return {
    sheets: [{ name: sheetName, headers, rows, ...(chart ? { chart } : {}) }],
  };
}

export function normalizeDocContent(data: unknown, fallbackTitle: string): DocContent {
  const d = (data ?? {}) as Record<string, unknown>;
  return {
    title: asString(d.title) || fallbackTitle,
    blocks: normalizeBlocks(data),
  };
}

export function normalizePdfContent(data: unknown, fallbackTitle: string, fallbackSubtitle: string): PdfContent {
  const d = (data ?? {}) as Record<string, unknown>;
  return {
    title: asString(d.title) || fallbackTitle,
    subtitle: asString(d.subtitle) || fallbackSubtitle,
    blocks: normalizeBlocks(data),
  };
}

export { uid as newId };
