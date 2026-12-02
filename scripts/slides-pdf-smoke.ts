import { buildSlidesPdf } from '../src/lib/exports/slides-pdf';
import { PDF_SKILL } from '../src/lib/skills/pdf-skill';

// Smoke test: build a deck PDF with every layout and inspect the result.
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
).toString('base64');

async function main() {
  const content = {
    theme: 'forest',
    slides: [
      { layout: 'title', title: 'Deck smoke test', subtitle: 'All eleven layouts' },
      { layout: 'section', title: 'Chapter one' },
      { layout: 'bullets', title: 'Plain bullets', bullets: ['First point', 'Second point', 'Third point'] },
      { layout: 'two-column', title: 'Pros and cons', bullets: ['Fast', 'Cheap'], bullets2: ['Hard to quit', 'Battery drain'] },
      { layout: 'stats', title: 'By the numbers', stats: [
        { value: '42%', label: 'Margin', sub: 'vs 31% last year' },
        { value: '2.4M', label: 'Users' },
        { value: '10x', label: 'Faster' },
      ] },
      { layout: 'chart', title: 'Growth', chart: { kind: 'bar', data: [
        { label: 'Q1', value: 12 }, { label: 'Q2', value: 24 }, { label: 'Q3', value: 18 },
      ] } },
      { layout: 'chart', title: 'Share', chart: { kind: 'pie', data: [
        { label: 'A', value: 5 }, { label: 'B', value: 3 }, { label: 'C', value: 2 },
      ] } },
      { layout: 'chart', title: 'Trend', chart: { kind: 'line', data: [
        { label: 'Jan', value: 3 }, { label: 'Feb', value: 9 }, { label: 'Mar', value: 6 }, { label: 'Apr', value: 11 },
      ] } },
      { layout: 'diagram', title: 'Flow', diagram: { kind: 'flow', nodes: ['Discover', 'Design', 'Build'] } },
      { layout: 'diagram', title: 'Steps', diagram: { kind: 'steps', nodes: ['Install', 'Configure', 'Verify'] } },
      { layout: 'diagram', title: 'Timeline', diagram: { kind: 'timeline', nodes: ['2023', '2024', '2025'] } },
      { layout: 'diagram', title: 'Pyramid', diagram: { kind: 'pyramid', nodes: ['Goal', 'Strategy', 'Tactics'] } },
      { layout: 'diagram', title: 'Funnel', diagram: { kind: 'funnel', nodes: ['Leads', 'Trials', 'Buys'] } },
      { layout: 'diagram', title: 'Cycle', diagram: { kind: 'cycle', nodes: ['Plan', 'Do', 'Check', 'Act'] } },
      { layout: 'image-right', title: 'With image', bullets: ['One', 'Two'], image: { prompt: 'a forest', dataUrl: `data:image/png;base64,${TINY_PNG}` } },
      { layout: 'image-left', title: 'No image yet', bullets: ['Placeholder'], image: { prompt: 'a river at dawn' } },
      { layout: 'quote', title: 'Perspective', quote: { text: 'Simplicity is the ultimate sophistication.', author: 'Anonymous' } },
      { layout: 'closing', title: 'Thank you', subtitle: 'Questions welcome' },
    ],
  };

  const buf = await buildSlidesPdf('Deck smoke test', content as never);
  console.log('bytes:', buf.length);
  await (await import('fs/promises')).writeFile('/tmp/render/deck-smoke.pdf', buf);
  console.log('saved: /tmp/render/deck-smoke.pdf');
  console.log('pdf magic:', buf.subarray(0, 5).toString());

  // Page count: count /Type /Page objects (not /Pages)
  const s = buf.toString('latin1');
  const pages = (s.match(/\/Type[\s]*\/Page[^s]/g) ?? []).length;
  console.log('pages:', pages, '(expected 18)');
  console.log('page size marker found:', /MediaBox\s*\[\s*0\s*0\s*960\s*540/.test(s));

  const { content: parsed } = PDF_SKILL.importPdf(buf);
  console.log('imported text length:', parsed.blocks.length, 'blocks');
}

main().catch(e => { console.error('FAILED:', e.message); console.error(e.stack?.split('\n').slice(0, 8).join('\n')); process.exit(1); });
