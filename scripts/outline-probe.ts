// Directly replicate the outline LLM call to inspect parse behavior.
import { chatJSON } from '../src/lib/llm';
import { extractJSON } from '../src/lib/llm';
import { buildOutlinePrompt } from '../src/lib/prompts';
import { writeFileSync } from 'fs';

const params = {
  type: 'pdf' as const,
  prompt: 'Two-page safety briefing for a small office',
  audience: 'General',
  tone: 'Professional',
  language: 'English',
  length: 800,
};

for (let i = 1; i <= 2; i++) {
  console.log(`--- outline attempt ${i}`);
  const prompt = buildOutlinePrompt(params);
  let raw = '';
  try {
    raw = await chatJSON(prompt, 2);
  } catch (e) {
    console.log('  LLM error:', (e as Error).message.slice(0, 150));
    continue;
  }
  writeFileSync('/tmp/outline-raw.txt', raw);
  console.log(`  raw len: ${raw.length}`);
  console.log('  tail:', JSON.stringify(raw.slice(-120)));
  try {
    const parsed = extractJSON(raw) as Record<string, unknown>;
    console.log('  parsed keys:', Object.keys(parsed));
    const secs = parsed.sections;
    console.log('  sections type:', Array.isArray(secs) ? `array(${secs.length})` : typeof secs);
    if (Array.isArray(secs)) {
      console.log('  section 0:', JSON.stringify(secs[0])?.slice(0, 120));
    }
  } catch (e) {
    console.log('  extractJSON FAILED:', (e as Error).message);
  }
}
