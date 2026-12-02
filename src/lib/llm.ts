import fs from 'fs/promises';
import path from 'path';
import os from 'os';

// Server-side helper for ZAI chat completions.
//
// Implemented as a direct fetch instead of z-ai-web-dev-sdk so the response's
// rate-limit headers are visible. The gateway distinguishes two very different
// 429 situations, and treating them alike made the app unusable:
//
//   1. x-ratelimit-remaining-daily === 0  → the chat's whole daily request
//      budget (300/day) is exhausted. Retrying cannot help — it only burns
//      user-level quota and makes the user wait ~40s per attempt for a
//      guaranteed failure. Surface a clear message instantly instead.
//   2. QPS / 10-minute window throttling   → transient; short backoff and
//      retry actually succeeds.
//
// The request shape mirrors the SDK exactly: same config search order
// (./.z-ai-config, ~/.z-ai-config, /etc/.z-ai-config), same headers
// (Authorization Bearer <apiKey>, X-Token, X-Chat-Id, X-User-Id, X-Z-AI-From).

const SYSTEM = 'You are a precise document-generation engine. You always respond with valid JSON only — no markdown fences, no commentary, no text before or after the JSON.';

interface ZaiConfig {
  baseUrl: string;
  apiKey: string;
  chatId?: string;
  userId?: string;
  token?: string;
}

// Read fresh on EVERY call: the platform rotates the token in /etc/.z-ai-config
// between turns — caching it would reintroduce the 401 "missing X-Token" failures.
async function loadZaiConfig(): Promise<ZaiConfig> {
  const candidates = [
    path.join(process.cwd(), '.z-ai-config'),
    path.join(os.homedir(), '.z-ai-config'),
    '/etc/.z-ai-config',
  ];
  for (const p of candidates) {
    try {
      const cfg = JSON.parse(await fs.readFile(p, 'utf-8'));
      if (cfg.baseUrl && cfg.apiKey) return cfg as ZaiConfig;
    } catch {
      // missing or invalid — try next location
    }
  }
  throw new Error('AI service configuration is unavailable (.z-ai-config not found) — generation is disabled until the environment provides it. Editing, export and the library still work.');
}

export class QuotaExhaustedError extends Error {
  constructor() {
    super(
      'The daily AI generation quota for this chat is used up (300-request limit reached). ' +
      'Generation resumes automatically when the quota resets — meanwhile editing, export and your library keep working.',
    );
    this.name = 'QuotaExhaustedError';
  }
}

interface ChatResult {
  content: string;
}

async function chatCompletion(userPrompt: string): Promise<ChatResult> {
  const cfg = await loadZaiConfig();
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
    body: JSON.stringify({
      messages: [
        { role: 'assistant', content: SYSTEM },
        { role: 'user', content: userPrompt },
      ],
      thinking: { type: 'disabled' },
    }),
    signal: AbortSignal.timeout(180_000),
  });

  if (!res.ok) {
    const bodyText = await res.text().catch(() => '');
    const daily = res.headers.get('x-ratelimit-remaining-daily');

    if (res.status === 429 && daily === '0') {
      // The gateway explicitly reports the daily budget as exhausted:
      // retrying is futile (it also burns user-level quota). Fail instantly.
      throw new QuotaExhaustedError();
    }
    if (res.status === 429) {
      // QPS / 10-min window / header-less throttle — transient.
      throw new Error('AI service is rate limited (transient) — retrying');
    }
    throw new Error(`AI service request failed (${res.status}): ${bodyText.slice(0, 160)}`);
  }

  const data = (await res.json().catch(() => null)) as
    | { choices?: { message?: { content?: string } }[] }
    | null;
  const content = data?.choices?.[0]?.message?.content ?? '';
  return { content };
}

export async function chatJSON(userPrompt: string, retries = 2): Promise<string> {
  let lastError: unknown = null;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const { content } = await chatCompletion(userPrompt);
      if (content.trim().length > 0 && !looksDegenerate(content)) return content;
      if (looksDegenerate(content)) throw new Error('Degenerate model output (repetition loop)');
      throw new Error('Empty response from model');
    } catch (err) {
      lastError = err;
      if (err instanceof QuotaExhaustedError) throw err; // hard stop — no retry
      const msg = err instanceof Error ? err.message : String(err);
      // Transient rate limit / 5xx / network: back off briefly and re-roll.
      if (attempt < retries) {
        const waitMs = /rate limited|status 5\d\d|fetch failed|timeout/i.test(msg) ? 3000 * (attempt + 1) : 800 * (attempt + 1);
        await new Promise(r => setTimeout(r, waitMs));
      }
    }
  }

  // All retries burned on a transient throttle — the user should retry later,
  // not see a raw gateway error.
  const transient = lastError instanceof Error && /rate limited/i.test(lastError.message);
  if (transient) {
    throw new Error('The AI service is busy right now (rate limited). Please try again in a few minutes.');
  }
  throw lastError instanceof Error ? lastError : new Error('AI generation failed');
}

