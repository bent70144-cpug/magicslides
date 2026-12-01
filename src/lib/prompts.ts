import {
  Block, BlockKind, GenParams, Outline, PdfContent, SheetContent, SlidesContent, Slide, DocContent,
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
Return JSON exactly in this shape:
{"kind":"slides","title":"deck title","subtitle":"one-line deck subtitle","slides":[{"title":"slide title","summary":"what this slide covers, 1 sentence"}]}
Rules: the first slide must be an opening/title slide, the last one a closing/thank-you slide. No more, no fewer than ${p.length} slides. JSON only.`;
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

APPROVED OUTLINE (follow it exactly):
${JSON.stringify(outline)}

TASK: Write the full deck. Every bullet must be a concise, concrete sentence (max 14 words). Include 3-5 bullets for content slides and 2-4 sentence speaker notes.
Return JSON exactly in this shape:
{"slides":[{"kind":"title|content|closing","title":"...","subtitle":"...","bullets":["..."],"notes":"..."}]}
Rules: first slide kind "title" (no bullets), last slide kind "closing" (no bullets), middle slides kind "content" with bullets and notes. Keep the same number of slides and the same titles as the outline. JSON only.`;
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
- "paragraph": one solid paragraph, 3-6 sentences (text = paragraph body)
- "bullets": a group of 3-6 bullet items (items = array of strings)
- "quote": a notable quote or key statement (text = quote)
- "callout": a highlighted key insight box (text = insight)
Return JSON exactly in this shape:
{"blocks":[{"kind":"...","text":"...","items":["..."]}]}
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
Return JSON exactly in this shape:
{"blocks":[{"kind":"...","text":"...","items":["..."]}]}
Rules: cover every section of the outline. Use concrete facts, numbers and structure suited to a formatted PDF report. JSON only.`;
}

// ------------------------------------------------------------------
// Normalizers: coerce model output into our content shapes
// ------------------------------------------------------------------

export function normalizeOutline(p: GenParams, data: unknown): Outline {
  const d = (data ?? {}) as Record<string, unknown>;

  if (p.type === 'slides') {
    const slides = Array.isArray(d.slides)
      ? d.slides.map((s: Record<string, unknown>) => ({ title: asString(s.title), summary: asString(s.summary) }))
      : [];
    if (slides.length === 0) slides.push({ title: asString(d.title) || p.prompt, summary: '' });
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

  const sectionsRaw = Array.isArray(d.sections) ? d.sections : [];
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
    default: kind = 'paragraph';
  }
  const text = asString(r.text ?? r.content);
  const items = asStringArray(r.items);
  if (kind === 'bullets' && items.length === 0 && text) {
    return { id: uid(), kind, text: '', items: text.split(/\n+/).map(s => s.replace(/^[-•*]\s*/, '').trim()).filter(Boolean) };
  }
  if (!text && items.length === 0) return null;
  if (kind === 'bullets' && items.length === 0) return null;
  return { id: uid(), kind, text, items: kind === 'bullets' ? items : undefined };
}

export function normalizeBlocks(data: unknown): Block[] {
  const d = (data ?? {}) as Record<string, unknown>;
  const raw = Array.isArray(d.blocks) ? d.blocks : Array.isArray(data) ? data : [];
  const blocks = raw.map(normalizeBlock).filter((b): b is Block => b !== null);
  return blocks.slice(0, 80);
}

export function normalizeSlidesContent(data: unknown, fallbackTitle: string): SlidesContent {
  const d = (data ?? {}) as Record<string, unknown>;
  const raw = Array.isArray(d.slides) ? d.slides : [];
  const slides: SlidesContent['slides'] = raw.map((s: Record<string, unknown>) => {
    const kindRaw = asString(s.kind ?? s.type).toLowerCase();
    const kind: Slide['kind'] = kindRaw === 'title' || kindRaw === 'closing' ? kindRaw : 'content';
    return {
      kind,
      title: asString(s.title, 'Untitled slide'),
      subtitle: asString(s.subtitle) || undefined,
      bullets: asStringArray(s.bullets).slice(0, 8),
      notes: asString(s.notes) || undefined,
    };
  }).slice(0, 40);

  if (slides.length === 0) {
    slides.push({ kind: 'title', title: fallbackTitle, subtitle: '' });
  }
  // Guarantee first is title, last is closing
  slides[0].kind = 'title';
  const last = slides[slides.length - 1];
  if (slides.length > 1) last.kind = 'closing';

  return {
    theme: 'carbon',
    slides,
  };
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

  return {
    sheetName: asString(d.sheetName) || 'Sheet1',
    headers,
    rows,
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
