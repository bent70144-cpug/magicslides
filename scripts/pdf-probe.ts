// Probe: what does the model actually return for a PDF content prompt?
import { chatJSON, extractJSON } from '../src/lib/llm';
import { buildContentPrompt, normalizePdfContent, normalizeOutline } from '../src/lib/prompts';

const params = {
  type: 'pdf' as const,
  prompt: 'Two-page safety briefing for a small office',
  audience: 'General',
  tone: 'Professional',
  language: 'English',
  length: 800,
};

// 1. outline (as the app does)
console.log('step 1: outline');

const outlineRaw = await chatJSON(
  `You are a document outliner. Create an outline for: ${params.prompt}. Return JSON {"title":"...","sections":[{"heading":"...","summary":"..."}]}. JSON only.`,
);
const outline = normalizeOutline(params, extractJSON(outlineRaw));
console.log('outline title:', (outline as { title?: string }).title);

// 2. the exact content prompt the app builds
const contentPrompt = buildContentPrompt(params, outline);
console.log('--- content prompt length:', contentPrompt.length);
const raw = await chatJSON(contentPrompt);
console.log('--- raw model output (first 600 chars) ---');
console.log(raw.slice(0, 600));
console.log('--- raw length:', raw.length);

const parsed = extractJSON(raw);
console.log('--- parsed top-level keys:', parsed && typeof parsed === 'object' ? Object.keys(parsed as object) : typeof parsed);
const normalized = normalizePdfContent({ ...((parsed ?? {}) as object), title: (outline as { title: string }).title }, (outline as { title: string }).title, '');
console.log('--- normalized blocks:', normalized.blocks.length);
if (normalized.blocks.length === 0 && parsed && typeof parsed === 'object') {
  const b = (parsed as Record<string, unknown>).blocks;
  console.log('--- raw blocks value:', JSON.stringify(b)?.slice(0, 300));
}
