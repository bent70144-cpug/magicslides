// Shared types for the four document kinds: slides, doc, sheet, pdf

export type DocType = 'slides' | 'doc' | 'sheet' | 'pdf';

export const DOC_TYPES: DocType[] = ['slides', 'doc', 'sheet', 'pdf'];

export function isDocType(v: unknown): v is DocType {
  return v === 'slides' || v === 'doc' || v === 'sheet' || v === 'pdf';
}

export interface GenParams {
  type: DocType;
  prompt: string;
  audience: string;
  tone: string;
  language: string;
  length: number;
  extra?: string;
}

// ---------- Slides ----------
export type SlideKind = 'title' | 'content' | 'closing'; // legacy field, superseded by `layout`

/** Visual layouts the PPT maker can render. */
export type SlideLayout =
  | 'title'        // opening title slide
  | 'section'      // section divider
  | 'bullets'      // title + bullet list
  | 'two-column'   // two lists side by side
  | 'stats'        // big-number highlight row
  | 'chart'        // data visualization
  | 'diagram'      // flow / timeline / pyramid / funnel / cycle / steps
  | 'image-right'  // bullets left, image right
  | 'image-left'   // image left, bullets right
  | 'quote'        // pull quote
  | 'closing';     // closing slide

export const SLIDE_LAYOUTS: SlideLayout[] = [
  'title', 'section', 'bullets', 'two-column', 'stats', 'chart', 'diagram', 'image-right', 'image-left', 'quote', 'closing',
];

export function isSlideLayout(v: unknown): v is SlideLayout {
  return typeof v === 'string' && (SLIDE_LAYOUTS as string[]).includes(v);
}

export interface LayoutMeta {
  id: SlideLayout;
  label: string;
  hint: string;
  /** layouts that carry the title as a big headline rather than a content heading */
  headline?: boolean;
}

export const LAYOUT_META: Record<SlideLayout, LayoutMeta> = {
  title: { id: 'title', label: 'Title', hint: 'Opening slide with deck title', headline: true },
  section: { id: 'section', label: 'Section', hint: 'Big divider between chapters', headline: true },
  bullets: { id: 'bullets', label: 'Bullets', hint: 'Title with a clean bullet list' },
  'two-column': { id: 'two-column', label: 'Two columns', hint: 'Two lists side by side' },
  stats: { id: 'stats', label: 'Stats', hint: 'Row of big highlight numbers' },
  chart: { id: 'chart', label: 'Chart', hint: 'Bar / line / pie / radar data viz' },
  diagram: { id: 'diagram', label: 'Diagram', hint: 'Flow, timeline, pyramid, funnel, cycle' },
  'image-right': { id: 'image-right', label: 'Image + text', hint: 'Bullets with an image on the right' },
  'image-left': { id: 'image-left', label: 'Text + image', hint: 'Image on the left, bullets on the right' },
  quote: { id: 'quote', label: 'Quote', hint: 'Pull quote with attribution', headline: true },
  closing: { id: 'closing', label: 'Closing', hint: 'Thank-you / final slide', headline: true },
};

// ---------- Chart / diagram / stats specs ----------
export type ChartKind = 'bar' | 'line' | 'area' | 'pie' | 'donut' | 'radar';

export const CHART_KINDS: ChartKind[] = ['bar', 'line', 'area', 'pie', 'donut', 'radar'];

export function isChartKind(v: unknown): v is ChartKind {
  return typeof v === 'string' && (CHART_KINDS as string[]).includes(v);
}

export interface ChartPoint {
  label: string;
  value: number;
}

export interface ChartSpec {
  kind: ChartKind;
  /** small caption rendered under the chart */
  caption?: string;
  /** optional unit, e.g. "$" prefix or "%" suffix */
  unit?: string;
  data: ChartPoint[];
}

export type DiagramKind = 'flow' | 'steps' | 'timeline' | 'pyramid' | 'funnel' | 'cycle';

export const DIAGRAM_KINDS: DiagramKind[] = ['flow', 'steps', 'timeline', 'pyramid', 'funnel', 'cycle'];

export function isDiagramKind(v: unknown): v is DiagramKind {
  return typeof v === 'string' && (DIAGRAM_KINDS as string[]).includes(v);
}

export interface DiagramSpec {
  kind: DiagramKind;
  /** node labels, 3-6 entries */
  nodes: string[];
}

export interface StatItem {
  /** display value, e.g. "42%" or "1.2M" */
  value: string;
  label: string;
  sub?: string;
}

