'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle, ArrowLeft, Check, ChevronDown, ChevronUp, Loader2, RefreshCw, Sparkles, Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import { api } from '@/lib/client';
import { GenParams, LAYOUT_META, Outline, SectionsOutline, SheetOutline, SlidesOutline, StoredDoc, TYPE_META, isSlideLayout } from '@/lib/types';
import { useApp } from '@/store/app-store';
import { TypeIcon } from '@/components/shared/brand';

type Phase = 'outlining' | 'review' | 'building' | 'error';

const BUILD_STEPS = [
  'Writing your content with AI',
  'Structuring the document',
  'Applying layout & styling',
  'Saving to your library',
];

export function Studio() {
  const params = useApp(s => s.params);
  const setView = useApp(s => s.setView);
  const openDocument = useApp(s => s.openDocument);

  const [phase, setPhase] = useState<Phase>('outlining');
  const [outline, setOutline] = useState<Outline | null>(null);
  const [buildStep, setBuildStep] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const buildTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const requestOutline = useCallback(() => {
    if (!params) return Promise.reject(new Error('Missing parameters'));
    return api<{ outline: Outline }>('/api/generate/outline', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  }, [params]);

  useEffect(() => {
    let cancelled = false;
    requestOutline()
      .then(res => {
        if (!cancelled) {
          setOutline(res.outline);
          setPhase('review');
        }
      })
      .catch(err => {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Outline generation failed');
          setPhase('error');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [requestOutline]);

  const regenerate = async () => {
    setPhase('outlining');
    setOutline(null);
    try {
      const res = await requestOutline();
      setOutline(res.outline);
      setPhase('review');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Outline generation failed');
      setPhase('error');
    }
  };

  useEffect(() => () => {
    if (buildTimer.current) clearInterval(buildTimer.current);
  }, []);

  const build = async () => {
    if (!params || !outline) return;
    setPhase('building');
    setBuildStep(0);
    buildTimer.current = setInterval(() => {
      setBuildStep(s => Math.min(s + 1, BUILD_STEPS.length - 1));
    }, 4000);

    try {
      const doc = await api<StoredDoc>('/api/generate/document', {
        method: 'POST',
        body: JSON.stringify({ ...params, outline }),
      });
      if (buildTimer.current) clearInterval(buildTimer.current);
      toast.success(`${TYPE_META[doc.type].label} ready — opening the editor`);
      openDocument(doc);
    } catch (err) {
      if (buildTimer.current) clearInterval(buildTimer.current);
      setErrorMsg(err instanceof Error ? err.message : 'Document generation failed');
      setPhase('error');
    }
  };

  if (!params) return null;
  const meta = TYPE_META[params.type];

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
      {/* Step indicator */}
      <div className="mb-8 flex items-center justify-center gap-2 text-sm">
        <StepChip active label="1 · Prompt" />
        <ChevronRight />
        <StepChip active={phase !== 'outlining'} label="2 · Outline" />
        <ChevronRight />
        <StepChip active={phase === 'building' || phase === 'error'} label="3 · Document" />
      </div>

      <div className="mb-6 flex items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <TypeIcon type={params.type} className="size-5" />
        </span>
        <div className="min-w-0">
          <h1 className="truncate text-lg font-semibold">{params.prompt}</h1>
          <p className="text-sm text-muted-foreground">
            {meta.label} · {params.tone} tone · {params.language}
          </p>
        </div>
      </div>

      <AnimatePresence mode="wait">
        {phase === 'outlining' && (
          <motion.div key="outlining" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Loader2 className="size-4 animate-spin text-primary" />
                  Drafting your outline…
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <Skeleton className="h-10 w-3/4" />
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-5/6" />
                <Skeleton className="h-8 w-2/3" />
              </CardContent>
            </Card>
          </motion.div>
        )}

        {phase === 'review' && outline && (
          <motion.div key="review" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <OutlineEditor
              params={params}
              outline={outline}
              onChange={setOutline}
              onRegenerate={regenerate}
              onBuild={build}
            />
          </motion.div>
        )}

        {phase === 'building' && (
          <motion.div key="building" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <Card>
              <CardContent className="pt-6">
                <p className="text-center text-sm text-muted-foreground">
                  Building your {meta.label.toLowerCase()} — this usually takes under a minute.
                </p>
                <ul className="mx-auto mt-6 max-w-sm space-y-3">
                  {BUILD_STEPS.map((label, i) => {
                    const done = i < buildStep;
                    const active = i === buildStep;
                    return (
                      <li key={label} className="flex items-center gap-2.5 text-sm">
                        {done ? (
                          <span className="flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                            <Check className="size-3" />
                          </span>
                        ) : active ? (
                          <Loader2 className="size-5 animate-spin text-primary" />
                        ) : (
                          <span className="size-5 rounded-full border-2 border-muted" />
                        )}
                        <span className={done ? 'text-foreground' : active ? 'text-foreground' : 'text-muted-foreground'}>
                          {label}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </CardContent>
            </Card>
          </motion.div>
        )}

        {phase === 'error' && (
          <motion.div key="error" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            <Card className="border-destructive/40">
              <CardContent className="flex flex-col items-center gap-4 pt-6 text-center">
                <AlertCircle className="size-8 text-destructive" />
                <p className="max-w-md text-sm text-muted-foreground">{errorMsg}</p>
                <div className="flex gap-2">
                  <Button variant="outline" onClick={() => setView('home')}>
                    <ArrowLeft className="size-4" /> Back
                  </Button>
                  <Button onClick={() => void regenerate()}>
                    <RefreshCw className="size-4" /> Try again
                  </Button>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function ChevronRight() {
  return <span className="text-muted-foreground">→</span>;
}

function StepChip({ active, label }: { active: boolean; label: string }) {
  return (
    <span className={active ? 'font-semibold text-foreground' : 'text-muted-foreground'}>{label}</span>
  );
}

// ------------------------------------------------------------------
// Outline editing
// ------------------------------------------------------------------

function OutlineEditor({
  params, outline, onChange, onRegenerate, onBuild,
}: {
  params: GenParams;
  outline: Outline;
  onChange: (o: Outline) => void;
  onRegenerate: () => void;
  onBuild: () => void;
}) {
  const setField = (patch: Partial<Outline>) => onChange({ ...outline, ...patch } as Outline);
  const [building, setBuilding] = useState(false);

  const handleBuild = () => {
    setBuilding(true);
    setTimeout(onBuild, 60);
  };

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="flex items-center gap-2 text-base">
          <Sparkles className="size-4 text-primary" />
          Review your outline
        </CardTitle>
        <Badge variant="secondary">{TYPE_META[params.type].label} outline</Badge>
      </CardHeader>
      <CardContent className="space-y-4">
        {outline.kind === 'slides' && (
          <SlidesOutlineFields outline={outline} setField={setField} />
        )}
        {outline.kind !== 'slides' && outline.kind !== 'sheet' && (
          <SectionsOutlineFields outline={outline} setField={setField} />
        )}
        {outline.kind === 'sheet' && (
          <SheetOutlineFields outline={outline} setField={setField} />
        )}

        <div className="flex flex-col gap-2 border-t pt-4 sm:flex-row sm:justify-between">
          <Button variant="outline" onClick={onRegenerate} disabled={building}>
            <RefreshCw className="size-4" /> Regenerate outline
          </Button>
          <Button size="lg" onClick={handleBuild} disabled={building}>
            {building ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
            Create {TYPE_META[params.type].label}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function SlidesOutlineFields({
  outline, setField,
}: {
  outline: SlidesOutline;
  setField: (p: Partial<Outline>) => void;
}) {
  const slides = outline.slides;
  const update = (i: number, patch: Partial<{ title: string; summary: string }>) => {
    const next = slides.map((s, idx) => (idx === i ? { ...s, ...patch } : s));
    setField({ slides: next });
  };
  const remove = (i: number) => setField({ slides: slides.filter((_, idx) => idx !== i) });
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= slides.length) return;
    const next = [...slides];
    [next[i], next[j]] = [next[j], next[i]];
    setField({ slides: next });
  };

  return (
    <div className="space-y-4">
      <Input
        value={outline.title}
        onChange={e => setField({ title: e.target.value })}
        placeholder="Deck title"
        className="border-0 bg-transparent px-0 text-lg font-semibold shadow-none focus-visible:ring-0"
      />
      <Input
        value={outline.subtitle}
        onChange={e => setField({ subtitle: e.target.value })}
        placeholder="Deck subtitle"
        className="border-0 bg-transparent px-0 text-sm text-muted-foreground shadow-none focus-visible:ring-0"
      />
      <ol className="space-y-2">
        {slides.map((s, i) => (
          <li key={i} className="group rounded-lg border bg-secondary/40 p-3">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs text-muted-foreground">{String(i + 1).padStart(2, '0')}</span>
              <Input
                value={s.title}
                onChange={e => update(i, { title: e.target.value })}
                className="h-8 flex-1 border-0 bg-transparent px-1 text-sm font-medium shadow-none focus-visible:ring-1"
                aria-label={`Slide ${i + 1} title`}
              />
              {isSlideLayout(s.layout) && s.layout !== 'bullets' && (
                <span
                  className="shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium text-muted-foreground"
                  title={LAYOUT_META[s.layout].hint}
                >
                  {LAYOUT_META[s.layout].label}
                </span>
              )}
              <div className="flex items-center gap-0.5 opacity-60 transition-opacity group-hover:opacity-100">
                <Button variant="ghost" size="icon" className="size-7" onClick={() => move(i, -1)} aria-label="Move up" disabled={i === 0}>
                  <ChevronUp className="size-3.5" />
                </Button>
                <Button variant="ghost" size="icon" className="size-7" onClick={() => move(i, 1)} aria-label="Move down" disabled={i === slides.length - 1}>
                  <ChevronDown className="size-3.5" />
                </Button>
                <Button variant="ghost" size="icon" className="size-7 text-destructive" onClick={() => remove(i)} aria-label="Remove slide">
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            </div>
            {s.summary && <p className="ml-7 mt-1 text-xs text-muted-foreground">{s.summary}</p>}
          </li>
        ))}
      </ol>
    </div>
  );
}

function SectionsOutlineFields({
  outline, setField,
}: {
  outline: SectionsOutline;
  setField: (p: Partial<Outline>) => void;
}) {
  const sections = outline.sections;
  const update = (i: number, patch: Partial<{ heading: string; summary: string }>) => {
    const next = sections.map((s, idx) => (idx === i ? { ...s, ...patch } : s));
    setField({ sections: next });
  };
  const remove = (i: number) => setField({ sections: sections.filter((_, idx) => idx !== i) });
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= sections.length) return;
    const next = [...sections];
    [next[i], next[j]] = [next[j], next[i]];
    setField({ sections: next });
  };

  return (
    <div className="space-y-4">
      <Input
        value={outline.title}
        onChange={e => setField({ title: e.target.value })}
        placeholder="Document title"
        className="border-0 bg-transparent px-0 text-lg font-semibold shadow-none focus-visible:ring-0"
      />
      <Input
        value={outline.subtitle ?? ''}
        onChange={e => setField({ subtitle: e.target.value })}
        placeholder="Subtitle"
        className="border-0 bg-transparent px-0 text-sm text-muted-foreground shadow-none focus-visible:ring-0"
      />
      <ol className="space-y-2">
        {sections.map((s, i) => (
          <li key={i} className="group rounded-lg border bg-secondary/40 p-3">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs text-muted-foreground">{String(i + 1).padStart(2, '0')}</span>
              <Input
                value={s.heading}
                onChange={e => update(i, { heading: e.target.value })}
                className="h-8 flex-1 border-0 bg-transparent px-1 text-sm font-medium shadow-none focus-visible:ring-1"
                aria-label={`Section ${i + 1} heading`}
              />
              <div className="flex items-center gap-0.5 opacity-60 transition-opacity group-hover:opacity-100">
                <Button variant="ghost" size="icon" className="size-7" onClick={() => move(i, -1)} aria-label="Move up" disabled={i === 0}>
                  <ChevronUp className="size-3.5" />
                </Button>
                <Button variant="ghost" size="icon" className="size-7" onClick={() => move(i, 1)} aria-label="Move down" disabled={i === sections.length - 1}>
                  <ChevronDown className="size-3.5" />
                </Button>
                <Button variant="ghost" size="icon" className="size-7 text-destructive" onClick={() => remove(i)} aria-label="Remove section">
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            </div>
            {s.summary && <p className="ml-7 mt-1 text-xs text-muted-foreground">{s.summary}</p>}
          </li>
        ))}
      </ol>
    </div>
  );
}

function SheetOutlineFields({
  outline, setField,
}: {
  outline: SheetOutline;
  setField: (p: Partial<Outline>) => void;
}) {
  return (
    <div className="space-y-4">
      <Input
        value={outline.title}
        onChange={e => setField({ title: e.target.value })}
        placeholder="Spreadsheet title"
        className="border-0 bg-transparent px-0 text-lg font-semibold shadow-none focus-visible:ring-0"
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <p className="mb-1.5 text-xs font-medium text-muted-foreground">Tab name</p>
          <Input value={outline.sheetName} onChange={e => setField({ sheetName: e.target.value })} className="h-9 text-sm" />
        </div>
        <div>
          <p className="mb-1.5 text-xs font-medium text-muted-foreground">Rows (approx.)</p>
          <Input
            type="number" min={4} max={60}
            value={outline.rowCount}
            onChange={e => setField({ rowCount: Math.max(4, Math.min(60, Number(e.target.value) || 8)) })}
            className="h-9 text-sm"
          />
        </div>
      </div>
      <div>
        <p className="mb-1.5 text-xs font-medium text-muted-foreground">Columns (comma separated)</p>
        <Input
          value={outline.headers.join(', ')}
          onChange={e => setField({ headers: e.target.value.split(',').map(h => h.trim()).filter(Boolean).slice(0, 10) })}
          className="h-9 text-sm"
        />
      </div>
      {outline.description && (
        <p className="text-sm text-muted-foreground">{outline.description}</p>
      )}
    </div>
  );
}
