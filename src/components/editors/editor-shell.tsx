'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Loader2, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { useApp } from '@/store/app-store';
import { api } from '@/lib/client';
import { StoredDoc, TYPE_META } from '@/lib/types';
import { SlidesEditor } from './slides-editor';
import { BlocksEditor } from './blocks-editor';
import { SheetEditor } from './sheet-editor';
import { ExportMenu } from './export-menu';
import { TypeIcon } from '@/components/shared/brand';

type SaveState = 'saved' | 'saving' | 'dirty' | 'idle';

export function EditorShell() {
  const current = useApp(s => s.current);
  const dirty = useApp(s => s.dirty);
  const markSaved = useApp(s => s.markSaved);
  const updateTitle = useApp(s => s.updateTitle);
  const setView = useApp(s => s.setView);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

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

      {/* Editor body */}
      <div className="min-h-0 flex-1">
        {current.type === 'slides' && <SlidesEditor key={current.id} doc={current} />}
        {current.type === 'doc' && <BlocksEditor key={current.id} doc={current} />}
        {current.type === 'pdf' && <BlocksEditor key={current.id} doc={current} />}
        {current.type === 'sheet' && <SheetEditor key={current.id} doc={current} />}
      </div>
    </div>
  );
}
