'use client';

import { useCallback, useEffect, useState } from 'react';
import { Eye, Loader2, MessageSquarePlus, Settings2, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { useApp } from '@/store/app-store';
import { Block, PdfAnnotation, PdfContent, PdfSettings, StoredDoc } from '@/lib/types';
import { newBlockId } from './block-row';
import { BlockRow, BLOCK_KIND_OPTIONS } from './block-row';
import { api } from '@/lib/client';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Plus } from 'lucide-react';

// PDF report editor: paper-style block editing, reader annotations, page
// setup and a true PDF preview rendered server-side via /api/render.

export function PdfEditor({ doc }: { doc: StoredDoc }) {
  const updateContent = useApp(s => s.updateContent);
  const content = doc.content as PdfContent;
  const blocks = content.blocks ?? [];
  const annotations = content.annotations ?? [];
  const settings: PdfSettings = content.settings ?? {};

  const [showSettings, setShowSettings] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [annText, setAnnText] = useState('');
  const [annAuthor, setAnnAuthor] = useState('');

  const setBlocks = (blocks: Block[]) => updateContent({ ...content, blocks });

  const patch = (i: number, p: Partial<Block>) => setBlocks(blocks.map((b, idx) => (idx === i ? { ...b, ...p } : b)));
  const remove = (i: number) => setBlocks(blocks.filter((_, idx) => idx !== i));
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= blocks.length) return;
    const next = [...blocks];
    [next[i], next[j]] = [next[j], next[i]];
    setBlocks(next);
  };
  const add = (kind: Block['kind']) => {
    const empty = kind === 'bullets'
      ? { id: newBlockId(), kind, text: '', items: [''] as string[] }
      : kind === 'table'
        ? { id: newBlockId(), kind, text: '', rows: [['Header 1', 'Header 2'], ['', ''], ['', '']] as string[][] }
        : kind === 'image'
          ? { id: newBlockId(), kind, text: '', url: '', caption: '' }
          : { id: newBlockId(), kind, text: '' };
    setBlocks([...blocks, empty as Block]);
  };
  const changeKind = (i: number, kind: Block['kind']) => {
    const b = blocks[i];
    if (kind === 'bullets') {
      patch(i, { kind, text: '', items: b.items ?? [b.text || ''] });
    } else if (kind === 'table') {
      patch(i, { kind, text: '', rows: b.rows ?? [['Header 1', 'Header 2'], ['', '']] });
    } else if (kind === 'image') {
      patch(i, { kind, text: b.text, url: b.url ?? '', caption: b.caption ?? '' });
    } else {
      patch(i, { kind, text: (b.items ?? []).join(' ') || b.text, items: undefined, rows: undefined, url: undefined, caption: undefined });
    }
  };

  const patchSettings = (p: Partial<PdfSettings>) => updateContent({ ...content, settings: { ...settings, ...p } });

  const addAnnotation = () => {
    const text = annText.trim();
    if (!text) return;
    const ann: PdfAnnotation = {
      id: newBlockId(),
      text,
      author: annAuthor.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    updateContent({ ...content, annotations: [...annotations, ann] });
    setAnnText('');
    toast.success('Annotation added — exported as a highlighted comment');
  };

  const removeAnnotation = (id: string) =>
    updateContent({ ...content, annotations: annotations.filter(a => a.id !== id) });

  // ---- live PDF preview (server-rendered) ----
  const renderPreview = useCallback(async () => {
    setPreviewBusy(true);
    try {
      const res = await fetch('/api/render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'pdf', title: doc.title, content: { ...content, title: doc.title } }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({} as { issues?: { message: string }[] }));
        const issues = (data as { issues?: { message: string }[] }).issues?.map(i => i.message).join('; ');
        toast.error(issues ? `Fix these first: ${issues}` : 'Preview failed');
        return;
      }
      const blob = await res.blob();
      setPreviewUrl(URL.createObjectURL(blob));
      toast.success('PDF rendered');
    } catch {
      toast.error('Preview failed');
    } finally {
      setPreviewBusy(false);
    }
  }, [content, doc.title]);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const generateImageFor = async (block: Block) => {
    const prompt = (block.text || block.caption || '').trim();
    if (prompt.length < 3) {
      toast.error('Describe the image in the description field first.');
      return;
    }
    try {
      const res = await api<{ dataUrl: string }>('/api/generate/image', {
        method: 'POST',
        body: JSON.stringify({ prompt }),
      });
      const i = blocks.findIndex(b => b.id === block.id);
      if (i >= 0) patch(i, { url: res.dataUrl });
      toast.success('Image generated');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Image generation failed');
    }
  };

  return (
    <div className="scrollbar-slim h-full overflow-y-auto">
      <div className="mx-auto max-w-[880px] px-4 py-6 sm:px-8">
        {/* Toolbar */}
        <div className="sticky top-0 z-20 -mx-4 mb-4 flex flex-wrap items-center gap-1.5 border-b bg-background/95 px-4 py-2 backdrop-blur sm:-mx-8 sm:px-8">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="gap-1.5">
                <Plus className="size-4" /> Add block
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {BLOCK_KIND_OPTIONS.map(o => (
                <DropdownMenuItem key={o.value} onSelect={() => add(o.value)}>
                  {o.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            variant="ghost"
            size="sm"
            className={cn('gap-1.5', showSettings && 'bg-muted')}
            onClick={() => setShowSettings(v => !v)}
            aria-pressed={showSettings}
          >
            <Settings2 className="size-4" /> Page setup
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="gap-1.5"
            onClick={() => void renderPreview()}
            disabled={previewBusy}
          >
            {previewBusy ? <Loader2 className="size-4 animate-spin" /> : <Eye className="size-4" />} Preview PDF
          </Button>
          <span className="ml-auto text-xs text-muted-foreground">
            {blocks.length} blocks · {annotations.length} annotations
          </span>
        </div>

        {/* Page settings */}
        {showSettings && (
          <Card className="mb-4">
            <CardHeader className="border-b py-3">
              <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                <Settings2 className="size-4 text-primary" /> Page setup
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 pt-4 sm:grid-cols-3">
              <div>
                <Label className="mb-1 block text-xs text-muted-foreground">Page size</Label>
                <Select value={settings.pageSize ?? 'A4'} onValueChange={v => patchSettings({ pageSize: v as 'A4' | 'LETTER' })}>
                  <SelectTrigger className="h-8 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="A4">A4</SelectItem>
                    <SelectItem value="LETTER">Letter</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="mb-1 block text-xs text-muted-foreground">Orientation</Label>
                <Select value={settings.orientation ?? 'portrait'} onValueChange={v => patchSettings({ orientation: v as 'portrait' | 'landscape' })}>
                  <SelectTrigger className="h-8 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="portrait">Portrait</SelectItem>
                    <SelectItem value="landscape">Landscape</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="mb-1 block text-xs text-muted-foreground">Margin (pt)</Label>
                <Input
                  type="number" min={20} max={120}
                  value={settings.margin ?? 56}
                  onChange={e => patchSettings({ margin: Number(e.target.value) || 56 })}
                  className="h-8 text-sm"
                  aria-label="Page margin"
                />
              </div>
              <label className="flex items-center gap-2 text-sm sm:col-span-3">
                <input
                  type="checkbox"
                  checked={settings.showPageNumbers !== false}
                  onChange={e => patchSettings({ showPageNumbers: e.target.checked })}
                  className="size-4 accent-primary"
                />
                Show page numbers
              </label>
            </CardContent>
          </Card>
        )}

        {/* Paper preview of blocks */}
        <div className="rounded-[4px] bg-white px-8 py-10 text-zinc-900 shadow-xl ring-1 ring-black/5 sm:px-14">
          <h1 className="font-serif text-2xl font-bold tracking-tight text-zinc-900">{content.title || 'Untitled report'}</h1>
          {content.subtitle && <p className="mt-1 font-serif text-sm italic text-zinc-600">{content.subtitle}</p>}
          <p className="mt-1 text-[10px] uppercase tracking-wider text-zinc-400">
            {settings.pageSize === 'LETTER' ? 'US Letter' : 'A4'} · {settings.orientation === 'landscape' ? 'landscape' : 'portrait'} · paper preview
          </p>
          <div className="mt-6 space-y-5">
            {blocks.map((b, i) => (
              <BlockRow
                key={b.id}
                block={b}
                paper
                onChange={p => patch(i, p)}
                onDelete={() => remove(i)}
                onMove={dir => move(i, dir)}
                onKind={k => changeKind(i, k)}
                canMoveUp={i > 0}
                canMoveDown={i < blocks.length - 1}
                onAddImage={generateImageFor}
              />
            ))}
          </div>

          <div className="mt-6 border-t border-dashed pt-4">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="gap-1.5 text-muted-foreground">
                  <Plus className="size-4" /> Add block
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                {BLOCK_KIND_OPTIONS.map(o => (
                  <DropdownMenuItem key={o.value} onSelect={() => add(o.value)}>
                    {o.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* Annotations */}
        <Card className="mt-6">
          <CardHeader className="border-b py-3">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <MessageSquarePlus className="size-4 text-primary" /> Annotations ({annotations.length})
              <span className="ml-1 font-normal text-muted-foreground">exported as highlighted comments</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 pt-4">
            {annotations.map(a => (
              <div key={a.id} className="group flex items-start gap-2 rounded-lg border-l-4 border-amber-400 bg-amber-50 px-3 py-2 dark:border-amber-500 dark:bg-amber-950/40">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                      {a.author || 'Comment'}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeAnnotation(a.id)}
                      className="opacity-0 transition-opacity group-hover:opacity-100"
                      aria-label="Delete annotation"
                    >
                      <Trash2 className="size-3.5 text-destructive" />
                    </button>
                  </div>
                  <AutoText value={a.text} onChange={v => {
                    updateContent({
                      ...content,
                      annotations: annotations.map(x => (x.id === a.id ? { ...x, text: v } : x)),
                    });
                  }} />
                </div>
              </div>
            ))}

            <div className="flex flex-wrap gap-2">
              <Input
                value={annText}
                onChange={e => setAnnText(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) addAnnotation(); }}
                placeholder="Write a comment / annotation…"
                className="h-9 min-w-48 flex-1 text-sm"
                aria-label="New annotation"
              />
              <Input
                value={annAuthor}
                onChange={e => setAnnAuthor(e.target.value)}
                placeholder="Author (optional)"
                className="h-9 w-40 text-sm"
                aria-label="Annotation author"
              />
              <Button size="sm" className="gap-1.5" onClick={addAnnotation} disabled={!annText.trim()}>
                <MessageSquarePlus className="size-4" /> Add
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Server-rendered PDF preview */}
        {previewUrl && (
          <Card className="mt-6">
            <CardHeader className="border-b py-3">
              <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                <Eye className="size-4 text-primary" /> PDF preview (server-rendered)
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4">
              <object data={previewUrl} type="application/pdf" className="h-[640px] w-full rounded-lg border">
                <p className="p-4 text-sm text-muted-foreground">
                  Your browser cannot display embedded PDFs.
                  <a href={previewUrl} className="ml-1 underline" target="_blank" rel="noreferrer">Open the preview in a new tab.</a>
                </p>
              </object>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

/** small inline editable annotation text */
function AutoText({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <input
      value={value}
      onChange={e => onChange(e.target.value)}
      className="w-full bg-transparent text-sm text-zinc-800 outline-none dark:text-amber-100"
      aria-label="Annotation text"
    />
  );
}
