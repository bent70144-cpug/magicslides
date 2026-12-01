// Intent classification for the document harness. Deterministic keyword
// matching — robust, zero-latency and testable. Recognizes edit vs
// cross-format conversion requests from natural language.

import { DocType } from '../types';

export type HarnessAction = 'edit' | 'convert';

export interface Intent {
  action: HarnessAction;
  /** target document type for conversions */
  targetType?: DocType;
  /** short human explanation, shown to the user in the UI */
  reason: string;
}

const TYPE_WORDS: { type: DocType; words: RegExp }[] = [
  { type: 'slides', words: /\b(presentation|power ?point|pptx?|slide ?deck|\bdeck\b|\bslides?\b|keynote)\b/i },
  { type: 'doc', words: /\b(word( ?doc(ument)?)?|docx|\bdoc\b|document|memo|report file|word file)\b/i },
  { type: 'sheet', words: /\b(spread ?sheet|excel|xlsx|\bsheet\b|\bworkbook\b)\b/i },
  { type: 'pdf', words: /\bpdf\b/i },
];

const CONVERT_VERBS =
  /\b(convert|turn|transform|change|make|switch|export|save)\b[\s\S]*?\b(into|to|as)\b[\s\S]*?\b/i;

/** Classify a user instruction against the current document's type. */
export function classifyInstruction(instruction: string, currentType: DocType): Intent {
  const text = instruction.trim();

  const convertMatch = text.match(
    /\b(?:convert|turn|transform|switch|change)\b[^.!?]*?\b(?:into|to|as)\b[^.!?]*$/i,
  );

  if (convertMatch || CONVERT_VERBS.test(text)) {
    const segment = text;
    let targetType: DocType | undefined;
    let matchedWord = '';
    for (const { type, words } of TYPE_WORDS) {
      if (type === currentType) continue;
      const m = segment.match(words);
      if (m) {
        // take the LAST type mention in the sentence (usually the target)
        const all = segment.match(new RegExp(words.source, 'gi'));
        if (all && all.length > 0 && type !== currentType) {
          targetType = type;
          matchedWord = all[all.length - 1];
          break;
        }
      }
    }

    if (targetType && targetType !== currentType) {
      return {
        action: 'convert',
        targetType,
        reason: `Converting your ${currentType} into a ${targetType}`,
      };
    }
  }

  // "summarize this pdf into a two-page document" style
  const summarizeTo = text.match(
    /\bsummar(?:ize|ise)\b[\s\S]*?\b(into|to|as)\b[\s\S]*?\b(document|doc|word|pdf|report|presentation|slides|deck|spreadsheet|sheet)\b/i,
  );
  if (summarizeTo) {
    const word = summarizeTo[2];
    const type = TYPE_WORDS.find(t => t.words.test(word))?.type;
    if (type && type !== currentType) {
      return { action: 'convert', targetType: type, reason: `Summarizing into a ${type}` };
    }
  }

  return { action: 'edit', reason: 'Editing the current document' };
}
