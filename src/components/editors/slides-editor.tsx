'use client';

import { useState } from 'react';
import { ArrowDown, ArrowUp, BarChart3, Copy, Columns2, Flag, Heading1, Image as ImageIcon, ImagePlus,
  List, Loader2, MonitorPlay, PanelTop, Plus, Quote as QuoteIcon, StickyNote, Trash2, TrendingUp,
  Type, Wand2, Workflow,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';
import { useApp } from '@/store/app-store';
import {
  CHART_KINDS, ChartKind, ChartPoint, ChartSpec, DIAGRAM_KINDS, DiagramKind, LAYOUT_META,
  SLIDE_THEMES, SLIDE_LAYOUTS, SlidesContent, Slide, SlideLayout, StatItem, StoredDoc,
  sectionNumberFor, slideLayout, themeById,
} from '@/lib/types';
import { SlideFrame } from './slide-frame';
import { PresentMode } from './present-mode';
import { AutoTextarea } from './auto-textarea';
import { api } from '@/lib/client';
import { cn } from '@/lib/utils';

const LAYOUT_ICONS: Record<SlideLayout, LucideIcon> = {
  title: Heading1,
  section: PanelTop,
  bullets: List,
  'two-column': Columns2,
  stats: TrendingUp,
  chart: BarChart3,
  diagram: Workflow,
  'image-right': ImagePlus,
  'image-left': ImageIcon,
  quote: QuoteIcon,
  closing: Flag,
};

const CHART_LABEL: Record<ChartKind, string> = {
  bar: 'Bar', line: 'Line', area: 'Area', pie: 'Pie', donut: 'Donut', radar: 'Radar',
};

const DIAGRAM_LABEL: Record<DiagramKind, string> = {
  flow: 'Process flow', steps: 'Numbered steps', timeline: 'Timeline',
  pyramid: 'Pyramid', funnel: 'Funnel', cycle: 'Cycle',
};

const isImageLayout = (l: SlideLayout) => l === 'image-right' || l === 'image-left';

function scaffoldFor(l: SlideLayout): Partial<Slide> {
  switch (l) {
    case 'title': return { title: 'Deck title', subtitle: 'One-line subtitle' };
    case 'section': return { title: 'New section', subtitle: '' };
    case 'bullets': return { title: 'New slide', bullets: ['', '', ''] };
    case 'two-column': return { title: 'Compare', bullets: ['First point'], bullets2: ['First point'] };
    case 'stats': return {
      title: 'By the numbers',
      stats: [
        { value: '42%', label: 'A key metric' },
        { value: '2.4M', label: 'Another metric' },
        { value: '10x', label: 'A third metric' },
      ] satisfies StatItem[],
    };
    case 'chart': return {
      title: 'The data story',
      chart: {
        kind: 'bar',
        data: [
          { label: 'Q1', value: 12 }, { label: 'Q2', value: 24 },
          { label: 'Q3', value: 18 }, { label: 'Q4', value: 32 },
        ],
      } satisfies ChartSpec,
    };
    case 'diagram': return {
      title: 'How it works',
      diagram: { kind: 'flow', nodes: ['Discover', 'Design', 'Build', 'Launch'] },
    };
    case 'image-right': return { title: 'A visual moment', bullets: ['Point one', 'Point two'], image: { prompt: '' } };
    case 'image-left': return { title: 'A visual moment', bullets: ['Point one', 'Point two'], image: { prompt: '' } };
    case 'quote': return { title: 'Perspective', quote: { text: 'A memorable one-sentence insight.', author: '' } };
    case 'closing': return { title: 'Thank you', subtitle: 'Questions welcome' };
  }
}

export function SlidesEditor({ doc }: { doc: StoredDoc }) {
  const updateContent = useApp(s => s.updateContent);
  const content = doc.content as SlidesContent;
  const [active, setActive] = useState(0);
  const [presenting, setPresenting] = useState(false);
  const [imgBusy, setImgBusy] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const theme = themeById(content.theme);
  const slides = content.slides;
  const current = slides[Math.min(active, slides.length - 1)];
  const layout = current ? slideLayout(current) : 'bullets';

  const setSlides = (slides: Slide[]) => updateContent({ ...content, slides });
  const setTheme = (theme: string) => updateContent({ ...content, theme });
  const patchSlide = (i: number, patch: Partial<Slide>) =>
    setSlides(slides.map((s, idx) => (idx === i ? { ...s, ...patch } : s)));

  const changeLayout = (l: SlideLayout) => {
    if (!current) return;
    patchSlide(active, { ...scaffoldFor(l), title: current.title, notes: current.notes, layout: l });
  };

  const addSlide = (l: SlideLayout) => {
    const next = [...slides];
    next.splice(active + 1, 0, { ...scaffoldFor(l), layout: l } as Slide);
    setSlides(next);
    setActive(active + 1);
  };

  const removeSlide = (i: number) => {
    if (slides.length <= 1) return;
    setSlides(slides.filter((_, idx) => idx !== i));
    setActive(Math.max(0, Math.min(active, slides.length - 2)));
  };

  const moveSlide = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= slides.length) return;
    const next = [...slides];
    [next[i], next[j]] = [next[j], next[i]];
    setSlides(next);
    setActive(j);
  };

  const duplicateSlide = (i: number) => {
    const next = [...slides];
    const copy: Slide = { ...slides[i], layout: slides[i].layout ?? 'bullets' };
    // fresh copies keep image prompts but reuse the same generated data-url
    next.splice(i + 1, 0, copy);
    setSlides(next);
    setActive(i + 1);
  };

  const generateImage = async (i: number) => {
    const s = slides[i];
    const prompt = (s.image?.prompt || '').trim();
    if (prompt.length < 3) {
      toast.error('Describe the image you want first (at least 3 characters).');
      return;
    }
    setImgBusy(true);
    try {
      const res = await api<{ dataUrl: string }>('/api/generate/image', {
        method: 'POST',
        body: JSON.stringify({ prompt }),
      });
      setSlides(slides.map((sl, idx) => (idx === i ? { ...sl, image: { prompt, dataUrl: res.dataUrl } } : sl)));
      toast.success('Image generated');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Image generation failed');
    } finally {
      setImgBusy(false);
    }
  };

  const missingImages = slides.filter(s => isImageLayout(slideLayout(s)) && !s.image?.dataUrl).length;

  const generateAllImages = async () => {
    const targets = slides
      .map((s, i) => ({ i, prompt: (s.image?.prompt || '').trim() }))
      .filter(({ i, prompt }) => isImageLayout(slideLayout(slides[i])) && !slides[i].image?.dataUrl && prompt.length >= 3);
    if (targets.length === 0) {
      toast.info('Every image slide already has a picture (or needs a prompt first).');
      return;
    }
    setBulkBusy(true);
    let working = [...slides];
    let ok = 0;
    for (const { i, prompt } of targets) {
      try {
        const res = await api<{ dataUrl: string }>('/api/generate/image', {
          method: 'POST',
          body: JSON.stringify({ prompt }),
        });
        working = working.map((sl, idx) => (idx === i ? { ...sl, image: { prompt, dataUrl: res.dataUrl } } : sl));
        updateContent({ ...content, slides: working });
        ok++;
      } catch {
        // skip and continue
      }
    }
    setBulkBusy(false);
    if (ok > 0) toast.success(`Generated ${ok} of ${targets.length} images`);
    else toast.error('Image generation failed — try single slides.');
  };

  if (!current) return null;

  const dark = theme.mode === 'dark';
  const focusRing = dark ? 'focus-within:ring-white/25' : 'focus-within:ring-black/15';

  return (
    <div className="flex h-full min-h-0">
      {/* Thumbnails */}
      <aside className="hidden w-56 shrink-0 flex-col border-r md:flex">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <span className="text-xs font-medium text-muted-foreground">{slides.length} slides</span>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs">
                <Plus className="size-3.5" /> Add
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-80 overflow-y-auto">
              {SLIDE_LAYOUTS.map(l => (
                <DropdownMenuItem key={l} onSelect={() => addSlide(l)}>
                  {(() => { const Icon = LAYOUT_ICONS[l]; return <Icon className="size-3.5" />; })()}
                  <span className="text-xs">{LAYOUT_META[l].label} slide</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <div className="scrollbar-slim flex-1 space-y-2 overflow-y-auto p-2">
          {slides.map((s, i) => (
            <div key={i} className="group">
              <button
                type="button"
                onClick={() => setActive(i)}
                className={cn(
                  'relative block aspect-video w-full overflow-hidden rounded-md text-left transition-shadow',
                  i === active ? 'ring-2 ring-primary ring-offset-2 ring-offset-background' : 'hover:ring-1 hover:ring-primary/40'
                )}
                aria-label={`Slide ${i + 1}: ${s.title}`}
                aria-current={i === active}
              >
                <SlideFrame slide={s} theme={theme} rounded="rounded-none" />
                <span className="absolute bottom-1 left-1 rounded bg-black/55 px-1 font-mono text-[10px] text-white">
                  {i + 1}
                </span>
                {isImageLayout(slideLayout(s)) && (
                  <span
                    className={cn('absolute right-1 top-1 size-3.5 rounded-full border border-white/40',
                      s.image?.dataUrl ? 'bg-emerald-400' : 'bg-amber-400/90')}
                    title={s.image?.dataUrl ? 'Image generated' : 'Image pending'}
                  />
                )}
              </button>
              <div className="flex items-center justify-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                <Button variant="ghost" size="icon" className="size-6" onClick={() => moveSlide(i, -1)} disabled={i === 0} aria-label="Move slide up">
                  <ArrowUp className="size-3" />
                </Button>
                <Button variant="ghost" size="icon" className="size-6" onClick={() => moveSlide(i, 1)} disabled={i === slides.length - 1} aria-label="Move slide down">
                  <ArrowDown className="size-3" />
                </Button>
                <Button variant="ghost" size="icon" className="size-6" onClick={() => duplicateSlide(i)} aria-label="Duplicate slide">
                  <Copy className="size-3" />
                </Button>
                <Button variant="ghost" size="icon" className="size-6 text-destructive" onClick={() => removeSlide(i)} disabled={slides.length <= 1} aria-label="Delete slide">
                  <Trash2 className="size-3" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      </aside>

      {/* Canvas + slide setup */}
      <div className="scrollbar-slim min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-3xl flex-col gap-5 p-4 sm:p-8">
          {/* Theme picker + bulk images */}
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Slide theme">
            <span className="text-xs font-medium text-muted-foreground">Theme</span>
            {SLIDE_THEMES.map(t => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTheme(t.id)}
                aria-pressed={content.theme === t.id}
                aria-label={`${t.name} theme`}
                className={cn(
                  'flex items-center gap-1.5 rounded-full border py-1 pl-1 pr-2.5 text-xs transition-all',
                  content.theme === t.id ? 'border-primary ring-1 ring-primary' : 'hover:border-foreground/30'
                )}
              >
                <span className="size-4 rounded-full border" style={{ background: `#${t.bg}` }} />
                <span className="size-2 rounded-full" style={{ background: `#${t.accent}` }} />
                <span className="font-medium">{t.name}</span>
              </button>
            ))}
            {missingImages > 0 && (
              <Button variant="outline" size="sm" className="ml-auto h-7 gap-1.5 px-2.5 text-xs" onClick={() => void generateAllImages()} disabled={bulkBusy || imgBusy}>
                {bulkBusy ? <Loader2 className="size-3.5 animate-spin" /> : <Wand2 className="size-3.5" />}
                Generate {missingImages} image{missingImages > 1 ? 's' : ''}
              </Button>
            )}
          </div>

          {/* Slide canvas — live preview */}
          <div className={cn('relative aspect-video w-full overflow-hidden rounded-xl shadow-lg', focusRing)}>
            <SlideFrame slide={current} theme={theme} sectionNo={sectionNumberFor(slides, active)} rounded="rounded-none" />
          </div>

          {/* Mobile slide nav */}
          <div className="flex items-center justify-between md:hidden">
            <span className="text-sm text-muted-foreground">Slide {active + 1} / {slides.length}</span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => moveSlide(active, -1)} disabled={active === 0}>
                <ArrowUp className="size-4" />
              </Button>
              <Button variant="outline" size="sm" onClick={() => moveSlide(active, 1)} disabled={active === slides.length - 1}>
                <ArrowDown className="size-4" />
              </Button>
              <Button variant="outline" size="sm" onClick={() => addSlide('bullets')}>
                <Plus className="size-4" /> Slide
              </Button>
              <Button variant="outline" size="sm" onClick={() => duplicateSlide(active)}>
                <Copy className="size-4" />
              </Button>
              <Button variant="outline" size="sm" className="text-destructive" onClick={() => removeSlide(active)} disabled={slides.length <= 1}>
                <Trash2 className="size-4" />
              </Button>
            </div>
          </div>

          {/* Slide setup panel */}
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0 border-b py-3">
              <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                <Type className="size-4 text-primary" />
                Slide setup
              </CardTitle>
              <span className="text-xs text-muted-foreground">
                Slide {active + 1} · {LAYOUT_META[layout].label}
              </span>
            </CardHeader>
            <CardContent className="space-y-5 pt-5">
              {/* Layout picker */}
              <div>
                <Label className="mb-2 text-xs text-muted-foreground">Layout</Label>
                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4" role="radiogroup" aria-label="Slide layout">
                  {SLIDE_LAYOUTS.map(l => {
                    const Icon = LAYOUT_ICONS[l];
                    return (
                      <button
                        key={l}
                        type="button"
                        role="radio"
                        aria-checked={layout === l}
                        onClick={() => changeLayout(l)}
                        className={cn(
                          'flex items-center gap-1.5 rounded-lg border px-2 py-2 text-left text-xs transition-all',
                          layout === l
                            ? 'border-primary bg-primary/10 font-medium text-primary'
                            : 'text-muted-foreground hover:border-foreground/25 hover:text-foreground'
                        )}
                      >
                        <Icon className={cn('size-3.5 shrink-0', layout === l && 'text-primary')} />
                        <span className="truncate">{LAYOUT_META[l].label}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground">{LAYOUT_META[layout].hint}</p>
              </div>

              {/* Title / subtitle */}
              <div className="grid gap-3">
                <div>
                  <Label htmlFor="slide-title" className="mb-1.5 text-xs text-muted-foreground">Title</Label>
                  <Input
                    id="slide-title"
                    value={current.title}
                    onChange={e => patchSlide(active, { title: e.target.value })}
                    placeholder="Slide title"
                    className="h-9 text-sm font-medium"
                  />
                </div>
                {(layout === 'title' || layout === 'section' || layout === 'closing') && (
                  <div>
                    <Label htmlFor="slide-subtitle" className="mb-1.5 text-xs text-muted-foreground">Subtitle</Label>
                    <Input
                      id="slide-subtitle"
                      value={current.subtitle ?? ''}
                      onChange={e => patchSlide(active, { subtitle: e.target.value })}
                      placeholder="Subtitle (optional)"
                      className="h-9 text-sm"
                    />
                  </div>
                )}
              </div>

              {/* Layout-specific fields */}
              <SlideFields slide={current} index={active} patch={patchSlide} onGenerateImage={generateImage} imgBusy={imgBusy} />
            </CardContent>
          </Card>

          {/* Notes */}
          <div className="rounded-lg border bg-card">
            <div className="flex items-center gap-1.5 border-b px-3 py-2 text-xs font-medium text-muted-foreground">
              <StickyNote className="size-3.5" /> Speaker notes
            </div>
            <AutoTextarea
              value={current.notes ?? ''}
              onChange={e => patchSlide(active, { notes: e.target.value })}
              placeholder="Notes for this slide (included in the PPTX export)…"
              className="min-h-[72px] resize-none border-0 bg-transparent text-sm shadow-none focus-visible:ring-0"
              aria-label="Speaker notes"
            />
          </div>

          <div className="flex justify-center pb-4">
            <Button variant="secondary" onClick={() => setPresenting(true)}>
              <MonitorPlay className="size-4" /> Present
            </Button>
          </div>
        </div>
      </div>

      {presenting && <PresentMode content={content} start={active} onClose={() => setPresenting(false)} />}
    </div>
  );
}

// ------------------------------------------------------------------
// Per-layout field editors
// ------------------------------------------------------------------

function SlideFields({ slide, index, patch, onGenerateImage, imgBusy }: {
  slide: Slide;
  index: number;
  patch: (i: number, p: Partial<Slide>) => void;
  onGenerateImage: (i: number) => void;
  imgBusy: boolean;
}) {
  const layout = slideLayout(slide);

  if (layout === 'bullets') {
    return (
      <BulletsField slide={slide} index={index} patch={patch} />
    );
  }

  if (layout === 'image-right' || layout === 'image-left') {
    return (
      <div className="space-y-4">
        <BulletsField slide={slide} index={index} patch={patch} />
        <ImageFields slide={slide} index={index} patch={patch} onGenerateImage={onGenerateImage} imgBusy={imgBusy} />
      </div>
    );
  }

  if (layout === 'two-column') {
    return (
      <div className="grid gap-3 sm:grid-cols-2">
        {([['bullets', 'Left column'], ['bullets2', 'Right column']] as const).map(([field, label]) => (
          <div key={field}>
            <Label className="mb-1.5 block text-xs text-muted-foreground">{label} — one per line</Label>
            <AutoTextarea
              value={(slide[field] ?? []).join('\n')}
              onChange={e => patch(index, { [field]: e.target.value.split('\n') } as Partial<Slide>)}
              placeholder="One bullet per line"
              className="min-h-[110px] resize-none border-0 bg-secondary/40 p-3 text-sm shadow-none focus-visible:ring-1"
              aria-label={`${label} bullets`}
            />
          </div>
        ))}
      </div>
    );
  }

  if (layout === 'stats') return <StatsFields slide={slide} index={index} patch={patch} />;
  if (layout === 'chart') return <ChartFields slide={slide} index={index} patch={patch} />;
  if (layout === 'diagram') return <DiagramFields slide={slide} index={index} patch={patch} />;
  if (layout === 'quote') return <QuoteFields slide={slide} index={index} patch={patch} />;

  return (
    <p className="rounded-lg bg-secondary/40 px-3 py-2.5 text-xs text-muted-foreground">
      This layout needs no extra fields — the title{(layout === 'title' || layout === 'closing') ? ' and subtitle ' : ' '}carries the slide.
    </p>
  );
}

function BulletsField({ slide, index, patch }: { slide: Slide; index: number; patch: (i: number, p: Partial<Slide>) => void }) {
  return (
    <div>
      <Label className="mb-1.5 block text-xs text-muted-foreground">Bullets — one per line</Label>
      <AutoTextarea
        value={(slide.bullets ?? []).join('\n')}
        onChange={e => patch(index, { bullets: e.target.value.split('\n') })}
        placeholder={'One bullet per line'}
        className="min-h-[110px] resize-none border-0 bg-secondary/40 p-3 text-sm shadow-none focus-visible:ring-1"
        aria-label="Slide bullets, one per line"
      />
    </div>
  );
}

function StatsFields({ slide, index, patch }: { slide: Slide; index: number; patch: (i: number, p: Partial<Slide>) => void }) {
  const stats = slide.stats ?? [];
  const setStats = (next: StatItem[]) => patch(index, { stats: next });
  const update = (i: number, p: Partial<StatItem>) => setStats(stats.map((s, idx) => (idx === i ? { ...s, ...p } : s)));

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label className="text-xs text-muted-foreground">Highlight numbers</Label>
        <Button variant="outline" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={() => setStats([...stats, { value: '', label: '' }])} disabled={stats.length >= 6}>
          <Plus className="size-3" /> Add stat
        </Button>
      </div>
      {stats.map((s, i) => (
        <div key={i} className="flex items-center gap-2">
          <Input
            value={s.value}
            onChange={e => update(i, { value: e.target.value })}
            placeholder="42%"
            className="h-8 w-24 font-mono text-sm"
            aria-label={`Stat ${i + 1} value`}
          />
          <Input
            value={s.label}
            onChange={e => update(i, { label: e.target.value })}
            placeholder="What it measures"
            className="h-8 flex-1 text-sm"
            aria-label={`Stat ${i + 1} label`}
          />
          <Input
            value={s.sub ?? ''}
            onChange={e => update(i, { sub: e.target.value })}
            placeholder="Context (optional)"
            className="h-8 hidden flex-1 text-sm md:flex"
            aria-label={`Stat ${i + 1} context`}
          />
          <Button variant="ghost" size="icon" className="size-7 text-destructive" onClick={() => setStats(stats.filter((_, idx) => idx !== i))} aria-label={`Remove stat ${i + 1}`}>
            <Trash2 className="size-3.5" />
          </Button>
        </div>
      ))}
    </div>
  );
}

function ChartFields({ slide, index, patch }: { slide: Slide; index: number; patch: (i: number, p: Partial<Slide>) => void }) {
  const chart = slide.chart;
  if (!chart) return null;
  const setChart = (p: Partial<ChartSpec>) => patch(index, { chart: { ...chart, ...p } });
  const setPoint = (i: number, p: Partial<ChartPoint>) =>
    setChart({ data: chart.data.map((d, idx) => (idx === i ? { ...d, ...p } : d)) });

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <Label className="mb-1.5 block text-xs text-muted-foreground">Chart type</Label>
          <Select value={chart.kind} onValueChange={v => setChart({ kind: v as ChartKind })}>
            <SelectTrigger className="h-9 text-sm" aria-label="Chart type"><SelectValue /></SelectTrigger>
            <SelectContent>
              {CHART_KINDS.map(k => <SelectItem key={k} value={k}>{CHART_LABEL[k]}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="mb-1.5 block text-xs text-muted-foreground">Unit (optional)</Label>
          <Input
            value={chart.unit ?? ''}
            onChange={e => setChart({ unit: e.target.value })}
            placeholder="$, %, kg…"
            className="h-9 text-sm"
            aria-label="Chart unit"
          />
        </div>
        <div>
          <Label className="mb-1.5 block text-xs text-muted-foreground">Caption (optional)</Label>
          <Input
            value={chart.caption ?? ''}
            onChange={e => setChart({ caption: e.target.value })}
            placeholder="e.g. Revenue by quarter"
            className="h-9 text-sm"
            aria-label="Chart caption"
          />
        </div>
      </div>

      <div className="flex items-center justify-between">
        <Label className="text-xs text-muted-foreground">Data points</Label>
        <Button variant="outline" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={() => setChart({ data: [...chart.data, { label: '', value: 0 }] })} disabled={chart.data.length >= 12}>
          <Plus className="size-3" /> Add point
        </Button>
      </div>

      {chart.data.map((d, i) => (
        <div key={i} className="flex items-center gap-2">
          <Input
            value={d.label}
            onChange={e => setPoint(i, { label: e.target.value })}
            placeholder="Label"
            className="h-8 flex-1 text-sm"
            aria-label={`Data point ${i + 1} label`}
          />
          <Input
            type="number"
            value={d.value}
            onChange={e => setPoint(i, { value: e.target.value === '' ? 0 : Number(e.target.value) })}
            className="h-8 w-28 text-sm"
            aria-label={`Data point ${i + 1} value`}
          />
          <Button variant="ghost" size="icon" className="size-7 text-destructive" onClick={() => setChart({ data: chart.data.filter((_, idx) => idx !== i) })} disabled={chart.data.length <= 2} aria-label={`Remove point ${i + 1}`}>
            <Trash2 className="size-3.5" />
          </Button>
        </div>
      ))}
    </div>
  );
}

function DiagramFields({ slide, index, patch }: { slide: Slide; index: number; patch: (i: number, p: Partial<Slide>) => void }) {
  const diagram = slide.diagram;
  if (!diagram) return null;
  const setDiagram = (p: Partial<typeof diagram>) => patch(index, { diagram: { ...diagram, ...p } });

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label className="mb-1.5 block text-xs text-muted-foreground">Diagram type</Label>
          <Select value={diagram.kind} onValueChange={v => setDiagram({ kind: v as DiagramKind })}>
            <SelectTrigger className="h-9 text-sm" aria-label="Diagram type"><SelectValue /></SelectTrigger>
            <SelectContent>
              {DIAGRAM_KINDS.map(k => <SelectItem key={k} value={k}>{DIAGRAM_LABEL[k]}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-end">
          <p className="text-xs text-muted-foreground">Best with 3–6 nodes.</p>
        </div>
      </div>
      <div>
        <Label className="mb-1.5 block text-xs text-muted-foreground">Nodes — one per line</Label>
        <AutoTextarea
          value={diagram.nodes.join('\n')}
          onChange={e => setDiagram({ nodes: e.target.value.split('\n').slice(0, 8) })}
          placeholder={'First stage\nSecond stage\nThird stage'}
          className="min-h-[96px] resize-none border-0 bg-secondary/40 p-3 text-sm shadow-none focus-visible:ring-1"
          aria-label="Diagram nodes, one per line"
        />
      </div>
    </div>
  );
}

function ImageFields({ slide, index, patch, onGenerateImage, imgBusy }: {
  slide: Slide;
  index: number;
  patch: (i: number, p: Partial<Slide>) => void;
  onGenerateImage: (i: number) => void;
  imgBusy: boolean;
}) {
  const image = slide.image ?? { prompt: '' };
  const setImage = (p: Partial<typeof image>) => patch(index, { image: { ...image, ...p } });

  return (
    <div className="space-y-3">
      <div>
        <Label htmlFor="img-prompt" className="mb-1.5 block text-xs text-muted-foreground">Image description (used as the AI prompt)</Label>
        <div className="flex gap-2">
          <Input
            id="img-prompt"
            value={image.prompt}
            onChange={e => setImage({ prompt: e.target.value })}
            placeholder="e.g. A modern team collaborating in a sunlit office"
            className="h-9 flex-1 text-sm"
          />
          <Button size="sm" className="h-9 shrink-0 gap-1.5" onClick={() => onGenerateImage(index)} disabled={imgBusy}>
            {imgBusy ? <Loader2 className="size-3.5 animate-spin" /> : <ImagePlus className="size-3.5" />}
            {image.dataUrl ? 'Regenerate' : 'Generate'}
          </Button>
        </div>
      </div>
      {image.dataUrl && (
        <div className="flex items-center gap-3 rounded-lg border bg-secondary/40 p-2.5">
          <img src={image.dataUrl} alt={image.prompt} className="h-16 w-24 rounded-md object-cover" />
          <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{image.prompt}</p>
          <Button variant="ghost" size="sm" className="h-7 text-destructive" onClick={() => patch(index, { image: { prompt: image.prompt } })}>
            <Trash2 className="size-3.5" />
          </Button>
        </div>
      )}
    </div>
  );
}

function QuoteFields({ slide, index, patch }: { slide: Slide; index: number; patch: (i: number, p: Partial<Slide>) => void }) {
  const quote = slide.quote ?? { text: '', author: '' };
  const setQuote = (p: Partial<typeof quote>) => patch(index, { quote: { ...quote, ...p } });

  return (
    <div className="space-y-3">
      <div>
        <Label htmlFor="quote-text" className="mb-1.5 block text-xs text-muted-foreground">Quote</Label>
        <AutoTextarea
          id="quote-text"
          value={quote.text}
          onChange={e => setQuote({ text: e.target.value })}
          placeholder="A memorable one-sentence insight…"
          className="min-h-[72px] resize-none border-0 bg-secondary/40 p-3 text-sm shadow-none focus-visible:ring-1"
          aria-label="Quote text"
        />
      </div>
      <div>
        <Label htmlFor="quote-author" className="mb-1.5 block text-xs text-muted-foreground">Attribution (optional)</Label>
        <Input
          id="quote-author"
          value={quote.author ?? ''}
          onChange={e => setQuote({ author: e.target.value })}
          placeholder="e.g. The product team"
          className="h-9 text-sm"
        />
      </div>
    </div>
  );
}
