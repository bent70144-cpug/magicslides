'use client';

import { ArrowRight, BarChart3, Check, Download, FileDown, FileType, FileText, ImagePlus, Pencil, Presentation, Sparkles, Table2, Languages, Save, MonitorPlay, Palette } from 'lucide-react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Composer } from './composer';
import { TypeIcon } from '@/components/shared/brand';
import { useApp } from '@/store/app-store';

const FORMATS = [
  {
    type: 'slides' as const,
    title: 'Slides',
    desc: 'Full presentation decks — title and section slides, bullets, charts, diagrams, big-number stats, quotes, AI-generated images and speaker notes across seven designer themes.',
    points: ['Charts: bar, line, pie, donut, radar', 'Diagrams: flow, timeline, pyramid, funnel, cycle', 'AI-generated images & stat callouts', 'Export to PowerPoint (.pptx)'],
  },
  {
    type: 'doc' as const,
    title: 'Docs',
    desc: 'Structured documents with headings, paragraphs, bullet groups, quotes and highlighted callouts.',
    points: ['Six content block types', 'Reorder & restyle blocks', 'Autosave while you edit', 'Export to Word (.docx) or PDF'],
  },
  {
    type: 'sheet' as const,
    title: 'Sheets',
    desc: 'Data spreadsheets with realistic values, numeric columns, totals row and a clean zebra-striped layout.',
    points: ['Edit any cell inline', 'Add / remove rows & columns', 'Automatic column sums', 'Export to Excel (.xlsx)'],
  },
  {
    type: 'pdf' as const,
    title: 'PDFs',
    desc: 'Formatted reports on a real paper layout — title block, styled sections and paginated output.',
    points: ['Paper-style preview', 'Quotes, callouts & bullet blocks', 'Automatic pagination', 'Export to PDF (.pdf)'],
  },
];

const FEATURES = [
  { icon: Pencil, title: 'Fully editable', desc: 'Every generated word lives in an editor. Change titles, swap bullets, edit chart data — then download.' },
  { icon: Download, title: 'Native file exports', desc: 'Real PPTX, DOCX, XLSX and PDF files — open them straight into PowerPoint, Word, Excel or any reader.' },
  { icon: BarChart3, title: 'Data visuals', desc: 'Decks come alive with native charts, six diagram types, big-number stat rows, pull quotes and AI-generated images.' },
  { icon: ImagePlus, title: 'AI images', desc: 'Image slides get a generated picture from your prompt — regenerate or restyle any of them with one click.' },
  { icon: MonitorPlay, title: 'Present mode', desc: 'Rehearse right in the browser — fullscreen presenting with arrow-key navigation.' },
  { icon: Palette, title: 'Seven deck themes', desc: 'From Carbon to Sandstone, applied to previews, present mode and the exported files alike.' },
  { icon: Languages, title: '8+ languages', desc: 'Write your prompt in the language you need the document in. The output follows.' },
  { icon: Save, title: 'Autosave library', desc: 'Documents land in your library and stay in sync while you edit.' },
];

const STEPS = [
  { n: '01', title: 'Describe it once', desc: 'Pick a format — slides, doc, sheet or PDF — and write a prompt. Tune length, audience, tone and language.' },
  { n: '02', title: 'Review the outline', desc: 'The AI proposes a structure first. Read it, tweak headings, or regenerate until the skeleton feels right.' },
  { n: '03', title: 'Edit & download', desc: 'A complete document opens in the editor. Polish anything, then export a real PPTX, DOCX, XLSX or PDF file.' },
];

const FAQS = [
  { q: 'What exactly do I get to download?', a: 'A real file generated from your edited document: .pptx for slides, .docx for docs, .xlsx for sheets and .pdf for reports. Docs can also be exported as PDF. All files open directly in PowerPoint, Word, Excel or any PDF reader.' },
  { q: 'Can I edit the content after it is generated?', a: 'Yes — that is the point. Every title, bullet, paragraph, callout, block and spreadsheet cell is editable in the studio. Changes autosave to your library, and downloads always reflect your latest edits.' },
  { q: 'How does the two-step generation work?', a: 'First the AI drafts an outline — slide titles, document sections or column headers — so you can check the structure before the full content is written. Edit the outline, regenerate it, or approve it to continue.' },
  { q: 'Which languages can I generate in?', a: 'The composer supports English, Chinese, Spanish, French, German, Japanese, Portuguese and Korean. Whatever you select is the language the entire document is written in.' },
  { q: 'Are my documents stored anywhere?', a: 'Generated documents are saved in your private library on this instance so you can return and keep editing them. Nothing is shared publicly.' },
];

