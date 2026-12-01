// Prompt-size guard for the AI edit/convert pipeline.
//
// Generated decks embed AI images as base64 data-URLs (often 100-200 KB each).
// Serializing the whole document into an LLM prompt blows past the model's
// max prompt length. Instead of dropping the images (data loss) or shrinking
// them (quality loss), we replace every inline data-URL with a short opaque
// reference (<<IMG_1>>) before the prompt is built, and re-attach the real
// bytes to the edited result afterwards. Images never round-trip through the
// model, and edits stay truly targeted.

export interface Compacted {
  /** document with every inline data-URL replaced by a placeholder */
  compact: unknown;
  /** placeholder -> original data-URL mapping used to restore afterwards */
  refs: Record<string, string>;
}

const ref = (i: number) => `<<IMG_${i}>>`;

const DATA_URL = /^data:[\w.+-]+\/[\w.+-]+;base64,/i;
const RAW_BASE64 = /^[A-Za-z0-9+/=]{1000,}$/;

function walkCompact(value: unknown, refs: Record<string, string>, counter: { n: number }): unknown {
  if (typeof value === 'string') {
    if (DATA_URL.test(value) || RAW_BASE64.test(value)) {
      const key = ref(++counter.n);
      refs[key] = value;
      return key;
    }
    return value;
  }
  if (Array.isArray(value)) return value.map(v => walkCompact(v, refs, counter));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = walkCompact(v, refs, counter);
    return out;
  }
  return value;
}

/** Replace inline data-URLs/base64 blobs with opaque placeholders. */
export function compactImages(value: unknown): Compacted {
  const refs: Record<string, string> = {};
  const counter = { n: 0 };
  return { compact: walkCompact(value, refs, counter), refs };
}

function walkRestore(value: unknown, refs: Record<string, string>): unknown {
  if (typeof value === 'string') {
    return Object.prototype.hasOwnProperty.call(refs, value) ? refs[value] : value;
  }
  if (Array.isArray(value)) return value.map(v => walkRestore(v, refs));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = walkRestore(v, refs);
    return out;
  }
  return value;
}

/** Put the original data-URLs back wherever the model echoed the placeholders. */
export function restoreImages(value: unknown, refs: Record<string, string>): unknown {
  if (!Object.keys(refs).length) return value;
  return walkRestore(value, refs);
}
