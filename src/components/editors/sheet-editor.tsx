'use client';

import { useMemo, useState } from 'react';
import { Plus, Sigma, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useApp } from '@/store/app-store';
import { SheetContent, StoredDoc } from '@/lib/types';
import { cn } from '@/lib/utils';

type Cell = string | number;

const isNumeric = (v: Cell) => typeof v === 'number' && Number.isFinite(v);

export function SheetEditor({ doc }: { doc: StoredDoc }) {
  const updateContent = useApp(s => s.updateContent);
  const content = doc.content as SheetContent;
  const [active, setActive] = useState<{ r: number; c: number } | null>(null);

  const headers = content.headers;
  const rows = content.rows;

  const update = (patch: Partial<SheetContent>) => updateContent({ ...content, ...patch });

  const setCell = (r: number, c: number, raw: string) => {
    const value: Cell = raw !== '' && /^-?\d+(\.\d+)?$/.test(raw.trim()) ? Number(raw) : raw;
    const next = rows.map((row, i) => (i === r ? row.map((cell, j) => (j === c ? value : cell)) : row));
    update({ rows: next });
  };

  const addRow = () => update({ rows: [...rows, Array.from({ length: headers.length }, () => '')] });
  const removeRow = (r: number) => update({ rows: rows.filter((_, i) => i !== r) });

  const addColumn = () => {
    const name = `Column ${headers.length + 1}`;
    update({
      headers: [...headers, name],
      rows: rows.map(row => [...row, '']),
    });
  };
  const removeColumn = (c: number) => {
    if (headers.length <= 2) return;
    update({
      headers: headers.filter((_, j) => j !== c),
      rows: rows.map(row => row.filter((_, j) => j !== c)),
    });
  };

  const sums = useMemo(() => {
    return headers.map((_, c) => {
      const values = rows.map(row => row[c]);
      if (values.length > 0 && values.every(isNumeric)) {
        return (values as number[]).reduce((a, b) => a + b, 0);
      }
      return null;
    });
  }, [headers, rows]);

  const formatNum = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 2 });

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
        <Input
          value={content.sheetName}
          onChange={e => update({ sheetName: e.target.value })}
          className="h-8 w-44 text-sm font-medium"
          aria-label="Sheet tab name"
        />
        <span className="text-xs text-muted-foreground">
          {rows.length} rows × {headers.length} columns
        </span>
        <div className="ml-auto flex items-center gap-1.5">
          <Button variant="outline" size="sm" className="gap-1.5" onClick={addRow}>
            <Plus className="size-4" /> Row
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={addColumn}>
            <Plus className="size-4" /> Column
          </Button>
        </div>
      </div>

      {/* Grid */}
      <div className="scrollbar-slim min-h-0 flex-1 overflow-auto p-4">
        <table className="mb-4 w-max min-w-full border-separate border-spacing-0 text-sm">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 w-10 border-b border-r bg-muted/60 text-center text-xs font-medium text-muted-foreground">
                #
              </th>
              {headers.map((h, c) => (
                <th key={c} className="group relative border-b border-r border-border bg-muted/60 p-0 min-w-[150px]">
                  <Input
                    value={h}
                    onChange={e => update({ headers: headers.map((x, j) => (j === c ? e.target.value : x)) })}
                    className="h-9 rounded-none border-0 bg-transparent px-3 text-sm font-semibold shadow-none focus-visible:ring-1"
                    aria-label={`Column ${c + 1} header`}
                  />
                  {headers.length > 2 && (
                    <button
                      type="button"
                      onClick={() => removeColumn(c)}
                      className="absolute right-1 top-1 hidden rounded p-0.5 text-muted-foreground hover:text-destructive group-hover:block"
                      aria-label={`Delete column ${c + 1}`}
                    >
                      <Trash2 className="size-3" />
                    </button>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => (
              <tr key={r} className="group/row">
                <td className="sticky left-0 z-10 w-10 border-b border-r bg-muted/30 text-center text-xs tabular-nums text-muted-foreground">
                  <span className="group-hover/row:hidden">{r + 1}</span>
                  <button
                    type="button"
                    onClick={() => removeRow(r)}
                    className="hidden rounded p-1 text-destructive hover:bg-destructive/10 group-hover/row:inline-flex"
                    aria-label={`Delete row ${r + 1}`}
                  >
                    <Trash2 className="size-3" />
                  </button>
                </td>
                {row.map((cell, c) => (
                  <td key={c} className={cn('border-b border-r border-border p-0', active?.r === r && active?.c === c && 'ring-1 ring-inset ring-primary z-[1]')}>
                    <input
                      value={String(cell)}
                      onChange={e => setCell(r, c, e.target.value)}
                      onFocus={() => setActive({ r, c })}
                      onBlur={() => setActive(null)}
                      className={cn(
                        'h-9 w-full min-w-[150px] bg-transparent px-3 outline-none read-only:cursor-default',
                        isNumeric(cell) ? 'text-right font-mono tabular-nums' : 'text-left',
                        r % 2 === 1 && !isNumeric(cell) && 'bg-muted/15'
                      )}
                      aria-label={`Row ${r + 1}, column ${c + 1}`}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td className="sticky left-0 z-10 border-r border-t-2 border-primary/70 bg-primary/10 px-2 py-2 text-center">
                <Sigma className="ml-auto size-3.5 text-primary" />
              </td>
              {sums.map((s, c) => (
                <td key={c} className="border-r border-t-2 border-primary/70 bg-primary/10 px-3 py-2 text-right">
                  {s !== null ? (
                    <span className="font-mono text-sm font-semibold tabular-nums text-primary">{formatNum(s)}</span>
                  ) : (
                    <span className="text-xs text-muted-foreground/60">—</span>
                  )}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
