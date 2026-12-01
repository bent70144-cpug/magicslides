// Cross-format conversion coordinated by the harness: slides ⇄ doc ⇄ pdf ⇄ sheet.
// A single LLM call transforms the source content JSON into the target's
// content schema; the result is normalized with the same normalizers the
// generation pipeline uses, then validated like any generated document.

import { chatJSON, extractJSON } from '../llm';
import { compactImages } from './compact';
import { fillSlideImages } from '../image-gen';
import { PPTX_SKILL } from '../skills/pptx-skill';
import { XLSX_SKILL } from '../skills/xlsx-skill';
import { DOCX_SKILL } from '../skills/docx-skill';
import { PDF_SKILL } from '../skills/pdf-skill';
import {
  DocType, SlidesContent, migrateSheetContent,
} from '../types';
import { normalizeDocContent, normalizePdfContent, normalizeSlidesContent } from '../prompts';
import { validateContent } from '../validate';

export interface ConvertTargetShape {
  type: DocType;
  schema: string;
}

const TARGET_SCHEMAS: Record<DocType, string> = {
  slides: `${PPTX_SKILL.editGuidance}
Output JSON: {"theme":"carbon","slides":[...]}. First slide layout "title", last "closing". Re-map the source content into a coherent story arc; keep roughly one slide per section/heading; prefer varied layouts (stats, chart, diagram, image-right, quote).`,
  doc: `${DOCX_SKILL.editGuidance}
Output JSON: {"title":"...","blocks":[...]}. Start with heading1 + intro paragraph, cover every source section, keep the substance (numbers, lists, tables).`,
  pdf: `${PDF_SKILL.editGuidance}
Output JSON: {"title":"...","subtitle":"...","blocks":[...]}. Formatted-report structure: heading1 per section, paragraphs, bullets, callouts for key numbers, tables for tabular data.`,
  sheet: `${XLSX_SKILL.editGuidance}
Output JSON: {"sheets":[{"name":"...","headers":[...],"rows":[[...]]}]}. Extract any tabular/quantitative content into a clean data table; invent NO data — reuse the numbers in the source. If the source has no tabular data, build a summary sheet (headers: Section, Key point, Metric, Notes).`,
};

export function buildConvertPrompt(
  sourceType: DocType,
  sourceTitle: string,
  sourceContent: unknown,
  targetType: DocType,
  instruction: string,
): string {
  const lengthHint = {
    slides: 'A tight deck (5-10 slides).',
    doc: 'A compact document (~600-1500 words).',
    pdf: 'A compact report (4-8 sections).',
    sheet: 'One or two focused worksheets.',
  }[targetType];

  // strip inline images (base64 data-URLs) — target images are generated separately
  const { compact } = compactImages(sourceContent);

  return `Convert a ${sourceType.toUpperCase()} into a ${targetType.toUpperCase()}.

SOURCE TITLE: ${sourceTitle}
SOURCE CONTENT (JSON):
${JSON.stringify(compact)}

TARGET SCHEMA:
${TARGET_SCHEMAS[targetType]}

USER INSTRUCTION: ${instruction}

Rules:
- ${lengthHint}
- Carry over the actual substance: names, numbers, lists, tables, headings. Do not invent new facts or precise statistics.
- Inline images in the source appear as opaque refs like <<IMG_1>> — ignore them; the target document's images are produced separately.
- JSON only — no markdown fences, no commentary.`;
}

export async function runConversion(
  sourceType: DocType,
  sourceTitle: string,
  sourceContent: unknown,
  targetType: DocType,
  instruction: string,
): Promise<{ content: unknown; report: ReturnType<typeof validateContent>; attempts: number }> {
  let lastRaw: string | null = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    const prompt = buildConvertPrompt(sourceType, sourceTitle, sourceContent, targetType, instruction);
    lastRaw = await chatJSON(prompt, attempt === 0 ? 1 : 0);
    const parsed = extractJSON(lastRaw);
    const content = normalizeConverted(targetType, parsed, sourceTitle);
    const report = validateContent(targetType, content);

    if (report.ok) {
      if (targetType === 'slides') {
        // best effort: generate images for the first couple of image slides
        const slidesContent = content as SlidesContent;
        await fillSlideImages(slidesContent.slides, 2);
      }
      return { content, report, attempts: attempt + 1 };
    }
    console.error(`[harness/convert] attempt ${attempt + 1} invalid: ${report.issues.filter(i => i.level === 'error').map(i => i.message).join('; ')}`);
  }

  const parsed = lastRaw ? extractJSON(lastRaw) : null;
  const content = parsed ? normalizeConverted(targetType, parsed, sourceTitle) : null;
  return { content, report: content ? validateContent(targetType, content) : { ok: false, issues: [{ level: 'error', message: 'Conversion failed.' }] }, attempts: 2 };
}

function normalizeConverted(targetType: DocType, raw: unknown, sourceTitle: string): unknown {
  switch (targetType) {
    case 'slides':
      return normalizeSlidesContent(raw, sourceTitle);
    case 'doc':
      return normalizeDocContent(raw, sourceTitle);
    case 'pdf':
      return normalizePdfContent(raw, sourceTitle, '');
    case 'sheet':
      // handles both {sheets:[...]} and legacy {sheetName,headers,rows} shapes
      return migrateSheetContent(raw);
  }
}