/**
 * Extract the first balanced JSON object/array from raw model output.
 * Handles markdown fences, leading prose, trailing commentary — and truncated
 * output (model hit the token limit mid-JSON) by repairing the cut tail.
 */
export function extractJSON(raw: string): unknown {
  if (!raw) throw new Error('No content to parse');

  // Strip markdown code fences if present
  let text = raw.trim();
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) text = fence[1].trim();

  const direct = tryParse(text);
  if (direct !== FAILED) return direct;

  // Repair malformed/truncated JSON before falling back to inner-object
  // scanning: a cut-off or corrupt outer object must be recovered as the
  // outer document, not replaced by its first complete inner fragment.
  const repaired = repairJSON(text);
  if (repaired !== null) {
    const parsed = tryParse(repaired);
    if (parsed !== FAILED) return parsed;
  }

  // Balanced scan for the first complete JSON value
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '{' || ch === '[') {
      const candidate = scanBalanced(text, i);
      if (candidate !== null) {
        const parsed = tryParse(candidate);
        if (parsed !== FAILED) return parsed;
      }
    }
  }
  throw new Error('Could not parse JSON from model output');
}

const FAILED = Symbol('parse-failed');

/**
 * Detect a repetition-loop failure: the model rambling a short chunk over and
 * over until it exhausts its token budget. Such output is unusable and must
 * trigger a re-roll instead of being parsed.
 */
export function looksDegenerate(raw: string): boolean {
  // an 8-200 char chunk repeated 6+ times consecutively (a repetition-loop)
  const REPEAT = /([\s\S]{8,200}?)\1{5,}/;
  return REPEAT.test(raw);
}

function tryParse(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return FAILED;
  }
}

function scanBalanced(s: string, start: number): string | null {
  const open = s[start];
  const close = open === '{' ? '}' : ']';
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    else if (c === open) depth++;
    else if (c === close) {
      depth--;
      if (depth === 0) return s.slice(start, i + 1);
    }
  }
  return null;
}

/**
 * Tolerant JSON repair for one walk of the string. The model occasionally
 * emits malformed JSON: truncated output (token limit), stray/duplicated
 * closing braces, skipped closers, or trailing prose/fences. This rebuilds
 * the first top-level JSON value, dropping stray closers, auto-closing
 * skipped scopes, terminating cut strings and closing truncated containers.
 */
function repairJSON(text: string): string | null {
  const first = text.search(/[{[]/);
  if (first === -1) return null;
  const s = text.slice(first);

  const out: string[] = [];
  const stack: string[] = []; // expected closers of currently open scopes
  let inString = false;
  let escaped = false;
  let fixed = false; // did we have to change anything?

  // last emitted non-whitespace char — used to detect missing commas
  const prevMeaningful = (): string => {
    for (let k = out.length - 1; k >= 0; k--) {
      const ch = out[k];
      if (!/\s/.test(ch)) return ch;
    }
    return '';
  };
  // value-end followed directly by a new key/element opener — the model
  // omitted the comma between members. Only fires on already-invalid JSON.
  const needsComma = (prev: string): boolean =>
    prev === '}' || prev === ']' || prev === '"' || /[A-Za-z0-9]/.test(prev);

  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inString) {
      out.push(c);
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') {
      const prev = prevMeaningful();
      if (needsComma(prev)) {
        out.push(',');
        fixed = true;
      }
      inString = true;
      out.push(c);
      continue;
    }
    if (c === '{' || c === '[') {
      const prev = prevMeaningful();
      if (needsComma(prev)) {
        out.push(',');
        fixed = true;
      }
      stack.push(c === '{' ? '}' : ']');
      out.push(c);
      continue;
    }
    if (c === '}' || c === ']') {
      const idx = stack.lastIndexOf(c);
      if (idx === -1) {
        // stray closer with no matching scope — drop it
        fixed = true;
      } else {
        // close intermediate scopes the model skipped, then this one
        if (stack.length > idx + 1) fixed = true;
        while (stack.length > idx + 1) out.push(stack.pop() as string);
        stack.pop();
        out.push(c);
        // top-level value just closed — ignore trailing prose/fences
        if (stack.length === 0) {
          fixed = fixed || i !== s.length - 1;
          break;
        }
      }
      continue;
    }
    if (stack.length === 0 && out.length > 0) {
      // stray prose after the top-level value — stop consuming
      fixed = true;
      break;
    }
    out.push(c);
  }

  // perfectly balanced, uncut and fully consumed — nothing to repair
  if (!fixed && stack.length === 0 && !inString && out.length === s.length) return null;

  if (inString) {
    out.push('"');
    fixed = true;
  }
  let body = out.join('');
  body = body.replace(/,\s*$/, '');                    // drop dangling comma
  body = body.replace(/"\s*:\s*$/, '": null');         // orphan key gets null value
  body = body.replace(/,\s*"[^"]*"?\s*$/, '');        // drop dangling (cut) key after comma
  body = body.replace(/\{\s*"[^"]*"?\s*$/, '{');       // only-member key without value
  if (stack.length > 0) body += stack.reverse().join('');
  return body;
}
