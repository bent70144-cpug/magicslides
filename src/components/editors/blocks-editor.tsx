'use client';

import { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Quote, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useApp } from '@/store/app-store';
import { Block, BlockKind, BLOCK_KINDS, DocContent, PdfContent, StoredDoc } from '@/lib/types';
import { AutoTextarea } from './auto-textarea';
import { cn } from '@/lib/utils';

const KIND_LABELS: Record<BlockKind, string> = {
  heading1: 'Heading 1',
  heading2: 'Heading 2',
  paragraph: 'Paragraph',
  bullets: 'Bullet list',
  quote: 'Quote',
  callout: 'Callout',
};

const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

function emptyBlock(kind: BlockKind): Block {
  if (kind === 'bullets') return { id: newId(), kind, text: '', items: [''] };
  return { id: newId(), kind, text: '' };
}

export function BlocksEditor({ doc }: { doc: StoredDoc }) {
  const updateContent = useApp(s => s.updateContent);
  const isPdf = doc.type === 'pdf';
  const content = doc.content as DocContent | PdfContent;
  const blocks = content.blocks;

  const setBlocks = (blocks: Block[]) => {
    const next = isPdf
      ? { ...(content as PdfContent), blocks }
      : { ...(content as DocContent), blocks };
    updateContent(next);
  };

  const patch = (i: number, p: Partial<Block>) => setBlocks(blocks.map((b, idx) => (idx === i ? { ...b, ...p } : b)));
  const remove = (i: number) => setBlocks(blocks.filter((_, idx) => idx !== i));
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= blocks.length) return;
    const next = [...blocks];
    [next[i], next[j]] = [next[j], next[i]];
    setBlocks(next);
  };
  const add = (kind: BlockKind) => {
    setBlocks([...blocks, emptyBlock(kind)]);
    setTimeout(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }), 80);
  };
  const changeKind = (i: number, kind: BlockKind) => {
    const b = blocks[i];
    const next: Block = kind === 'bullets'
      ? { ...b, kind, items: b.items ?? [b.text || ''] , text: '' }
      : { ...b, kind, items: undefined };
    patch(i, next);
  };

  // PDF renders on fixed light "paper"; doc adapts to the app theme.
  const paper = isPdf;

  return (
    <div className="scrollbar-slim h-full overflow-y-auto">
      <div className={cn('mx-auto p-4 sm:p-8', paper ? 'max-w-[880px]' : 'max-w-3xl')}>
        {paper && <PdfPaperHeader doc={doc} />}

        <div className={cn(
          paper
            ? 'rounded-[4px] bg-white px-8 py-10 text-zinc-900 shadow-xl ring-1 ring-black/5 sm:px-14'
            : 'rounded-xl border bg-card px-6 py-8 shadow-sm sm:px-10'
        )}>
          <div className="space-y-5">
            {blocks.map((b, i) => (
              <BlockRow
                key={b.id}
                block={b}
                paper={paper}
                onChange={p => patch(i, p)}
                onDelete={() => remove(i)}
                onMove={dir => move(i, dir)}
                onKind={k => changeKind(i, k)}
                canMoveUp={i > 0}
                canMoveDown={i < blocks.length - 1}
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
                {BLOCK_KINDS.map(k => (
                  <DropdownMenuItem key={k} onSelect={() => add(k)}>
                    {KIND_LABELS[k]}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {!paper && (
          <p className="mt-4 pb-6 text-center text-xs text-muted-foreground">
            {blocks.length} blocks · edits autosave to your library
          </p>
        )}
      </div>
    </div>
  );
}

function PdfPaperHeader({ doc }: { doc: StoredDoc }) {
  const updateContent = useApp(s => s.updateContent);
  const content = doc.content as PdfContent;
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="text-sm text-muted-foreground">
        Report · paper preview · exports as PDF
      </div>
      <Input
        value={content.subtitle}
        onChange={e => updateContent({ ...content, subtitle: e.target.value })}
        placeholder="Report subtitle"
        className="h-8 w-64 text-sm"
        aria-label="Report subtitle"
      />
    </div>
  );
}

function BlockRow({
  block, paper, onChange, onDelete, onMove, onKind, canMoveUp, canMoveDown,
}: {
  block: Block;
  paper: boolean;
  onChange: (p: Partial<Block>) => void;
  onDelete: () => void;
  onMove: (dir: -1 | 1) => void;
  onKind: (k: BlockKind) => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
}) {
  const [hover, setHover] = useState(false);
  const serif = paper ? 'font-serif' : '';

  const controls = (
    <div className={cn('absolute -top-2 right-2 z-10 flex items-center gap-0.5 rounded-md border bg-background/95 p-0.5 shadow-sm backdrop-blur transition-opacity', hover ? 'opacity-100' : 'opacity-0')}>
      <select
        value={block.kind}
        onChange={e => onKind(e.target.value as BlockKind)}
        aria-label="Block type"
        className="h-6 rounded border-0 bg-transparent px-1 text-[11px] font-medium text-muted-foreground outline-none"
      >
        {BLOCK_KINDS.map(k => <option key={k} value={k}>{KIND_LABELS[k]}</option>)}
      </select>
      <Button variant="ghost" size="icon" className="size-6" onClick={() => onMove(-1)} disabled={!canMoveUp} aria-label="Move block up">
        <ArrowUp className="size-3" />
      </Button>
      <Button variant="ghost" size="icon" className="size-6" onClick={() => onMove(1)} disabled={!canMoveDown} aria-label="Move block down">
        <ArrowDown className="size-3" />
      </Button>
      <Button variant="ghost" size="icon" className="size-6 text-destructive" onClick={onDelete} aria-label="Delete block">
        <Trash2 className="size-3" />
      </Button>
    </div>
  );

  let body: React.ReactNode;

  switch (block.kind) {
    case 'heading1':
      body = (
        <input
          value={block.text}
          onChange={e => onChange({ text: e.target.value })}
          placeholder="Heading"
          className={cn('w-full bg-transparent text-2xl font-bold tracking-tight outline-none placeholder:opacity-25', paper ? 'text-zinc-900' : '')}
          aria-label="Heading text"
        />
      );
      break;
    case 'heading2':
      body = (
        <input
          value={block.text}
          onChange={e => onChange({ text: e.target.value })}
          placeholder="Subheading"
          className={cn('w-full bg-transparent text-lg font-semibold tracking-tight outline-none placeholder:opacity-25', paper ? 'text-zinc-800' : '')}
          aria-label="Subheading text"
        />
      );
      break;
    case 'quote':
      body = (
        <div className="border-l-2 border-primary/60 pl-4">
          <AutoTextarea
            value={block.text}
            onChange={e => onChange({ text: e.target.value })}
            placeholder="Notable quote or key statement…"
            className={cn('resize-none border-0 bg-transparent p-0 text-[15px] italic leading-relaxed shadow-none focus-visible:ring-0', paper ? 'text-zinc-600' : 'text-muted-foreground')}
            aria-label="Quote text"
          />
        </div>
      );
      break;
    case 'callout':
      body = (
        <div className="rounded-lg border-l-4 border-primary bg-primary/10 px-4 py-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-primary">
            <Quote className="size-3" /> Key insight
          </div>
          <AutoTextarea
            value={block.text}
            onChange={e => onChange({ text: e.target.value })}
            placeholder="Highlighted insight…"
            className={cn('mt-1 resize-none border-0 bg-transparent p-0 text-sm font-medium leading-relaxed shadow-none focus-visible:ring-0', paper ? 'text-emerald-900' : '')}
            aria-label="Callout text"
          />
        </div>
      );
      break;
    case 'bullets':
      body = (
        <ul className="space-y-1.5">
          {(block.items ?? []).map((item, j) => (
            <li key={j} className="group/item flex items-start gap-2">
              <span className={cn('mt-[9px] size-1.5 shrink-0 rounded-full', paper ? 'bg-zinc-500' : 'bg-primary')} />
              <input
                value={item}
                onChange={e => onChange({ items: (block.items ?? []).map((it, k) => (k === j ? e.target.value : it)) })}
                placeholder="Bullet point…"
                className={cn('w-full bg-transparent text-[15px] leading-relaxed outline-none placeholder:opacity-25', serif, paper ? 'text-zinc-800' : '')}
                aria-label={`Bullet ${j + 1}`}
              />
              <button
                type="button"
                onClick={() => onChange({ items: (block.items ?? []).filter((_, k) => k !== j) })}
                className="mt-1 opacity-0 transition-opacity group-hover/item:opacity-100"
                aria-label={`Remove bullet ${j + 1}`}
              >
                <Trash2 className="size-3.5 text-destructive" />
              </button>
            </li>
          ))}
          <li>
            <button
              type="button"
              onClick={() => onChange({ items: [...(block.items ?? []), ''] })}
              className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              <Plus className="size-3" /> Add bullet
            </button>
          </li>
        </ul>
      );
      break;
    case 'paragraph':
    default:
      body = (
        <AutoTextarea
          value={block.text}
          onChange={e => onChange({ text: e.target.value })}
          placeholder="Write a paragraph…"
          className={cn('resize-none border-0 bg-transparent p-0 text-[15px] leading-relaxed shadow-none focus-visible:ring-0 placeholder:opacity-25', serif, paper ? 'text-zinc-800' : '')}
          aria-label="Paragraph text"
        />
      );
  }

  return (
    <div
      className={cn('relative rounded-md px-1 py-0.5 transition-colors', hover && 'bg-muted/40')}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      {controls}
      {body}
    </div>
  );
}
