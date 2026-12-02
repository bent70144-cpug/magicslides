import fs from 'fs/promises';

async function main() {
  const cfg = JSON.parse(await fs.readFile('/etc/.z-ai-config', 'utf-8'));
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${cfg.apiKey}`,
    'X-Z-AI-From': 'Z',
  };
  if (cfg.chatId) headers['X-Chat-Id'] = cfg.chatId;
  if (cfg.userId) headers['X-User-Id'] = cfg.userId;
  if (cfg.token) headers['X-Token'] = cfg.token;

  const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      messages: [{ role: 'user', content: 'Say OK' }],
      thinking: { type: 'disabled' },
    }),
  });
  console.log('status:', res.status);
  for (const [k, v] of res.headers.entries()) {
    if (/retry|limit|rate|quota|reset/i.test(k)) console.log(`hdr ${k}: ${v}`);
  }
  const body = await res.text();
  console.log('body:', body.slice(0, 300));
}

main().catch(e => console.log('ERR:', e.message));
