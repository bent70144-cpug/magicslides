// Reproduce the exact /api/generate/document flow for pdf and capture the raw
// model output when blocks normalize to zero.
import { chatJSON, extractJSON } from '../src/lib/llm';
import { buildContentPrompt, normalizePdfContent } from '../src/lib/prompts';

const OUTLINE = {
  type: 'pdf',
  title: 'Office Safety Briefing',
  subtitle: 'A two-page safety briefing for a small office',
  sections: [
    { heading: 'Introduction', summary: 'Why office safety matters', kind: 'paragraph' },
    { heading: 'Emergency Procedures', summary: 'Evacuation routes and assembly points', kind: 'bullets' },
    { heading: 'Workplace Hazards', summary: 'Common hazards and prevention', kind: 'bullets' },
    { heading: 'First Aid', summary: 'Basic first aid guidance', kind: 'paragraph' },
  ],
};

const params = {
  type: 'pdf' as const,
  prompt: 'Two-page safety briefing for a small office',
  audience: 'General',
  tone: 'Professional',
  language: 'English',
  length: 800,
};

for (let i = 1; i <= 3; i++) {
  const prompt = buildContentPrompt(params, OUTLINE);
  console.log(`--- attempt ${i}: prompt len ${prompt.length}`);
  let raw: string;
  try {
    raw = await chatJSON(prompt, 1);
  } catch (e) {
    console.log('    LLM error:', (e as Error).message.slice(0, 160));
    continue;
  }
  const parsed = extractJSON(raw);
  const keys = parsed && typeof parsed === 'object' ? Object.keys(parsed as object) : typeof parsed;
  const normalized = normalizePdfContent(parsed, OUTLINE.title, OUTLINE.subtitle ?? '');
  console.log(`    raw len: ${raw.length}, top keys: ${JSON.stringify(keys)}, normalized blocks: ${normalized.blocks.length}`);
  if (normalized.blocks.length === 0) {
    console.log('    !!! ZERO BLOCKS — raw output (first 400):');
    console.log(raw.slice(0, 400));
    const b = (parsed as Record<string, unknown> | null)?.blocks;
    if (b !== undefined) console.log('    parsed.blocks:', JSON.stringify(b)?.slice(0, 200));
    import('fs').then(fs => fs.writeFileSync('/tmp/zero-blocks-raw.txt', raw));
    console.log('    saved full raw to /tmp/zero-blocks-raw.txt');
  }
}
