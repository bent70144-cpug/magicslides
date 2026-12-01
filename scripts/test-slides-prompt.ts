import ZAI from 'z-ai-web-dev-sdk';
import { buildContentPrompt, normalizeOutline, normalizeSlidesContent } from '../src/lib/prompts';
import { extractJSON } from '../src/lib/llm';

async function main() {
  const params = {
    type: 'slides' as const,
    prompt: 'Solar energy basics for high-school students',
    audience: 'Students',
    tone: 'Friendly',
    language: 'English',
    length: 5,
    extra: undefined,
  };
  const outline = normalizeOutline(params, {
    kind: 'slides',
    title: 'Solar Energy Basics',
    subtitle: 'Clean power for everyone',
    slides: [
      { title: 'Solar Energy Basics', summary: 'Opening', layout: 'title' },
      { title: 'Why Solar', summary: 'The case for solar', layout: 'image-right' },
      { title: 'How Panels Work', summary: 'Science in 3 steps', layout: 'diagram' },
      { title: 'Growth of Solar', summary: 'Capacity over years', layout: 'chart' },
      { title: 'Thank You', summary: 'Closing', layout: 'closing' },
    ],
  });

  const prompt = buildContentPrompt(params, outline);
  console.log('--- PROMPT LENGTH:', prompt.length);

  const zai = await ZAI.create();
  const completion = await zai.chat.completions.create({
    messages: [
      { role: 'assistant', content: 'You are a precise document-generation engine. You always respond with valid JSON only — no markdown fences, no commentary, no text before or after the JSON.' },
      { role: 'user', content: prompt },
    ],
    thinking: { type: 'disabled' },
  });

  const raw = completion.choices[0]?.message?.content ?? '';
  console.log('--- RAW RESPONSE (first 600 chars) ---');
  console.log(raw.slice(0, 600));
  console.log('--- RAW LENGTH:', raw.length);

  // full pipeline check
  try {
    const data = extractJSON(raw);
    const normalized = normalizeSlidesContent(data, outline.title);
    console.log('--- NORMALIZED SLIDES:', normalized.slides.length);
    for (const s of normalized.slides) {
      const extra = [s.chart?.kind, s.diagram?.kind, s.stats?.length, s.quote ? 'quote' : '', s.image ? 'img' : '']
        .filter(Boolean).join(',') || '-';
      console.log(' ', s.layout, '|', s.title.slice(0, 40), '|', extra);
    }
  } catch (err) {
    console.error('--- PIPELINE FAILED:', err);
  }
}

main().catch(err => {
  console.error('FAILED:', err);
  process.exit(1);
});
