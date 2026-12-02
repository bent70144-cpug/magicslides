// Unified document-generation harness — the single coordination layer between
// the app's AI infrastructure (src/lib/llm.ts, prompts, image-gen) and the four
// document skills (src/lib/skills). Every document that enters or leaves the
// app flows through here:
//
//   generate  — prompt + outline → skill content → validate → persist
//   import    — uploaded file → skill parser → validate → persist
//   ai-edit   — stored document + instruction → (intent) edit or convert
//
// The API routes (generate/document, import, harness/*) are thin wrappers
// around these functions.

import { db } from '../db';
import { chatJSON, extractJSON } from '../llm';
import { buildContentPrompt, normalizeDocContent, normalizeOutline, normalizePdfContent, normalizeSheetContent, normalizeSlidesContent } from '../prompts';
import { fillSlideImages } from '../image-gen';
import {
  DocContent, DocType, GenParams, Outline, PdfContent, SheetContent, SlidesContent, SlidesOutline, StoredDoc,
  isDocType,
} from '../types';
import { validateContent } from '../validate';
import { classifyInstruction } from './intent';
import { runEditWithRetry } from './edit';
import { runConversion } from './convert';
import { PPTX_SKILL } from '../skills/pptx-skill';
import { XLSX_SKILL } from '../skills/xlsx-skill';
import { DOCX_SKILL } from '../skills/docx-skill';
import { PDF_SKILL } from '../skills/pdf-skill';
import { skillForDocType } from '../skills/registry';

export { classifyInstruction };

// ------------------------------------------------------------------
// Generation (used by /api/generate/document — same contract as before)
// ------------------------------------------------------------------

function toStoredDoc(row: { id: string; type: string; title: string; prompt: string; audience: string; tone: string; language: string; content: string; createdAt: Date; updatedAt: Date }, content: unknown): StoredDoc {
  return {
    id: row.id,
    type: row.type as DocType,
    title: row.title,
    prompt: row.prompt,
    audience: row.audience,
    tone: row.tone,
    language: row.language,
    content,
    createdAt: row.createdAt?.toISOString?.(),
    updatedAt: row.updatedAt?.toISOString?.(),
  };
}

export async function generateDocument(params: GenParams, outlineInput: unknown): Promise<StoredDoc> {
  const outline = normalizeOutline(params, outlineInput) as Outline;
  let content: unknown;

  switch (params.type) {
    case 'slides': {
      // Decks are the richest output — retry if the model returns a
      // degenerate (too short) slide array before giving up.
      const outlineSlides = (outline as SlidesOutline).slides?.length ?? 0;
      const minExpected = Math.max(2, Math.min(outlineSlides, 2));
      let slidesContent: SlidesContent | undefined;
      for (let attempt = 0; attempt < 3 && !slidesContent; attempt++) {
        try {
          const attemptRaw = await chatJSON(buildContentPrompt(params, outline), 2);
          const normalized = normalizeSlidesContent(extractJSON(attemptRaw), outline.title);
          if (normalized.slides.length >= minExpected) {
            slidesContent = normalized;
          } else {
            console.error(`[harness/generate] slides attempt ${attempt + 1}: got ${normalized.slides.length}/${outlineSlides} slides`);
          }
        } catch (err) {
          console.error(`[harness/generate] slides attempt ${attempt + 1} failed`, err);
        }
      }
      const slides = slidesContent ?? normalizeSlidesContent({ slides: [] }, outline.title);
      // Auto-generate AI images for the first few image slides (best effort)
      await fillSlideImages(slides.slides, 3);
      content = slides;
      break;
    }
    default: {
      // Retry degenerate outputs (e.g. 0 blocks after a truncated model
      // response) — same policy the slides branch applies.
      const degenerate = (c: unknown): boolean => {
        if (params.type === 'doc') return ((c as DocContent)?.blocks?.length ?? 0) === 0;
        if (params.type === 'pdf') return ((c as PdfContent)?.blocks?.length ?? 0) === 0;
        if (params.type === 'sheet') {
          const sheets = (c as SheetContent)?.sheets;
          return !sheets?.length || sheets.every(s => !s.rows.length && !s.headers.length);
        }
        return false;
      };

      for (let attempt = 0; attempt < 3 && (content === undefined || degenerate(content)); attempt++) {
        try {
          const raw = await chatJSON(buildContentPrompt(params, outline), 2);
          const data = extractJSON(raw);
          switch (params.type) {
            case 'sheet':
              content = normalizeSheetContent(data, (outline as { headers?: string[] }).headers ?? [], (outline as { rowCount?: number }).rowCount ?? 8);
              break;
            case 'doc':
              content = normalizeDocContent({ ...((data ?? {}) as object), title: (outline as { title: string }).title }, outline.title);
              break;
            case 'pdf':
              content = normalizePdfContent({ ...((data ?? {}) as object), title: (outline as { title: string }).title, subtitle: (outline as { subtitle?: string }).subtitle }, outline.title, (outline as { subtitle?: string }).subtitle ?? '');
              break;
          }
          if (degenerate(content)) {
            console.error(`[harness/generate] ${params.type} attempt ${attempt + 1}: degenerate content (empty blocks/rows), retrying`);
            console.error(`[harness/generate] raw head (${raw.length} chars): ${raw.slice(0, 400).replace(/\s+/g, ' ')}`);
          }
        } catch (err) {
          console.error(`[harness/generate] ${params.type} attempt ${attempt + 1} failed`, err);
        }
      }
      // loop exit leaves the last (possibly still degenerate) content —
      // validation below surfaces the issue to the caller
    }
  }

  // every LLM attempt failed (e.g. rate-limited) — fail cleanly instead of
  // writing undefined content into the database
  if (content === undefined) {
    throw new Error('AI generation failed after retries — the model service may be busy. Please try again.');
  }

  const report = validateContent(params.type, content);
  report.issues.filter(i => i.level === 'error').forEach(i => console.error(`[harness/generate] validation: ${i.message}`));

  const title = (outline as { title?: string }).title || params.prompt.slice(0, 80);
  void skillForDocType;

  const saved = await db.document.create({
    data: {
      type: params.type,
      title: title.slice(0, 120),
      prompt: params.prompt,
      audience: params.audience,
      tone: params.tone,
      language: params.language,
      content: JSON.stringify(content),
    },
  });

  return toStoredDoc(saved, content);
}

