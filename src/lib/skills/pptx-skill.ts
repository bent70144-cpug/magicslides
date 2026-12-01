// PowerPoint skill — generation guidance, PPTX import/analysis and deck editing.

import JSZip from 'jszip';
import { Slide, SlidesContent } from '../types';
import { SkillDef } from './registry';
import { validateSlides } from '../validate';

export const PPTX_SKILL = {
  meta: {
    id: 'pptx',
    docType: 'slides',
    name: 'PowerPoint Skill',
    description:
      'Generates professional PPTX presentations from natural-language prompts: themed slide decks with charts, diagrams, statistics, quotes and AI images. Imports and re-works existing presentations.',
    capabilities: [
      'Prompt-driven decks with title, section, bullets, two-column, stats, chart, diagram, image and quote layouts',
      'Native PowerPoint charts (bar, line, area, pie, donut, radar) and shape-based diagrams (flow, steps, timeline, pyramid, funnel, cycle)',
      'Speaker notes, consistent themes, typography and accent colors across slides',
      'AI-generated slide imagery embedded in the deck',
      'Imports existing PPTX files, preserving slide order, titles, bullet text, notes and embedded pictures',
    ],
    operations: [
      'generate deck from prompt + outline',
      'import / analyze pptx (slide text, notes, images)',
      'add / delete / duplicate / reorder slides',
      'change layout, theme, fonts and colors',
      'edit chart data and diagram nodes',
      'AI contextual edits (professionalize, expand, trim, add slides)',
      'convert to/from other formats via the harness',
    ],
    dependencies: ['pptxgenjs', 'jszip', 'z-ai-web-dev-sdk (content + images)', 'src/lib/exports/pptx.ts'],
    integration: [
      'src/lib/prompts.ts — outline & content prompt builders',
      'src/lib/harness — generation, edit and conversion routing',
      'src/components/editors/slides-editor.tsx — interactive editing',
      'src/app/api/export — pptx build',
      'src/app/api/import — pptx parsing',
    ],
    imports: ['.pptx'],
    exportFormat: 'pptx',
    exportMime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  } as SkillDef,

  // ------------------------------------------------------------------
  // Edit guidance: prompt fragment injected when the AI edits a deck
  // ------------------------------------------------------------------
  editGuidance: `You are editing an existing presentation. Keep the JSON schema EXACTLY.
Available slide layouts: title, section, bullets, two-column, stats, chart, diagram, image-right, image-left, quote, closing.
- "stats": stats: [{value:"42%",label:"...",sub:"..."}] (3-4 items)
- "chart": chart: {kind:"bar|line|area|pie|donut|radar", caption?, unit?, data:[{label,value}]} (4-8 points)
- "diagram": diagram: {kind:"flow|steps|timeline|pyramid|funnel|cycle", nodes:["..."]} (3-6 nodes)
- "image-right"/"image-left": bullets + imagePrompt (short visual description)
Keep unchanged slides byte-identical where possible; keep first slide layout "title" and last slide layout "closing".`,

  validate: validateSlides,

  // ------------------------------------------------------------------
  // Import: parse an uploaded PPTX into the app slide model
  // ------------------------------------------------------------------
  importPptx,
};

// ------------------------------------------------------------------
// PPTX parsing helpers
// ------------------------------------------------------------------

interface SlideText { title: string; body: string[]; hasPicture: boolean; pictureRid?: string; notes?: string }

