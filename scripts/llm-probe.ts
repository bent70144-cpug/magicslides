// Quick probe: does the refreshed /etc/.z-ai-config authenticate with the LLM API?
import ZAI from 'z-ai-web-dev-sdk';

try {
  const zai = await ZAI.create();
  const completion = await zai.chat.completions.create({
    messages: [
      { role: 'assistant', content: 'Reply with JSON only.' },
      { role: 'user', content: 'Return {"ok":true} as JSON.' },
    ],
    thinking: { type: 'disabled' },
  });
  const raw = completion.choices[0]?.message?.content ?? '';
  console.log('LLM OK, response:', raw.slice(0, 80));
} catch (err) {
  console.log('LLM FAILED:', (err instanceof Error ? err.message : String(err)).slice(0, 200));
  process.exit(1);
}
