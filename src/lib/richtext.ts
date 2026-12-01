// Inline rich text for paragraph/quote/callout/bullet text.
// Supports **bold**, *italic* and [label](url) links. Shared by the docx and
// pdf exporters so one syntax renders in both formats.

export interface InlineRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  link?: string;
}

/** Split text into styled runs. Plain text yields a single unstyled run. */
export function parseInline(text: string): InlineRun[] {
  const runs: InlineRun[] = [];
  let i = 0;
  const n = text.length;
  let plain = '';

  const pushPlain = () => {
    if (plain) { runs.push({ text: plain }); plain = ''; }
  };

  while (i < n) {
    const rest = text.slice(i);

    // link [label](url)
    const link = rest.match(/^\[([^\]]+)\]\(([^)\s]+)\)/);
    if (link) {
      pushPlain();
      runs.push({ text: link[1], link: link[2] });
      i += link[0].length;
      continue;
    }

    // bold **...** or __...__
    const bold = rest.match(/^\*\*([^*]+)\*\*/) ?? rest.match(/^__([^_]+)__/);
    if (bold) {
      pushPlain();
      runs.push({ text: bold[1], bold: true });
      i += bold[0].length;
      continue;
    }

    // italic *...* or _..._
    const italic = rest.match(/^\*([^*\n]+)\*/);
    if (italic) {
      pushPlain();
      runs.push({ text: italic[1], italic: true });
      i += italic[0].length;
      continue;
    }

    plain += text[i];
    i++;
  }

  pushPlain();
  return runs.length > 0 ? runs : [{ text: '' }];
}

/** Concatenated plain text (for find/replace and length checks). */
export function inlinePlainText(text: string): string {
  return parseInline(text).map(r => r.text).join('');
}

/** Replace across all inline markers — plain replacement preserving markers. */
export function replaceInline(text: string, find: string, replace: string): string {
  return text.split(find).join(replace);
}
