'use client';

import { useState } from 'react';
import { ArrowDown, ArrowUp, MonitorPlay, Plus, StickyNote, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useApp } from '@/store/app-store';
import { SLIDE_THEMES, SlidesContent, Slide, StoredDoc, themeById } from '@/lib/types';
import { SlideView } from './slide-view';
import { PresentMode } from './present-mode';
import { AutoTextarea } from './auto-textarea';
import { cn } from '@/lib/utils';

export function SlidesEditor({ doc }: { doc: StoredDoc }) {
  const updateContent = useApp(s => s.updateContent);
  const content = doc.content as SlidesContent;
  const [active, setActive] = useState(0);
  const [presenting, setPresenting] = useState(false);
  const theme = themeById(content.theme);
  const slides = content.slides;
  const current = slides[Math.min(active, slides.length - 1)];

  const setSlides = (slides: Slide[]) => updateContent({ ...content, slides });
  const setTheme = (theme: string) => updateContent({ ...content, theme });
  const patchSlide = (i: number, patch: Partial<Slide>) =>
    setSlides(slides.map((s, idx) => (idx === i ? { ...s, ...patch } : s)));

  const addSlide = () => {
    const next = [...slides];
    next.splice(active + 1, 0, { kind: 'content', title: 'New slide', bullets: ['', '', ''], notes: '' });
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

  if (!current) return null;

  const dark = ['#fafafa', '#ecfdf5', '#fdf6e3', '#faf5ff'].includes(theme.bg) ? false : true;
  const focusRing = dark ? 'focus-within:ring-white/25' : 'focus-within:ring-black/15';

  return (
    <div className="flex h-full min-h-0">
      {/* Thumbnails */}
      <aside className="hidden w-56 shrink-0 flex-col border-r md:flex">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <span className="text-xs font-medium text-muted-foreground">{slides.length} slides</span>
          <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={addSlide}>
            <Plus className="size-3.5" /> Add
          </Button>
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
                <div className="absolute inset-0 scale-[1.02]">
                  <SlideView slide={s} theme={theme} />
                </div>
                <span className="absolute bottom-1 left-1 rounded bg-black/55 px-1 font-mono text-[10px] text-white">
                  {i + 1}
                </span>
              </button>
              <div className="flex items-center justify-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                <Button variant="ghost" size="icon" className="size-6" onClick={() => moveSlide(i, -1)} disabled={i === 0} aria-label="Move slide up">
                  <ArrowUp className="size-3" />
                </Button>
                <Button variant="ghost" size="icon" className="size-6" onClick={() => moveSlide(i, 1)} disabled={i === slides.length - 1} aria-label="Move slide down">
                  <ArrowDown className="size-3" />
                </Button>
                <Button variant="ghost" size="icon" className="size-6 text-destructive" onClick={() => removeSlide(i)} disabled={slides.length <= 1} aria-label="Delete slide">
                  <Trash2 className="size-3" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      </aside>

      {/* Canvas */}
      <div className="scrollbar-slim min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-3xl flex-col gap-6 p-4 sm:p-8">
          {/* Theme picker */}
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
          </div>

          {/* Slide */}
          <div className={cn('relative aspect-video w-full overflow-hidden rounded-xl shadow-lg', focusRing)}>
            <div className="absolute inset-0" style={{ background: `#${theme.bg}`, color: `#${theme.fg}` }}>
              {current.kind === 'title' || current.kind === 'closing' ? (
                <div className="flex h-full flex-col items-center justify-center gap-3 px-12 text-center">
                  <input
                    value={current.title}
                    onChange={e => patchSlide(active, { title: e.target.value })}
                    className="w-full bg-transparent text-center text-3xl font-bold tracking-tight outline-none placeholder:text-white/25 sm:text-4xl"
                    placeholder="Slide title"
                    aria-label="Slide title"
                  />
                  <span className="h-1 w-14 rounded-full" style={{ background: `#${theme.accent}` }} />
                  <input
                    value={current.subtitle ?? ''}
                    onChange={e => patchSlide(active, { subtitle: e.target.value })}
                    className="w-full bg-transparent text-center text-base outline-none sm:text-lg"
                    style={{ color: `#${theme.muted}` }}
                    placeholder="Subtitle (optional)"
                    aria-label="Slide subtitle"
                  />
                </div>
              ) : (
                <div className="flex h-full flex-col px-10 py-8 sm:px-12">
                  <input
                    value={current.title}
                    onChange={e => patchSlide(active, { title: e.target.value })}
                    className="bg-transparent text-2xl font-bold tracking-tight outline-none placeholder:opacity-30 sm:text-3xl"
                    placeholder="Slide title"
                    aria-label="Slide title"
                  />
                  <span className="mt-2 h-[3px] w-12 rounded-full" style={{ background: `#${theme.accent}` }} />
                  <AutoTextarea
                    value={(current.bullets ?? []).join('\n')}
                    onChange={e => patchSlide(active, { bullets: e.target.value.split('\n') })}
                    placeholder={'One bullet per line'}
                    className="mt-6 min-h-[120px] resize-none border-0 bg-transparent p-0 text-[15px] leading-relaxed shadow-none outline-none placeholder:opacity-30 focus-visible:ring-0 sm:text-base"
                    style={{ color: `#${theme.fg}` }}
                    aria-label="Slide bullets, one per line"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Mobile slide nav + add */}
          <div className="flex items-center justify-between md:hidden">
            <span className="text-sm text-muted-foreground">Slide {active + 1} / {slides.length}</span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => moveSlide(active, -1)} disabled={active === 0}>
                <ArrowUp className="size-4" />
              </Button>
              <Button variant="outline" size="sm" onClick={() => moveSlide(active, 1)} disabled={active === slides.length - 1}>
                <ArrowDown className="size-4" />
              </Button>
              <Button variant="outline" size="sm" onClick={addSlide}>
                <Plus className="size-4" /> Slide
              </Button>
              <Button variant="outline" size="sm" className="text-destructive" onClick={() => removeSlide(active)} disabled={slides.length <= 1}>
                <Trash2 className="size-4" />
              </Button>
            </div>
          </div>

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
