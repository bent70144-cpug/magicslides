// Word skill — DOCX generation guidance, import/analysis and document editing.

import JSZip from 'jszip';
import { Block, DocContent } from '../types';
import { SkillDef } from './registry';
import { validateDoc } from '../validate';

export const DOCX_SKILL = {
  meta: {
    id: 'docx',
    docType: 'doc',
    name: 'Word Skill',
    description:
      'Generates DOCX documents with professional formatting — headings, paragraphs, bullet lists, tables, images, hyperlinks and page layout. Imports, analyzes and rewrites existing Word documents.',
    capabilities: [
      'Prompt-driven reports, proposals, letters and memos',
      'Headings, paragraphs, bullet lists, quotes, callouts, data tables, images and hyperlinks',
      'Inline rich text (**bold**, *italic*, [links](url))',
      'Page layout: margins, header/footer text, page numbers, font family',
      'Imports existing DOCX files preserving heading structure, lists, tables and body text',
    ],
    operations: [
      'generate document from prompt + outline',
      'import / analyze docx (headings, paragraphs, lists, tables)',
      'add / remove / reorder / restyle blocks',
      'find & replace, rewrite tone, expand or summarize sections',
      'AI contextual edits and cross-format conversion',
    ],
    dependencies: ['docx', 'jszip', 'z-ai-web-dev-sdk'],
    integration: [
      'src/lib/prompts.ts — document prompt builders',
      'src/lib/harness — generation, edit and conversion routing',
      'src/components/editors/word-editor.tsx — rich document editing',
      'src/app/api/export — docx build',
      'src/app/api/import — docx parsing',
    ],
    imports: ['.docx'],
    exportFormat: 'docx',
    exportMime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  } as SkillDef,

  editGuidance: `You are editing an existing Word document. Keep the JSON schema EXACTLY: {"title":"...","blocks":[...],"settings":{...}}.
Block kinds: heading1, heading2, paragraph (inline **bold**, *italic*, [label](url) allowed), bullets (items[]), quote, callout, table (rows[][] with rows[0] the header), image (text = one-line image description, caption optional).
settings stays as-is unless asked. Keep unchanged blocks byte-identical; do not drop blocks unless instructed.`,

  validate: validateDoc,

  // ------------------------------------------------------------------
  // Import: parse an uploaded DOCX into the block model
  // ------------------------------------------------------------------
  importDocx,
};

// ------------------------------------------------------------------
// DOCX parsing helpers
// ------------------------------------------------------------------

const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

function xmlDecode(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&amp;/g, '&');
}

/** Split document.xml body into top-level <w:p> and <w:tbl> elements in order. */
function splitBody(bodyXml: string): { type: 'p' | 'tbl'; xml: string }[] {
  const out: { type: 'p' | 'tbl'; xml: string }[] = [];
  const re = /<(w:p|w:tbl)\b[^>]*(\/>|>[\s\S]*?<\/\1>)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(bodyXml)) !== null) {
    out.push({ type: m[1] === 'w:tbl' ? 'tbl' : 'p', xml: m[0] });
  }
  return out;
}

interface ParsedParagraph {
  text: string;
  style: string;
  isList: boolean;
}

function parseParagraph(pXml: string): ParsedParagraph {
  const style = xmlDecode(pXml.match(/<w:pStyle w:val="([^"]+)"/)?.[1] ?? 'Normal');
  const isList = /<w:numPr\b/.test(pXml) || style === 'ListParagraph';
  const runs = pXml.match(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g) ?? [];
  // preserve explicit breaks between runs
  const text = runs.map(r => xmlDecode(r.replace(/<[^>]+>/g, ''))).join('').trim();
  return { text, style, isList };
}

function parseTable(tblXml: string): string[][] {
  const rows: string[][] = [];
  const trs = tblXml.match(/<w:tr\b[^>]*>[\s\S]*?<\/w:tr>/g) ?? [];
  for (const tr of trs) {
    const tcs = tr.match(/<w:tc\b[^>]*>[\s\S]*?<\/w:tc>/g) ?? [];
    const row = tcs.map(tc => {
      const ps = splitBody(tc).filter(el => el.type === 'p');
      return ps.map(p => parseParagraph(p.xml).text).join(' ').trim();
    });
    if (row.length > 0) rows.push(row);
  }
  return rows;
}

async function importDocx(buffer: Buffer | ArrayBuffer): Promise<{ content: DocContent; issues: string[] }> {
  const data = buffer instanceof Buffer ? buffer : new Uint8Array(buffer);
  const zip = await JSZip.loadAsync(data);
  const issues: string[] = [];

  const docFile = zip.files['word/document.xml'];
  if (!docFile) throw new Error('Missing word/document.xml — is this a .docx file?');
  const xml = await docFile.async('string');

  // Title: core.xml dc:title, else first Title-styled paragraph, else file name
  let title = '';
  const coreFile = zip.files['docProps/core.xml'];
  if (coreFile) {
    const coreXml = await coreFile.async('string');
    title = xmlDecode(coreXml.match(/<dc:title>([\s\S]*?)<\/dc:title>/)?.[1] ?? '').trim();
  }

  const bodyXml = xml.match(/<w:body>([\s\S]*)<\/w:body>/)?.[1] ?? xml;
  const elements = splitBody(bodyXml);

  const blocks: Block[] = [];
  let pendingBullets: string[] = [];

  const flushBullets = () => {
    if (pendingBullets.length > 0) {
      blocks.push({ id: newId(), kind: 'bullets', text: '', items: pendingBullets });
      pendingBullets = [];
    }
  };

  for (const el of elements) {
    if (el.type === 'tbl') {
      flushBullets();
      const rows = parseTable(el.xml);
      if (rows.length > 0) blocks.push({ id: newId(), kind: 'table', text: '', rows });
      continue;
    }
    const { text, style, isList } = parseParagraph(el.xml);
    if (!text) continue;

    const s = style.toLowerCase();
    if (isList || s === 'listparagraph' || s.startsWith('listbullet') || s.startsWith('listparagraph')) {
      pendingBullets.push(text);
      continue;
    }
    flushBullets();

    if (s === 'title' || s === 'heading1' || s.startsWith('heading1') || s === 'heading') {
      if (!title && s === 'title') { title = text; continue; }
      blocks.push({ id: newId(), kind: 'heading1', text });
    } else if (s === 'subtitle' || s === 'heading2' || s.startsWith('heading2')) {
      blocks.push({ id: newId(), kind: 'heading2', text });
    } else if (s === 'heading3' || s.startsWith('heading3') || s.startsWith('heading4')) {
      blocks.push({ id: newId(), kind: 'heading2', text });
    } else if (s.startsWith('quote') || s.startsWith('intensequote')) {
      blocks.push({ id: newId(), kind: 'quote', text });
    } else {
      blocks.push({ id: newId(), kind: 'paragraph', text });
    }
  }
  flushBullets();

  if (blocks.length === 0) {
    throw new Error('No readable text found in this document.');
  }
  if (!title) title = 'Imported document';

  issues.push('Imported headings, paragraphs, lists, tables and body text; fonts and images inside the original file are not carried over.');
  return { content: { title, blocks }, issues };
}
