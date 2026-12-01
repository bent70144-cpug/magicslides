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
export type SlideKind = 'title' | 'content' | 'closing';

export interface Slide {
  kind: SlideKind;
  title: string;
  subtitle?: string;
  bullets?: string[];
  notes?: string;
}

export interface SlidesContent {
  theme: string;
  slides: Slide[];
}

// ---------- Doc / PDF blocks ----------
export type BlockKind = 'heading1' | 'heading2' | 'paragraph' | 'bullets' | 'quote' | 'callout';

export const BLOCK_KINDS: BlockKind[] = ['heading1', 'heading2', 'paragraph', 'bullets', 'quote', 'callout'];

export interface Block {
  id: string;
  kind: BlockKind;
  text: string;
  items?: string[];
}

export interface DocContent {
  title: string;
  blocks: Block[];
}

export interface PdfContent {
  title: string;
  subtitle: string;
  blocks: Block[];
}

// ---------- Sheet ----------
export interface SheetContent {
  sheetName: string;
  headers: string[];
  rows: (string | number)[][];
}

// ---------- Outlines ----------
export interface SlidesOutline {
  kind: 'slides';
  title: string;
  subtitle: string;
  slides: { title: string; summary: string }[];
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
}

export const SLIDE_THEMES: SlideTheme[] = [
  { id: 'carbon', name: 'Carbon', bg: '18181b', fg: 'fafafa', accent: '34d399', muted: 'a1a1aa' },
  { id: 'ivory', name: 'Ivory', bg: 'fafaf9', fg: '1c1917', accent: '059669', muted: '78716c' },
  { id: 'forest', name: 'Forest', bg: '0a2e25', fg: 'ecfdf5', accent: '6ee7b7', muted: 'a7f3d0' },
  { id: 'sandstone', name: 'Sandstone', bg: 'fdf6e3', fg: '44403c', accent: 'd97706', muted: 'a8a29e' },
  { id: 'plum', name: 'Plum', bg: '231c28', fg: 'faf5ff', accent: 'e879f9', muted: 'd8b4fe' },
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
