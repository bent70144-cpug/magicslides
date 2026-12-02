import ZAI from 'z-ai-web-dev-sdk';

async function main() {
  try {
    const zai = await ZAI.create();
    console.log('ZAI.create() OK');
    const completion = await zai.chat.completions.create({
      messages: [
        { role: 'user', content: 'Reply with the single word: OK' },
      ],
      thinking: { type: 'disabled' },
    });
    console.log('completion OK:', JSON.stringify(completion.choices[0]?.message?.content ?? '').slice(0, 100));
  } catch (err) {
    console.log('FAILED:', err instanceof Error ? err.message : String(err));
    if (err instanceof Error && err.stack) console.log(err.stack.split('\n').slice(0, 5).join('\n'));
  }
}

main();
