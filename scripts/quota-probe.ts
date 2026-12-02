import fs from 'fs/promises';

// Probe quota status: single lightweight request, print bucket info.
// Usage: bun run scripts/quota-probe.ts
async function main() {
  const cfg = JSON.parse(await fs.readFile('/etc/.z-ai-config', 'utf-8'));
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${cfg.apiKey}`,
    'X-Z-AI-From': 'Z',
  };
  if (cfg.chatId) headers['X-Chat-Id'] = cfg.chatId;
  if (cfg.userId) headers['X-User-Id'] = cfg.userId;
  if (cfg.token) headers['X-Token'] = cfg.token;

  const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ messages: [{ role: 'user', content: 'OK' }], thinking: { type: 'disabled' } }),
  });
  const h = (n: string) => res.headers.get(n) ?? '-';
  console.log(
    `${new Date().toISOString()} status=${res.status} daily=${h('x-ratelimit-remaining-daily')}/300 qps=${h('x-ratelimit-remaining-qps')} user10min=${h('x-ratelimit-user-10min-remaining')} userdaily=${h('x-ratelimit-user-daily-remaining')}`,
  );
  if (res.status === 200) console.log('QUOTA RECOVERED');
}
main().catch(e => console.log('ERR:', e.message));
