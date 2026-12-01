'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, CornerUpRight, Loader2, Save, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { useApp } from '@/store/app-store';
import { api } from '@/lib/client';
import { StoredDoc, TYPE_META } from '@/lib/types';
import { SlidesEditor } from './slides-editor';
import { WordEditor } from './word-editor';
import { PdfEditor } from './pdf-editor';
import { SheetEditor } from './sheet-editor';
import { ExportMenu } from './export-menu';
import { TypeIcon } from '@/components/shared/brand';
import { cn } from '@/lib/utils';

type SaveState = 'saved' | 'saving' | 'dirty' | 'idle';

interface AiEditResponse {
  action: 'edit' | 'convert';
  content?: unknown;
  reason?: string;
  doc?: StoredDoc;
  issues?: string[];
}

const QUICK_INSTRUCTIONS = [
  'Make it more professional',
  'Improve the formatting without changing the content',
  'Add more detail',
  'Tighten it up',
];

export function EditorShell() {
  const current = useApp(s => s.current);
  const dirty = useApp(s => s.dirty);
  const markSaved = useApp(s => s.markSaved);
  const updateTitle = useApp(s => s.updateTitle);
  const updateContent = useApp(s => s.updateContent);
  const openDocument = useApp(s => s.openDocument);
  const setView = useApp(s => s.setView);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // AI edit state
  const [instruction, setInstruction] = useState('');
  const [aiBusy, setAiBusy] = useState(false);

  // Debounced autosave — the store's `dirty` flag drives the "unsaved" display,
  // local state only tracks the async saving/saved transitions.
  useEffect(() => {
    if (!current || !dirty) return;
    if (timer.current) clearTimeout(timer.current);
    const id = current.id;
    const payload = { title: current.title, content: current.content };
    const t = setTimeout(async () => {
      setSaveState('saving');
      try {
        await api(`/api/documents/${id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        markSaved();
        setSaveState('saved');
      } catch {
        setSaveState('dirty');
        toast.error('Could not save changes — check your connection and retry.');
      }
    }, 1200);
    timer.current = t;
    return () => {
      clearTimeout(t);
    };
  }, [current, dirty, markSaved]);

  const manualSave = async () => {
    if (!current) return;
    setSaveState('saving');
    try {
      await api(`/api/documents/${current.id}`, {
        method: 'PUT',
        body: JSON.stringify({ title: current.title, content: current.content }),
      });
      markSaved();
      setSaveState('saved');
      toast.success('Saved to your library');
    } catch {
      setSaveState('dirty');
      toast.error('Save failed');
    }
  };

  // ------------------------------------------------------------------
  // AI contextual editing
  // ------------------------------------------------------------------
  const runInstruction = async (raw?: string) => {
    if (!current) return;
    const text = (raw ?? instruction).trim();
    if (text.length < 3) {
      toast.error('Describe what to change — e.g. "make the intro shorter".');
      return;
    }
    setAiBusy(true);
    try {
      const res = await api<AiEditResponse>('/api/harness/edit', {
        method: 'POST',
        body: JSON.stringify({
          type: current.type,
          title: current.title,
          content: current.content,
          instruction: text,
          language: current.language,
        }),
      });

      if (res.action === 'edit') {
        updateContent(res.content);
        toast.success(res.reason || 'Applied your edits', {
          description: res.issues?.length ? res.issues.slice(0, 2).join(' · ') : undefined,
        });
        setInstruction('');
      } else if (res.action === 'convert' && res.doc) {
        openDocument(res.doc);
        toast.success(res.reason || 'Converted document created', {
          description: 'The converted document opened in a new tab of your library.',
        });
        setInstruction('');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'The AI edit failed');
    } finally {
      setAiBusy(false);
    }
  };

  if (!current) {
    return (
      <div className="flex flex-1 items-center justify-center p-10 text-center text-muted-foreground">
        No document selected.
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100vh-3.5rem)] flex-col">
      {/* Editor top bar */}
      <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
        <Button variant="ghost" size="icon" className="size-8" onClick={() => setView('library')} aria-label="Back to library">
          <ArrowLeft className="size-4" />
        </Button>
        <span className="flex size-7 items-center justify-center rounded-md bg-primary/10 text-primary">
          <TypeIcon type={current.type} className="size-4" />
        </span>
        <input
          value={current.title}
          onChange={e => updateTitle(e.target.value)}
          className="min-w-0 flex-1 basis-52 bg-transparent text-[15px] font-semibold outline-none"
          placeholder="Untitled document"
          aria-label="Document title"
        />
        <Badge variant="outline" className="hidden sm:inline-flex">{TYPE_META[current.type].label}</Badge>
        <span className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex" aria-live="polite">
          {saveState === 'saving' && <><Loader2 className="size-3 animate-spin" /> Saving…</>}
          {saveState === 'saved' && !dirty && <><Check className="size-3 text-primary" /> Saved</>}
          {dirty && saveState !== 'saving' && <><span className="size-1.5 rounded-full bg-amber-500" /> Unsaved changes</>}
        </span>
        <ExportMenu type={current.type} title={current.title} content={current.content} />
        <Button variant="outline" size="sm" onClick={manualSave}>
          <Save className="size-4" /> Save
        </Button>
      </div>

      {/* AI edit bar */}
      <div className="flex flex-wrap items-center gap-2 border-b bg-muted/30 px-3 py-2">
        <Sparkles className="size-4 shrink-0 text-primary" />
        <input
          value={instruction}
          onChange={e => setInstruction(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !aiBusy) void runInstruction(); }}
          placeholder='Ask the AI to edit this document — e.g. "make it professional", "add 3 slides", "fix formulas", "convert to a presentation"'
          className="min-w-0 flex-1 basis-64 bg-transparent text-sm outline-none placeholder:text-muted-foreground/70"
          aria-label="AI edit instruction"
          disabled={aiBusy}
        />
        <Button size="sm" className={cn('gap-1.5', aiBusy && 'opacity-80')} onClick={() => void runInstruction()} disabled={aiBusy}>
          {aiBusy ? <Loader2 className="size-4 animate-spin" /> : <CornerUpRight className="size-4" />}
          Apply
        </Button>
        <div className="hidden items-center gap-1.5 lg:flex">
          {QUICK_INSTRUCTIONS.map(q => (
            <button
              key={q}
              type="button"
              onClick={() => void runInstruction(q)}
              disabled={aiBusy}
              className="rounded-full border bg-background px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>
      </div>

      {/* Editor body */}
      <div className="min-h-0 flex-1">
        {current.type === 'slides' && <SlidesEditor key={current.id} doc={current} />}
        {current.type === 'doc' && <WordEditor key={current.id} doc={current} />}
        {current.type === 'pdf' && <PdfEditor key={current.id} doc={current} />}
        {current.type === 'sheet' && <SheetEditor key={current.id} doc={current} />}
      </div>
    </div>
  );
}
