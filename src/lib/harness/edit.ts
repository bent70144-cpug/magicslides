// AI-driven contextual editing. Takes the current document content plus a
// natural-language instruction, asks the model for the full edited document
// in the same JSON schema, then normalizes + validates the result. Targeted
// edits never regenerate the file from unrelated content: the current content
// IS the context.

import { chatJSON, extractJSON } from '../llm';
import { compactImages, restoreImages } from './compact';
import { PPTX_SKILL } from '../skills/pptx-skill';
import { XLSX_SKILL } from '../skills/xlsx-skill';
import { DOCX_SKILL } from '../skills/docx-skill';
import { PDF_SKILL } from '../skills/pdf-skill';
import {
  DocContent, DocType, PdfContent, SheetContent, SlidesContent,
  migrateSheetContent,
} from '../types';
import { normalizeDocContent, normalizePdfContent, normalizeSlidesContent } from '../prompts';
import { ValidationReport, validateContent } from '../validate';

const SCHEMA_HINTS: Record<DocType, string> = {
  slides: `${PPTX_SKILL.editGuidance}\nOutput the ENTIRE edited deck as JSON: {"theme":"<keep>","slides":[...]}`,
  sheet: `${XLSX_SKILL.editGuidance}\nOutput the ENTIRE edited workbook as JSON: {"sheets":[...]}. To create a chart, set the sheet's "chart": {"kind":"bar|line|area|pie|donut|radar","caption":optional,"unit":optional,"data":[{"label":"...","value":123}]}.`,
  doc: `${DOCX_SKILL.editGuidance}\nOutput the ENTIRE edited document as JSON.`,
  pdf: `${PDF_SKILL.editGuidance}\nOutput the ENTIRE edited report as JSON.`,
};

export function buildEditPrompt(type: DocType, title: string, content: unknown, instruction: string, language?: string): string {
  // inline images (base64 data-URLs) are replaced by opaque refs — see compact.ts
  const { compact } = compactImages(content);
  return `You are the editing engine of a document studio. Edit the ${type.toUpperCase()} below by following the user's instruction precisely.

${SCHEMA_HINTS[type]}

DOCUMENT TITLE: ${title}
CURRENT CONTENT (JSON):
${JSON.stringify(compact)}

USER INSTRUCTION: ${instruction}

Rules:
- Apply ONLY the requested change; leave everything else exactly as it is.
- Inline images appear as opaque references like <<IMG_1>>. Copy them back EXACTLY as-is, in the same fields — never drop, edit or expand them.
- Never output commentary, markdown fences or explanations — only the JSON document.
- Never invent precise statistics; use clearly plausible, round indicative numbers.
- Keep the output language of the existing content${language ? ` (${language})` : ''} unless the instruction explicitly changes it.`;
}

// ------------------------------------------------------------------
// Normalization of edit results per type
// ------------------------------------------------------------------

const trimSlides = (content: SlidesContent): SlidesContent => ({
  theme: content.theme,
  slides: content.slides.slice(0, 60),
});

export function normalizeEdited(type: DocType, raw: unknown, previous: unknown): unknown {
  switch (type) {
    case 'slides': {
      const prev = (previous ?? {}) as SlidesContent;
      const edited = normalizeSlidesContent(raw, prev.slides?.[0]?.title ?? 'Untitled deck');
      // keep the previous theme unless the model changed it deliberately
      const rawTheme = raw && typeof raw === 'object' ? String((raw as Record<string, unknown>).theme ?? '') : '';
      edited.theme = rawTheme || prev.theme || 'carbon';
      return trimSlides(edited);
    }
    case 'doc': {
      const prev = (previous ?? {}) as DocContent;
      const edited = normalizeDocContent(raw, prev.title || 'Untitled document');
      edited.settings = prev.settings; // settings only change through the settings UI
      return edited;
    }
    case 'pdf': {
      const prev = (previous ?? {}) as PdfContent;
      const edited = normalizePdfContent(raw, prev.title || 'Untitled report', prev.subtitle ?? '');
      edited.settings = prev.settings;
      edited.annotations = prev.annotations ?? [];
      // re-attach annotations the model may have dropped
      const rawAnn = (raw as Record<string, unknown>)?.annotations;
      if (Array.isArray(rawAnn) && rawAnn.length > 0) {
        edited.annotations = rawAnn
          .map((a: Record<string, unknown>, i: number) => ({
            id: String(a.id ?? `ann-${i}`),
            text: String(a.text ?? ''),
            author: a.author ? String(a.author) : undefined,
            targetBlock: a.targetBlock ? String(a.targetBlock) : undefined,
          }))
          .filter(a => a.text.trim().length > 0);
      }
      return edited;
    }
    case 'sheet': {
      const migrated = migrateSheetContent(raw);
      const prev = migrateSheetContent(previous);
      const sheets = migrated.sheets.map((sheet, si) => {
        const width = sheet.headers.length;
        const rows = sheet.rows.map(row => {
          const cells = [...row];
          while (cells.length < width) cells.push('');
          return cells.slice(0, width);
        });
        const prevChart = prev.sheets[si]?.chart;
        return { ...sheet, rows, ...(sheet.chart ? { chart: sheet.chart } : prevChart ? { chart: prevChart } : {}) };
      });
      return { sheets } satisfies SheetContent;
    }
  }
}

// ------------------------------------------------------------------
// Edit execution with validation + retries on hard failures
// ------------------------------------------------------------------

export interface EditResult {
  content: unknown;
  report: ValidationReport;
  attempts: number;
}

export async function runEditWithRetry(
  type: DocType,
  title: string,
  content: unknown,
  instruction: string,
  language?: string,
): Promise<EditResult> {
  let lastRaw: string | null = null;
  let lastError = '';

  // keep base64 images out of the prompt; restore them into the result below
  const { compact, refs } = compactImages(content);

  for (let attempt = 0; attempt < 3; attempt++) {
    const feedback = attempt === 0
      ? ''
      : `\nCORRECTION FEEDBACK from the previous attempt (fix these and output the full corrected JSON): ${lastError}`;
    const prompt = buildEditPrompt(type, title, compact, instruction + feedback, language);
    lastRaw = await chatJSON(prompt, attempt === 0 ? 1 : 0);
    const parsed = extractJSON(lastRaw);
    const edited = restoreImages(normalizeEdited(type, parsed, content), refs);
    const report = validateContent(type, edited);
    if (report.ok) return { content: edited, report, attempts: attempt + 1 };
    lastError = report.issues.filter(i => i.level === 'error').map(i => i.message).join('; ');
    console.error(`[harness/edit] attempt ${attempt + 1} invalid: ${lastError}`);
  }

  // last attempt's content even with warnings (never hard-crash the edit)
  const parsed = lastRaw ? extractJSON(lastRaw) : null;
  const edited = parsed ? restoreImages(normalizeEdited(type, parsed, content), refs) : content;
  const report = validateContent(type, edited);
  return { content: edited, report, attempts: 3 };
}
