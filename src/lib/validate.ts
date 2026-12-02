// Content validators for the four document formats. Used by the export route
// (hard failures block export), the harness (validate after generation), the
// import route (validate parsed content) and the client (pre-export check).

import {
  Block, DocContent, DocType, PdfContent, SheetContent, SlidesContent,
  isChartKind, isDiagramKind, isSlideLayout, migrateSheetContent, slideLayout,
} from './types';
import { computeWorkbook } from './formula';

export interface ValidationIssue {
  level: 'error' | 'warning';
  message: string;
}

export interface ValidationReport {
  ok: boolean; // false when at least one hard error
  issues: ValidationIssue[];
}

const err = (message: string): ValidationIssue => ({ level: 'error', message });
const warn = (message: string): ValidationIssue => ({ level: 'warning', message });

// ------------------------------------------------------------------
// Slides
// ------------------------------------------------------------------

export function validateSlides(content: SlidesContent): ValidationReport {
  const issues: ValidationIssue[] = [];
  const slides = Array.isArray(content.slides) ? content.slides : [];

  if (slides.length === 0) {
    return { ok: false, issues: [err('The deck has no slides.')] };
  }
  if (slides.length === 1) {
    issues.push(warn('The deck has only one slide — a title and a closing slide make stronger decks.'));
  }
  if (slideLayout(slides[0]) !== 'title') {
    issues.push(err('The first slide must be a title slide.'));
  }
  if (slides.length > 1 && slideLayout(slides[slides.length - 1]) !== 'closing') {
    issues.push(err('The last slide must be a closing slide.'));
  }

  slides.forEach((s, i) => {
    const label = `Slide ${i + 1}`;
    if (!s.title || !s.title.trim()) issues.push(err(`${label}: missing title.`));
    if (s.title && s.title.length > 60) {
      issues.push(warn(`${label}: title is ${s.title.length} characters — keep it under 60 so it fits the headline.`));
    }

    if (!isSlideLayout(s.layout) && s.layout !== undefined) {
      issues.push(warn(`${label}: unknown layout "${s.layout}" — falls back to bullets.`));
    }

    const layout = slideLayout(s);
    if ((layout === 'bullets' || layout === 'image-right' || layout === 'image-left') && !(s.bullets ?? []).some(b => b.trim())) {
      issues.push(warn(`${label}: no bullet content.`));
    }
    const bulletList = s.bullets ?? [];
    if (bulletList.length > 8) {
      issues.push(warn(`${label}: ${bulletList.length} bullets — 8 or fewer fit on one slide.`));
    }
    bulletList.forEach((b, bi) => {
      if (b.length > 90) issues.push(warn(`${label}: bullet ${bi + 1} is ${b.length} characters — trim it under 90 to avoid overflow.`));
    });
    if (layout === 'two-column' && !(bulletList).length && !(s.bullets2 ?? []).length) {
      issues.push(warn(`${label}: both columns are empty.`));
    }
    if (layout === 'stats' && !(s.stats ?? []).length) {
      issues.push(err(`${label}: stats layout with no numbers.`));
    }
    (s.stats ?? []).forEach((st, si) => {
      if (String(st.value).length > 12) issues.push(warn(`${label}: stat ${si + 1} value is too long to read as a big number.`));
    });
    if (layout === 'chart') {
      const chart = s.chart;
      if (!chart || chart.data.length < 2) {
        issues.push(err(`${label}: chart needs at least 2 data points.`));
      } else {
        if (!isChartKind(chart.kind)) issues.push(warn(`${label}: unknown chart kind — renders as bar.`));
        if (chart.data.some(d => !Number.isFinite(d.value))) {
          issues.push(err(`${label}: chart contains non-numeric values.`));
        }
      }
    }
    if (layout === 'diagram') {
      const diagram = s.diagram;
      if (!diagram || diagram.nodes.length < 2) {
        issues.push(err(`${label}: diagram needs at least 2 nodes.`));
      } else if (!isDiagramKind(diagram.kind)) {
        issues.push(warn(`${label}: unknown diagram kind — renders as a flow.`));
      }
    }
    if (layout === 'quote' && !s.quote?.text?.trim()) {
      issues.push(err(`${label}: quote layout with no quote text.`));
    }
    if (layout === 'quote' && s.quote?.text && s.quote.text.length > 200) {
      issues.push(warn(`${label}: quote is ${s.quote.text.length} characters — 200 or fewer fit comfortably.`));
    }
    if ((layout === 'image-right' || layout === 'image-left') && !s.image?.prompt?.trim()) {
      issues.push(warn(`${label}: no image prompt — image will render as a placeholder.`));
    }
  });

  return { ok: !issues.some(i => i.level === 'error'), issues };
}

// ------------------------------------------------------------------
// Blocks (docs + PDFs)
// ------------------------------------------------------------------