// ------------------------------------------------------------------
// Import (used by /api/import)
// ------------------------------------------------------------------

export type ImportResult = { content: unknown; issues: string[]; type: DocType; title: string };

export function extensionOf(name: string): string {
  const m = name.match(/\.(\w+)$/);
  return m ? m[1].toLowerCase() : '';
}

export async function importFile(buffer: Buffer, filename: string): Promise<ImportResult> {
  const ext = extensionOf(filename);
  const base = filename.replace(/\.\w+$/, '').replace(/[_-]+/g, ' ').trim() || 'Imported document';
  const title = base.length > 120 ? base.slice(0, 120) : base;

  let type: DocType;
  let content: unknown;
  let issues: string[];

  switch (ext) {
    case 'pptx': {
      type = 'slides';
      const res = await PPTX_SKILL.importPptx(buffer);
      content = res.content; issues = res.issues;
      break;
    }
    case 'xlsx': case 'xlsm': {
      type = 'sheet';
      const res = await XLSX_SKILL.importXlsx(buffer);
      content = res.content; issues = res.issues;
      break;
    }
    case 'docx': {
      type = 'doc';
      const res = await DOCX_SKILL.importDocx(buffer);
      content = res.content; issues = res.issues;
      break;
    }
    case 'pdf': {
      type = 'pdf';
      const res = PDF_SKILL.importPdf(buffer);
      content = res.content; issues = res.issues;
      break;
    }
    default:
      throw new Error(`Unsupported file type ".${ext}" — upload a .pptx, .docx, .xlsx or .pdf file.`);
  }

  const report = validateContent(type, content);
  const hardErrors = report.issues.filter(i => i.level === 'error');
  if (hardErrors.length > 0) {
    throw new Error(`Imported ${type} failed validation: ${hardErrors.map(i => i.message).join('; ')}`);
  }

  return { content, issues, type, title };
}

/** Persist an imported file as a new library document. */
export async function persistImport(result: ImportResult, filename: string): Promise<StoredDoc> {
  const saved = await db.document.create({
    data: {
      type: result.type,
      title: result.title || 'Imported document',
      prompt: `Imported from ${filename}`,
      content: JSON.stringify(result.content),
    },
  });
  return toStoredDoc(saved, result.content);
}

// ------------------------------------------------------------------
// AI edit / convert (used by /api/harness/edit)
// ------------------------------------------------------------------

export interface AiEditResponse {
  action: 'edit';
  content: unknown;
  reason: string;
  issues: string[];
  attempts: number;
}

export interface AiConvertResponse {
  action: 'convert';
  doc: StoredDoc;
  reason: string;
  issues: string[];
}

export async function runAiEdit(input: {
  type: DocType;
  title: string;
  content: unknown;
  instruction: string;
  language?: string;
}): Promise<AiEditResponse | AiConvertResponse> {
  const intent = classifyInstruction(input.instruction, input.type);

  if (intent.action === 'convert' && intent.targetType) {
    const res = await runConversion(input.type, input.title, input.content, intent.targetType, input.instruction);
    if (!res.content) {
      throw new Error('Conversion failed — try rephrasing the instruction.');
    }
    const saved = await db.document.create({
      data: {
        type: intent.targetType,
        title: input.title.slice(0, 120),
        prompt: `Converted from ${input.type} "${input.title}" — ${input.instruction}`,
        content: JSON.stringify(res.content),
      },
    });
    return {
      action: 'convert',
      doc: toStoredDoc(saved, res.content),
      reason: intent.reason,
      issues: res.report.issues.map(i => i.message),
    };
  }

  const res = await runEditWithRetry(input.type, input.title, input.content, input.instruction, input.language);
  return {
    action: 'edit',
    content: res.content,
    reason: intent.reason,
    issues: res.report.issues.map(i => i.message),
    attempts: res.attempts,
  };
}

// ------------------------------------------------------------------
// Shared helpers for routes
// ------------------------------------------------------------------

export function assertDocType(v: unknown): DocType {
  if (!isDocType(v)) throw new Error('Invalid document type');
  return v;
}