export function Landing() {
  const reset = useApp(s => s.reset);
  return (
    <div className="flex-1">
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div
          className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60%_50%_at_50%_0%,color-mix(in_oklab,var(--primary)_14%,transparent),transparent)]"
          aria-hidden="true"
        />
        <div className="mx-auto max-w-4xl px-4 pb-16 pt-14 text-center sm:px-6 sm:pt-20">
          <Badge variant="secondary" className="gap-1.5 rounded-full px-3 py-1 text-xs font-medium">
            <Sparkles className="size-3.5 text-primary" />
            AI document studio
          </Badge>
          <h1 className="mt-5 text-balance text-4xl font-bold leading-[1.1] tracking-tight sm:text-5xl">
            One prompt in.<br className="hidden sm:block" />
            {' '}A finished file out.
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">
            Quartet AI writes and formats <strong className="text-foreground">Slides</strong>,{' '}
            <strong className="text-foreground">Docs</strong>,{' '}
            <strong className="text-foreground">Sheets</strong> and{' '}
            <strong className="text-foreground">PDFs</strong> — editable in your browser,
            exportable as PPTX, DOCX, XLSX and PDF.
          </p>
          <div className="mt-8">
            <Composer />
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="border-t bg-secondary/40 scroll-mt-16">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 className="text-center text-2xl font-bold tracking-tight sm:text-3xl">How it works</h2>
          <p className="mx-auto mt-2 max-w-xl text-center text-muted-foreground">
            From a one-line idea to a polished file in three steps.
          </p>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {STEPS.map(step => (
              <Card key={step.n} className="relative overflow-hidden">
                <span className="absolute right-4 top-3 font-mono text-4xl font-bold text-primary/10">{step.n}</span>
                <CardHeader>
                  <CardTitle className="text-lg">{step.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm leading-relaxed text-muted-foreground">{step.desc}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Four formats */}
      <section id="formats" className="scroll-mt-16">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 className="text-center text-2xl font-bold tracking-tight sm:text-3xl">Four formats, one studio</h2>
          <p className="mx-auto mt-2 max-w-xl text-center text-muted-foreground">
            Each format gets a purpose-built editor and a native file export.
          </p>
          <div className="mt-10 grid gap-4 sm:grid-cols-2">
            {FORMATS.map(f => (
              <Card key={f.type} className="transition-shadow hover:shadow-lg hover:shadow-primary/5">
                <CardHeader className="flex-row items-center gap-3">
                  <span className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <TypeIcon type={f.type} className="size-5" />
                  </span>
                  <div>
                    <CardTitle className="text-lg">{f.title}</CardTitle>
                  </div>
                </CardHeader>
                <CardContent>
                  <p className="text-sm leading-relaxed text-muted-foreground">{f.desc}</p>
                  <ul className="mt-4 space-y-2">
                    {f.points.map(p => (
                      <li key={p} className="flex items-start gap-2 text-sm">
                        <Check className="mt-0.5 size-4 shrink-0 text-primary" />
                        <span className="text-muted-foreground">{p}</span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Feature grid */}
      <section className="border-t bg-secondary/40">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 className="text-center text-2xl font-bold tracking-tight sm:text-3xl">Built for real work</h2>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(f => (
              <Card key={f.title} className="border bg-card">
                <CardContent className="pt-6">
                  <span className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <f.icon className="size-4.5" />
                  </span>
                  <h3 className="mt-3 font-semibold">{f.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{f.desc}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Export strip */}
      <section className="border-t">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-3 px-4 py-10 text-sm text-muted-foreground sm:px-6">
          <FileDown className="size-4 text-primary" />
          <span className="font-medium text-foreground">Exports:</span>
          <span className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1"><Presentation className="size-3.5" /> PowerPoint .pptx</span>
          <span className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1"><FileText className="size-3.5" /> Word .docx</span>
          <span className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1"><Table2 className="size-3.5" /> Excel .xlsx</span>
          <span className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1"><FileType className="size-3.5" /> PDF .pdf</span>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-16 border-t bg-secondary/40">
        <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
          <h2 className="text-center text-2xl font-bold tracking-tight sm:text-3xl">Frequently asked questions</h2>
          <Accordion type="single" collapsible className="mt-8">
            {FAQS.map((f, i) => (
              <AccordionItem key={i} value={`q-${i}`}>
                <AccordionTrigger className="text-left text-[15px] font-medium">{f.q}</AccordionTrigger>
                <AccordionContent className="text-sm leading-relaxed text-muted-foreground">
                  {f.a}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </section>

      {/* CTA */}
      <section className="border-t">
        <div className="mx-auto max-w-6xl px-4 py-16 text-center sm:px-6">
          <h2 className="text-balance text-2xl font-bold tracking-tight sm:text-3xl">Ready to make your next document?</h2>
          <p className="mx-auto mt-2 max-w-lg text-muted-foreground">
            One prompt is all it takes. No sign-up, no credit card.
          </p>
          <Button
            size="lg"
            className="mt-6"
            onClick={() => {
              reset();
              requestAnimationFrame(() => {
                document.getElementById('create')?.scrollIntoView({ behavior: 'smooth' });
              });
            }}
          >
            Start creating
            <ArrowRight className="size-4" />
          </Button>
        </div>
      </section>
    </div>
  );
}
