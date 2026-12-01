'use client';

import { useMemo, useState } from 'react';
import { Eye, FileDown, Plus, Replace, Search, Settings2, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { useApp } from '@/store/app-store';
import { Block, BlockKind, DocContent, DocSettings, StoredDoc } from '@/lib/types';
import { inlinePlainText, replaceInline } from '@/lib/richtext';
import { BlockRow, BLOCK_KIND_OPTIONS, emptyBlock } from './block-row';
import { api } from '@/lib/client';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

// Word document editor: blocks with headings, lists, tables, images and
// inline links, find & replace, page settings (margins, header/footer).

export function WordEditor({ doc }: { doc: StoredDoc }) {
  const updateContent = useApp(s => s.updateContent);
  const content = doc.content as DocContent;
  const blocks = content.blocks ?? [];

  const [showFind, setShowFind] = useState(false);
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [showSettings, setShowSettings] = useState(false);

  const settings: DocSettings = content.settings ?? {};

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
  const add = (kind: BlockKind) => setBlocks([...blocks, emptyBlock(kind)]);

  const changeKind = (i: number, kind: BlockKind) => {
    const b = blocks[i];
    let next: Block;
    if (kind === 'bullets') {
      next = { id: b.id, kind, text: '', items: b.items ?? (b.text ? [inlinePlainText(b.text)] : ['']) };
    } else if (kind === 'table') {
      next = { id: b.id, kind, text: '', rows: b.items ? [b.items.map(() => ''), ['', ''], ['', '']] : [['Header 1', 'Header 2'], ['', ''], ['', '']] };
    } else if (kind === 'image') {
      next = { id: b.id, kind, text: inlinePlainText(b.text), url: b.url ?? '', caption: b.caption ?? '' };
    } else {
      next = { id: b.id, kind, text: b.text ? inlinePlainText(b.text) : (b.items ?? []).join(' '), items: undefined, rows: undefined, url: undefined, caption: undefined };
    }
    patch(i, next);
  };

  // find & replace across all text-bearing blocks
  const matchCount = useMemo(() => {
    if (!findText) return 0;
    return blocks.reduce((sum, b) => {
      let n = inlinePlainText(b.text ?? '').split(findText).length - 1;
      for (const item of b.items ?? []) n += item.split(findText).length - 1;
      for (const row of b.rows ?? []) for (const cell of row) n += String(cell).split(findText).length - 1;
      return sum + n;
    }, 0);
  }, [blocks, findText]);

  const applyReplace = () => {
    if (!findText) return;
    const next = blocks.map(b => {
      const text = b.text !== undefined ? replaceInline(b.text, findText, replaceText) : b.text;
      const items = b.items?.map(it => replaceInline(it, findText, replaceText));
      const rows = b.rows?.map(r => r.map(c => replaceInline(String(c), findText, replaceText)));
      return { ...b, ...(text !== undefined && { text }), ...(items && { items }), ...(rows && { rows }) };
    });
    setBlocks(next as Block[]);
    toast.success('Replaced all occurrences');
  };

  const patchSettings = (p: Partial<DocSettings>) =>
    updateContent({ ...content, settings: { ...settings, ...p } });

  // AI image generation for image blocks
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
      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-8">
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
            className={cn('gap-1.5', showFind && 'bg-muted')}
            onClick={() => setShowFind(v => !v)}
            aria-pressed={showFind}
          >
            <Search className="size-4" /> Find & replace
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className={cn('gap-1.5', showSettings && 'bg-muted')}
            onClick={() => setShowSettings(v => !v)}
            aria-pressed={showSettings}
          >
            <Settings2 className="size-4" /> Page setup
          </Button>
          <span className="ml-auto text-xs text-muted-foreground">{blocks.length} blocks</span>
        </div>

        {/* Find & replace bar */}
        {showFind && (
          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border bg-card p-2">
            <Search className="size-4 text-muted-foreground" />
            <Input
              value={findText}
              onChange={e => setFindText(e.target.value)}
              placeholder="Find"
              className="h-8 w-44 text-sm"
              aria-label="Find text"
            />
            <Replace className="size-4 text-muted-foreground" />
            <Input
              value={replaceText}
              onChange={e => setReplaceText(e.target.value)}
              placeholder="Replace with"
              className="h-8 w-44 text-sm"
              aria-label="Replace text"
            />
            <Button size="sm" onClick={applyReplace} disabled={!findText}>
              Replace all
            </Button>
            <span className="text-xs text-muted-foreground">
              {findText ? `${matchCount} match${matchCount === 1 ? '' : 'es'}` : ''}
            </span>
          </div>
        )}

        {/* Page settings */}
        {showSettings && (
          <Card className="mb-4">
            <CardHeader className="border-b py-3">
              <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                <Settings2 className="size-4 text-primary" /> Page setup
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 pt-4 sm:grid-cols-2">
              <div className="grid grid-cols-2 gap-3">
                {(['top', 'bottom', 'left', 'right'] as const).map(side => (
                  <div key={side}>
                    <Label className="mb-1 block text-xs capitalize text-muted-foreground">{side} margin (in)</Label>
                    <Input
                      type="number" min={0.3} max={3} step={0.1}
                      value={settings.margins?.[side] ?? 1}
                      onChange={e => patchSettings({ margins: { ...(settings.margins ?? { top: 1, right: 1, bottom: 1, left: 1 }), [side]: Number(e.target.value) || 1 } as DocSettings['margins'] })}
                      className="h-8 text-sm"
                      aria-label={`${side} margin`}
                    />
                  </div>
                ))}
              </div>
              <div className="space-y-3">
                <div>
                  <Label className="mb-1 block text-xs text-muted-foreground">Font family</Label>
                  <Select value={settings.fontFamily ?? 'sans'} onValueChange={v => patchSettings({ fontFamily: v as 'sans' | 'serif' })}>
                    <SelectTrigger className="h-8 text-sm"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="sans">Sans-serif (Calibri)</SelectItem>
                      <SelectItem value="serif">Serif (Georgia)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="mb-1 block text-xs text-muted-foreground">Header text</Label>
                  <Input
                    value={settings.headerText ?? ''}
                    onChange={e => patchSettings({ headerText: e.target.value })}
                    placeholder="e.g. Internal memo"
                    className="h-8 text-sm"
                    aria-label="Header text"
                  />
                </div>
                <div>
                  <Label className="mb-1 block text-xs text-muted-foreground">Footer text</Label>
                  <Input
                    value={settings.footerText ?? ''}
                    onChange={e => patchSettings({ footerText: e.target.value })}
                    placeholder="e.g. © 2026 ACME"
                    className="h-8 text-sm"
                    aria-label="Footer text"
                  />
                </div>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={settings.showPageNumbers ?? false}
                    onChange={e => patchSettings({ showPageNumbers: e.target.checked })}
                    className="size-4 accent-primary"
                  />
                  Show page numbers
                </label>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Paper */}
        <div className="rounded-xl border bg-card px-6 py-8 shadow-sm sm:px-10">
          <h1 className="text-2xl font-bold tracking-tight">{content.title}</h1>
          <p className="mt-1 text-xs italic text-muted-foreground">
            {settings.fontFamily === 'serif' ? 'Georgia serif' : 'Calibri sans-serif'} · margins {settings.margins?.top ?? 1}in / {(settings.margins?.left ?? 1)}in
          </p>
          <div className="mt-6 space-y-5">
            {blocks.map((b, i) => (
              <BlockRow
                key={b.id}
                block={b}
                paper={false}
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

        <p className="mt-4 pb-6 text-center text-xs text-muted-foreground">
          <Sparkles className="mr-1 inline size-3" />
          Word export carries tables, images, links, header/footer and page setup · edits autosave
        </p>
      </div>
    </div>
  );
}

// keep icon imports referenced
void Eye; void FileDown;
