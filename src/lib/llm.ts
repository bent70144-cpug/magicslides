import ZAI from 'z-ai-web-dev-sdk';

// Server-side only helper around z-ai-web-dev-sdk chat completions.

const SYSTEM = 'You are a precise document-generation engine. You always respond with valid JSON only — no markdown fences, no commentary, no text before or after the JSON.';

export async function chatJSON(userPrompt: string, retries = 2): Promise<string> {
  let lastError: unknown = null;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const zai = await ZAI.create();
      const completion = await zai.chat.completions.create({
        messages: [
          { role: 'assistant', content: SYSTEM },
          { role: 'user', content: userPrompt },
        ],
        thinking: { type: 'disabled' },
      });

      const raw = completion.choices[0]?.message?.content ?? '';
      if (raw.trim().length > 0) return raw;
      throw new Error('Empty response from model');
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      // Client (4xx) errors are permanent — retrying cannot fix them and only
      // delays the inevitable failure surface. Fail fast instead.
      if (/\bstatus 4\d\d\b/i.test(msg)) break;
      if (attempt < retries) {
        await new Promise(r => setTimeout(r, 800 * (attempt + 1)));
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error('AI generation failed');
}

/**
 * Extract the first balanced JSON object/array from raw model output.
 * Handles markdown fences, leading prose, and trailing commentary.
 */
export function extractJSON(raw: string): unknown {
  if (!raw) throw new Error('No content to parse');

  // Strip markdown code fences if present
  let text = raw.trim();
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) text = fence[1].trim();

  const direct = tryParse(text);
  if (direct !== FAILED) return direct;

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