export function validateBlocks(blocks: Block[], label: string): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (blocks.length === 0) {
    issues.push(err(`${label}: no content blocks.`));
    return issues;
  }

  blocks.forEach((b, i) => {
    const at = `${label} block ${i + 1} (${b.kind})`;
    switch (b.kind) {
      case 'bullets':
        if (!(b.items ?? []).some(x => x.trim())) issues.push(warn(`${at}: empty bullet list.`));
        break;
      case 'table': {
        const rows = b.rows ?? [];
        if (rows.length < 2) {
          issues.push(warn(`${at}: table needs a header row and at least one data row.`));
        }
        const cols = rows[0]?.length ?? 0;
        if (rows.some(r => r.length !== cols)) {
          issues.push(err(`${at}: table rows have inconsistent column counts.`));
        }
        break;
      }
      case 'image':
        if (!b.url && !b.text?.trim()) {
          issues.push(warn(`${at}: no image source — the placeholder will show its description.`));
        } else if (b.url && !b.url.startsWith('data:') && !/^https?:\/\//.test(b.url)) {
          issues.push(err(`${at}: image url must be an http(s) or data url.`));
        }
        break;
      default:
        if (!b.text?.trim()) issues.push(warn(`${at}: empty text.`));
    }
  });
  return issues;
}

export function validateDoc(content: DocContent): ValidationReport {
  const issues: ValidationIssue[] = [];
  if (!content.title?.trim()) issues.push(err('The document has no title.'));
  issues.push(...validateBlocks(content.blocks ?? [], 'Document'));

  const m = content.settings?.margins;
  if (m && (m.top < 0 || m.bottom < 0 || m.left < 0 || m.right < 0)) {
    issues.push(err('Page margins cannot be negative.'));
  }
  return { ok: !issues.some(i => i.level === 'error'), issues };
}

export function validatePdf(content: PdfContent): ValidationReport {
  const issues: ValidationIssue[] = [];
  if (!content.title?.trim()) issues.push(err('The report has no title.'));
  issues.push(...validateBlocks(content.blocks ?? [], 'Report'));

  (content.annotations ?? []).forEach((a, i) => {
    if (!a.text?.trim()) issues.push(warn(`Annotation ${i + 1} is empty.`));
  });

  const s = content.settings;
  if (s?.pageSize && !['A4', 'LETTER'].includes(s.pageSize)) {
    issues.push(err(`Unknown page size "${s.pageSize}".`));
  }
  if (s?.orientation && !['portrait', 'landscape'].includes(s.orientation)) {
    issues.push(err(`Unknown orientation "${s.orientation}".`));
  }
  if (s?.margin !== undefined && (s.margin < 0 || s.margin > 200)) {
    issues.push(err('PDF margin must be between 0 and 200 pt.'));
  }
  return { ok: !issues.some(i => i.level === 'error'), issues };
}

// ------------------------------------------------------------------
// Sheets
// ------------------------------------------------------------------

export function validateSheet(content: unknown): ValidationReport {
  const issues: ValidationIssue[] = [];
  const normalized = migrateSheetContent(content);

  if (normalized.sheets.length === 0) {
    return { ok: false, issues: [err('The workbook has no worksheets.')] };
  }

  normalized.sheets.forEach((sheet, si) => {
    const label = normalized.sheets.length > 1 ? `Sheet "${sheet.name}"` : 'Sheet';
    if (!sheet.name?.trim()) issues.push(err(`${label}: worksheet has no name.`));

    const headers = sheet.headers ?? [];
    if (headers.length === 0) {
      issues.push(err(`${label}: no column headers.`));
    }
    if (headers.some(h => !String(h).trim())) {
      issues.push(warn(`${label}: an empty column header.`));
    }

    const rows = sheet.rows ?? [];
    if (rows.length === 0) {
      issues.push(warn(`${label}: no data rows.`));
    }
    rows.forEach((row, ri) => {
      if (row.length !== headers.length) {
        issues.push(err(`${label} row ${ri + 1}: expected ${headers.length} cells, found ${row.length}.`));
      }
    });

    if (sheet.chart) {
      if (sheet.chart.data.length < 2) {
        issues.push(warn(`${label}: chart has fewer than 2 data points.`));
      }
    }
    void si;
  });

  // formula evaluation pass (errors reported as warnings — bad formulas should
  // not block exporting the workbook, but the user should know)
  const { errors } = computeWorkbook(normalized.sheets);
  for (const e of errors.slice(0, 12)) {
    issues.push(warn(`Formula in ${e.sheet}!${e.cell} evaluates to ${e.error}: ${e.formula}`));
  }
  if (errors.length > 12) {
    issues.push(warn(`${errors.length - 12} more formula errors.`));
  }

  return { ok: !issues.some(i => i.level === 'error'), issues };
}

// ------------------------------------------------------------------
// Dispatch
// ------------------------------------------------------------------

export function validateContent(type: DocType, content: unknown): ValidationReport {
  switch (type) {
    case 'slides': return validateSlides((content ?? {}) as SlidesContent);
    case 'doc': return validateDoc((content ?? {}) as DocContent);
    case 'pdf': return validatePdf((content ?? {}) as PdfContent);
    case 'sheet': return validateSheet(content);
  }
}

/** Coerce stored content into the current shapes before validation/editing. */
export function normalizeStoredContent(type: DocType, content: unknown): unknown {
  if (type === 'sheet') return migrateSheetContent(content);
  return content;
}
