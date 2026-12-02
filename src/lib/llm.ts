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
      if (raw.trim().length > 0 && !looksDegenerate(raw)) return raw;
      if (looksDegenerate(raw)) throw new Error('Degenerate model output (repetition loop)');
      throw new Error('Empty response from model');
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      // 429 = rate limited: transient — back off long enough to ride out the
      // limiter window (10s, then 30s within one call).
      if (/\bstatus 429\b|\btoo many requests\b/i.test(msg)) {
        if (attempt < retries) {
          await new Promise(r => setTimeout(r, 10000 + attempt * 20000));
        }
        continue;
      }
      // Other client (4xx) errors are permanent — retrying cannot fix them
      // and only delays the inevitable failure surface. Fail fast instead.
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