export interface QuoteSpec {
  text: string;
  author?: string;
}

export interface SlideImage {
  /** prompt the image was generated from (or will be) */
  prompt: string;
  /** data:image/jpeg;base64,... generated visual */
  dataUrl?: string;
}

export interface Slide {
  /** legacy shape from earlier versions of the app */
  kind?: SlideKind;
  layout?: SlideLayout;
  title: string;
  subtitle?: string;
  bullets?: string[];
  /** right column for two-column layout */
  bullets2?: string[];
  notes?: string;
  chart?: ChartSpec;
  diagram?: DiagramSpec;
  stats?: StatItem[];
  quote?: QuoteSpec;
  image?: SlideImage;
  /** convenience field produced by the model; folded into `image.prompt` */
  imagePrompt?: string;
}

export interface SlidesContent {
  theme: string;
  slides: Slide[];
}

/** Resolve the effective layout for a slide (new or legacy). */
export function slideLayout(s: Slide): SlideLayout {
  if (isSlideLayout(s.layout)) return s.layout;
  if (s.kind === 'title') return 'title';
  if (s.kind === 'closing') return 'closing';
  if (s.chart) return 'chart';
  if (s.diagram) return 'diagram';
  if (s.stats && s.stats.length > 0) return 'stats';
  if (s.quote) return 'quote';
  if (s.image) return 'image-right';
  return 'bullets';
}

/** Ordinal (1-based) of a section slide among the section slides of the deck. */
export function sectionNumberFor(slides: Slide[], index: number): number {
  let n = 0;
  for (let i = 0; i <= index && i < slides.length; i++) {
    if (slideLayout(slides[i]) === 'section') n++;
  }
  return Math.max(1, n);
}

// ---------- Doc / PDF blocks ----------
export type BlockKind =
  | 'heading1' | 'heading2'
  | 'paragraph' | 'bullets'
  | 'quote' | 'callout'
  | 'table'    // data table: first row is the header row
  | 'image';   // embedded picture (data-url or http url)

export const BLOCK_KINDS: BlockKind[] = [
  'heading1', 'heading2', 'paragraph', 'bullets', 'quote', 'callout', 'table', 'image',
];

export type BlockAlign = 'left' | 'center' | 'right';

export interface Block {
  id: string;
  kind: BlockKind;
  text: string;
  items?: string[];
  /** table cells: rows[0] is the header row */
  rows?: string[][];
  /** image src (data-url or http url), also the link target when used with caption */
  url?: string;
  /** image caption / alt text */
  caption?: string;
  align?: BlockAlign;
}

/** Page-level settings for Word documents. */
export interface DocSettings {
  /** page margins in inches: top/right/bottom/left */
  margins?: { top: number; right: number; bottom: number; left: number };
  headerText?: string;
  footerText?: string;
  /** show page numbers in the footer */
  showPageNumbers?: boolean;
  fontFamily?: 'sans' | 'serif';
}

export const DEFAULT_DOC_SETTINGS: Required<Pick<DocSettings, 'fontFamily'>> & DocSettings = {
  fontFamily: 'sans',
};

export interface DocContent {
  title: string;
  blocks: Block[];
  settings?: DocSettings;
}

export interface PdfAnnotation {
  id: string;
  text: string;
  author?: string;
  /** id of the block this note is attached to (optional) */
  targetBlock?: string;
  createdAt?: string;
}

export interface PdfSettings {
  pageSize?: 'A4' | 'LETTER';
  orientation?: 'portrait' | 'landscape';
  showPageNumbers?: boolean;
  /** extra top/bottom/left/right margins in points */
  margin?: number;
}

export interface PdfContent {
  title: string;
  subtitle: string;
  blocks: Block[];
  annotations?: PdfAnnotation[];
  settings?: PdfSettings;
}

// ---------- Sheet ----------
/** A single worksheet. Cells are raw values; formula cells are strings starting with '='. */
export interface WorksheetContent {
  name: string;
  headers: string[];
  rows: (string | number)[][];
  /** optional chart built from this sheet's data */
  chart?: ChartSpec;
}

/** Modern multi-workbook sheet content. */
export interface SheetContent {
  sheets: WorksheetContent[];
}

/** Legacy single-sheet shape stored before the multi-sheet upgrade. */
interface LegacySheetContent {
  sheetName?: string;
  headers?: string[];
  rows?: (string | number)[][];
  sheets?: WorksheetContent[];
}