/** Decode XML entities in extracted text. */
function xmlDecode(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

/** All <a:t> runs concatenated inside one XML fragment, grouped by paragraph <a:p>. */
function paragraphTexts(fragment: string): string[] {
  const paras = fragment.match(/<a:p\b[^>]*>[\s\S]*?<\/a:p>|<a:p\/>/g) ?? [];
  const out: string[] = [];
  for (const p of paras) {
    const runs = p.match(/<a:t>([\s\S]*?)<\/a:t>/g) ?? [];
    const text = runs.map(r => xmlDecode(r.replace(/<\/?a:t>/g, ''))).join('').trim();
    if (text) out.push(text);
  }
  return out;
}

function slideNumber(name: string): number {
  return Number(name.match(/slide(\d+)\.xml$/i)?.[1] ?? 0);
}

async function importPptx(buffer: Buffer | ArrayBuffer): Promise<{ content: SlidesContent; issues: string[] }> {
  const data = buffer instanceof Buffer ? buffer : new Uint8Array(buffer);
  const zip = await JSZip.loadAsync(data);
  const issues: string[] = [];

  const slideFiles = Object.keys(zip.files)
    .filter(n => /^ppt\/slides\/slide\d+\.xml$/i.test(n))
    .sort((a, b) => slideNumber(a) - slideNumber(b));

  if (slideFiles.length === 0) {
    throw new Error('No slides found — is this a .pptx presentation?');
  }

  const relsCache = new Map<string, Map<string, string>>();
  const loadRels = async (slidePath: string): Promise<Map<string, string>> => {
    if (relsCache.has(slidePath)) return relsCache.get(slidePath)!;
    const relPath = slidePath.replace(/slides\/(slide\d+\.xml)/i, 'slides/_rels/$1.rels');
    const map = new Map<string, string>();
    const relFile = zip.files[relPath];
    if (relFile) {
      const xml = await relFile.async('string');
      const rels = xml.match(/<Relationship\b[^>]*>/g) ?? [];
      for (const rel of rels) {
        const id = rel.match(/ Id="([^"]+)"/)?.[1];
        const target = rel.match(/ Target="([^"]+)"/)?.[1];
        if (id && target) map.set(id, target.replace(/^\//, ''));
      }
    }
    relsCache.set(slidePath, map);
    return map;
  };

  const readMedia = async (target: string): Promise<string | undefined> => {
    const path = target.startsWith('ppt/') ? target : `ppt/${target.replace(/^\.\.\//, '')}`;
    const file = zip.files[path];
    if (!file) return undefined;
    const b64 = await file.async('base64');
    const ext = (path.match(/\.(\w+)$/)?.[1] ?? 'png').toLowerCase();
    const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'gif' ? 'image/gif' : `image/${ext}`;
    return `data:${mime};base64,${b64}`;
  };

  const parsed: SlideText[] = [];
  for (const path of slideFiles) {
    const xml = await zip.files[path].async('string');
    const shapes = xml.match(/<p:sp\b[^>]*>[\s\S]*?<\/p:sp>/g) ?? [];
    const texts: string[] = [];
    let title = '';
    for (const sp of shapes) {
      const isTitlePh = /<p:ph[^>]*type="title"/i.test(sp) || /<p:ph[^>]*type="ctrTitle"/i.test(sp);
      const paras = paragraphTexts(sp);
      if (paras.length === 0) continue;
      if (isTitlePh && !title) { title = paras.join(' '); continue; }
      texts.push(...paras);
    }
    if (!title && texts.length > 0) title = texts.shift() ?? '';

    const hasPicture = /<p:pic\b/.test(xml);
    let pictureRid: string | undefined;
    if (hasPicture) {
      pictureRid = xml.match(/<p:pic[\s\S]*?r:embed="([^"]+)"/)?.[1];
    }

    // speaker notes
    const notesMatch = path.match(/slides\/(slide\d+)\.xml$/i);
    let notes: string | undefined;
    if (notesMatch) {
      const notesPath = `ppt/notesSlides/${notesMatch[1]}-notes.xml` in zip.files
        ? `ppt/notesSlides/${notesMatch[1]}-notes.xml`
        : `ppt/notesSlides/notesSlide${notesMatch[1].replace('slide', '')}.xml`;
      const notesFile = zip.files[notesPath];
      if (notesFile) {
        const nxml = await notesFile.async('string');
        const nShapes = nxml.match(/<p:sp\b[^>]*>[\s\S]*?<\/p:sp>/g) ?? [];
        const noteTexts: string[] = [];
        for (const sp of nShapes) {
          if (/<p:ph[^>]*type="sldNum"/i.test(sp)) continue;
          noteTexts.push(...paragraphTexts(sp));
        }
        notes = noteTexts.join('\n').trim() || undefined;
      }
    }

    parsed.push({ title: title.trim(), body: texts, hasPicture, pictureRid, notes });
  }

  // Map to the app slide model
  const slides: Slide[] = parsed.map((p, i) => {
    const isFirst = i === 0;
    const isLast = i === parsed.length - 1;
    let layout: Slide['layout'] = 'bullets';

    if (isFirst && p.body.length === 0) layout = 'title';
    else if (isLast && p.body.length === 0) layout = 'closing';
    else if (p.hasPicture && p.body.length > 0 && p.pictureRid) layout = 'image-right';
    else if (p.body.length === 0 && !isFirst && !isLast) layout = 'section';

    const slide: Slide = {
      layout,
      title: p.title || 'Untitled slide',
      notes: p.notes,
    };
    if (p.body.length > 0) slide.bullets = p.body.slice(0, 8);

    if (layout === 'title' || layout === 'closing') {
      if (p.body.length > 0) slide.subtitle = p.body.join(' ').slice(0, 160);
    }
    return slide;
  });

  // attach imported pictures to image slides
  for (let i = 0; i < slides.length; i++) {
    const p = parsed[i];
    if (p.pictureRid && (slides[i].layout === 'image-right' || slides[i].layout === 'image-left' || slides[i].layout === 'title' || slides[i].layout === 'section')) {
      const rels = await loadRels(slideFiles[i]);
      const target = rels.get(p.pictureRid);
      if (target && /\.(png|jpe?g|gif|webp|bmp)$/i.test(target)) {
        const dataUrl = await readMedia(target);
        if (dataUrl) {
          slides[i].image = { prompt: 'Imported from the original deck', dataUrl };
        }
      }
    }
  }

  if (slides.length > 0) {
    slides[0] = { ...slides[0], layout: 'title' };
    if (slides.length > 1) {
      const last = slides.length - 1;
      slides[last] = { ...slides[last], layout: 'closing' };
    }
  }

  issues.push('Imported slides keep order, titles, bullet text, notes and embedded pictures; charts in the original file are flattened to their text.');

  return { content: { theme: 'carbon', slides }, issues };
}
