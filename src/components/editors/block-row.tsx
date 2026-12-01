'use client';

import { useState } from 'react';
import { ArrowDown, ArrowUp, Link2, Plus, Quote, Table2, Trash2, ImageIcon as ImageIcon2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useApp } from '@/store/app-store';
import { Block, BlockKind, BLOCK_KINDS } from '@/lib/types';
import { AutoTextarea } from './auto-textarea';
import { cn } from '@/lib/utils';

const KIND_LABELS: Record<BlockKind, string> = {
  heading1: 'Heading 1',
  heading2: 'Heading 2',
  paragraph: 'Paragraph',
  bullets: 'Bullet list',
  quote: 'Quote',
  callout: 'Callout',
  table: 'Table',
  image: 'Image',
};

export const BLOCK_KIND_OPTIONS = BLOCK_KINDS.map(k => ({ value: k, label: KIND_LABELS[k] }));

export function newBlockId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

export function emptyBlock(kind: BlockKind): Block {
  if (kind === 'bullets') return { id: newBlockId(), kind, text: '', items: [''] };
  if (kind === 'table') {
    return { id: newBlockId(), kind, text: '', rows: [['Header 1', 'Header 2'], ['', ''], ['', '']] };
  }
  if (kind === 'image') return { id: newBlockId(), kind, text: '', url: '', caption: '' };
  return { id: newBlockId(), kind, text: '' };
}

// ------------------------------------------------------------------
// Per-block editor row
// ------------------------------------------------------------------

export function BlockRow({
  block, paper, onChange, onDelete, onMove, onKind, canMoveUp, canMoveDown, onAddImage,
}: {
  block: Block;
  paper: boolean;
  onChange: (p: Partial<Block>) => void;
  onDelete: () => void;
  onMove: (dir: -1 | 1) => void;
  onKind: (k: BlockKind) => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onAddImage: (block: Block) => void;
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
        {BLOCK_KIND_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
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
    case 'table':
      body = <TableEditor block={block} onChange={onChange} paper={paper} />;
      break;
    case 'image':
      body = <ImageBlockEditor block={block} onChange={onChange} paper={paper} onGenerate={() => onAddImage(block)} />;
      break;
    case 'paragraph':
    default:
      body = (
        <div className="relative">
          <AutoTextarea
            value={block.text}
            onChange={e => onChange({ text: e.target.value })}
            placeholder="Write a paragraph… (inline **bold**, *italic*, [label](https://example.com) links)"
            className={cn('resize-none border-0 bg-transparent p-0 text-[15px] leading-relaxed shadow-none focus-visible:ring-0 placeholder:opacity-25', serif, paper ? 'text-zinc-800' : '')}
            aria-label="Paragraph text"
          />
        </div>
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

// ------------------------------------------------------------------
// Table block editor
// ------------------------------------------------------------------

function TableEditor({ block, onChange, paper }: { block: Block; onChange: (p: Partial<Block>) => void; paper: boolean }) {
  const rows = block.rows ?? [['Header 1', 'Header 2'], ['', '']];
  const cols = rows[0]?.length ?? 2;

  const setCell = (r: number, c: number, value: string) => {
    const next = rows.map((row, ri) => (ri === r ? row.map((cell, ci) => (ci === c ? value : cell)) : row));
    onChange({ rows: next });
  };

  const addRow = () => onChange({ rows: [...rows.map(r => [...r]), Array.from({ length: cols }, () => '')] });
  const addCol = () => onChange({ rows: rows.map(r => [...r, '']) });
  const delRow = (r: number) => {
    if (rows.length <= 2) return;
    onChange({ rows: rows.filter((_, ri) => ri !== r) });
  };
  const delCol = (c: number) => {
    if (cols <= 1) return;
    onChange({ rows: rows.map(r => r.filter((_, ci) => ci !== c)) });
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Table2 className="size-3.5" /> Data table
      </div>
      <div className="overflow-x-auto">
        <table className="border-separate border-spacing-0 text-sm">
          <tbody>
            {rows.map((row, r) => (
              <tr key={r} className="group/row">
                {row.map((cell, c) => (
                  <td key={c} className={cn('border border-border p-0 min-w-[120px]', r === 0 && 'bg-muted/60')}>
                    <input
                      value={cell}
                      onChange={e => setCell(r, c, e.target.value)}
                      className={cn('h-8 w-full min-w-[120px] bg-transparent px-2 text-sm outline-none', r === 0 && 'font-semibold')}
                      aria-label={`Cell row ${r + 1} column ${c + 1}`}
                    />
                  </td>
                ))}
                <td className="w-8 align-middle">
                  <button
                    type="button"
                    onClick={() => delRow(r)}
                    className="rounded p-1 text-destructive opacity-0 transition-opacity group-hover/row:opacity-100"
                    aria-label={`Delete row ${r + 1}`}
                  >
                    <Trash2 className="size-3" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={addRow}>
          <Plus className="size-3" /> Row
        </Button>
        <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={addCol}>
          <Plus className="size-3" /> Column
        </Button>
        <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={() => delCol(cols - 1)} disabled={cols <= 1}>
          <Trash2 className="size-3" /> Last column
        </Button>
      </div>
      {paper && <span className="sr-only">Paper mode table</span>}
    </div>
  );
}

// ------------------------------------------------------------------
// Image block editor
// ------------------------------------------------------------------

function ImageBlockEditor({ block, onChange, paper, onGenerate }: {
  block: Block;
  onChange: (p: Partial<Block>) => void;
  paper: boolean;
  onGenerate: () => void;
}) {
  const [busy, setBusy] = useState(false);
  void busy;

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <ImageIcon2 className="size-3.5" /> Image
      </div>

      {block.url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={block.url}
          alt={block.caption || 'document image'}
          className="max-h-72 w-auto rounded-lg border object-contain"
        />
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed bg-muted/30 px-4 py-8 text-center">
          <ImageIcon2 className="size-8 text-muted-foreground/60" />
          <p className="max-w-sm text-xs text-muted-foreground">
            {block.text || 'Describe the image and generate it, or paste a data-url / http image link.'}
          </p>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={onGenerate}
            disabled={(block.text ?? '').trim().length < 3}
          >
            <ImageIcon2 className="size-4" /> Generate image from description
          </Button>
        </div>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <Label className="mb-1 block text-xs text-muted-foreground">Image link / data-url</Label>
          <Input
            value={block.url ?? ''}
            onChange={e => onChange({ url: e.target.value })}
            placeholder="https://… or data:image/…"
            className="h-8 text-sm"
            aria-label="Image source"
          />
        </div>
        <div>
          <Label className="mb-1 block text-xs text-muted-foreground">Caption</Label>
          <Input
            value={block.caption ?? ''}
            onChange={e => onChange({ caption: e.target.value })}
            placeholder="Optional caption"
            className="h-8 text-sm"
            aria-label="Image caption"
          />
        </div>
      </div>
      {paper && <Link2 className="hidden size-3" />}
    </div>
  );
}