/** Coerce any stored sheet content (legacy or modern) into the modern shape. */
export function migrateSheetContent(content: unknown): SheetContent {
  const c = (content ?? {}) as LegacySheetContent;
  if (Array.isArray(c.sheets) && c.sheets.length > 0) {
    return {
      sheets: c.sheets.map(s => ({
        name: typeof s?.name === 'string' && s.name ? s.name : 'Sheet1',
        headers: Array.isArray(s?.headers) ? s.headers : [],
        rows: Array.isArray(s?.rows) ? s.rows : [],
        ...(s?.chart ? { chart: s.chart } : {}),
      })),
    };
  }
  const headers = Array.isArray(c.headers) ? c.headers : ['Column 1'];
  const rows = Array.isArray(c.rows) ? c.rows : [];
  return { sheets: [{ name: c.sheetName || 'Sheet1', headers, rows }] };
}

/** First worksheet convenience (single-sheet callers). */
export function primarySheet(content: SheetContent): WorksheetContent {
  return content.sheets[0] ?? { name: 'Sheet1', headers: ['Column 1'], rows: [] };
}

// ---------- Outlines ----------
export interface SlidesOutline {
  kind: 'slides';
  title: string;
  subtitle: string;
  slides: { title: string; summary: string; layout?: SlideLayout }[];
}

export interface SectionsOutline {
  kind: 'doc' | 'pdf';
  title: string;
  subtitle: string;
  sections: { heading: string; summary: string }[];
}

export interface SheetOutline {
  kind: 'sheet';
  title: string;
  sheetName: string;
  description: string;
  headers: string[];
  rowCount: number;
}

export type Outline = SlidesOutline | SectionsOutline | SheetOutline;

// ---------- Stored document ----------
export interface StoredDoc {
  id: string;
  type: DocType;
  title: string;
  prompt: string;
  audience: string;
  tone: string;
  language: string;
  content: unknown;
  createdAt?: string;
  updatedAt?: string;
}

// ---------- Slide themes ----------
export interface SlideTheme {
  id: string;
  name: string;
  bg: string;
  fg: string;
  accent: string;
  muted: string;
  mode: 'dark' | 'light';
}

export const SLIDE_THEMES: SlideTheme[] = [
  { id: 'carbon', name: 'Carbon', bg: '18181b', fg: 'fafafa', accent: '34d399', muted: 'a1a1aa', mode: 'dark' },
  { id: 'ivory', name: 'Ivory', bg: 'fafaf9', fg: '1c1917', accent: '059669', muted: '78716c', mode: 'light' },
  { id: 'forest', name: 'Forest', bg: '0a2e25', fg: 'ecfdf5', accent: '6ee7b7', muted: 'a7f3d0', mode: 'dark' },
  { id: 'sandstone', name: 'Sandstone', bg: 'fdf6e3', fg: '44403c', accent: 'd97706', muted: 'a8a29e', mode: 'light' },
  { id: 'plum', name: 'Plum', bg: '231c28', fg: 'faf5ff', accent: 'e879f9', muted: 'd8b4fe', mode: 'dark' },
  { id: 'rose', name: 'Rose', bg: '2a0d18', fg: 'fff1f2', accent: 'fb7185', muted: 'fda4af', mode: 'dark' },
  { id: 'arctic', name: 'Arctic', bg: 'eef2f6', fg: '1a2230', accent: '0d9488', muted: '5b6b7c', mode: 'light' },
];

export function themeById(id: string): SlideTheme {
  return SLIDE_THEMES.find(t => t.id === id) ?? SLIDE_THEMES[0];
}

export const TYPE_META: Record<DocType, { label: string; plural: string; icon: string; hint: string; lengthLabel: string }> = {
  slides: { label: 'Slides', plural: 'deck', icon: 'presentation', hint: 'e.g. Quarterly business review for a SaaS startup', lengthLabel: 'slides' },
  doc: { label: 'Doc', plural: 'document', icon: 'file-text', hint: 'e.g. A product launch announcement memo', lengthLabel: 'words' },
  sheet: { label: 'Sheet', plural: 'spreadsheet', icon: 'table', hint: 'e.g. Marketing budget tracker for a small team', lengthLabel: 'rows' },
  pdf: { label: 'PDF', plural: 'report', icon: 'file-type', hint: 'e.g. Market research summary on electric vehicles', lengthLabel: 'sections' },
};

export const LENGTH_RANGES: Record<DocType, number[]> = {
  slides: [5, 8, 12, 16],
  doc: [600, 1200, 2000, 3000],
  sheet: [8, 15, 25, 40],
  pdf: [4, 6, 8, 12],
};
