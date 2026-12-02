'use client';

import { useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { toast } from 'sonner';
import { downloadExport } from '@/lib/client';
import { DocType, DocContent, PdfContent, migrateSheetContent, SheetContent } from '@/lib/types';

export function ExportMenu({ type, title, content }: { type: DocType; title: string; content: unknown }) {
  const [busy, setBusy] = useState<string | null>(null);

  const options: { format: 'pptx' | 'docx' | 'xlsx' | 'pdf'; label: string }[] = ({
    slides: [{ format: 'pptx', label: 'PowerPoint (.pptx)' }, { format: 'pdf', label: 'PDF (.pdf)' }],
    doc: [{ format: 'docx', label: 'Word (.docx)' }, { format: 'pdf', label: 'PDF (.pdf)' }],
    sheet: [{ format: 'xlsx', label: 'Excel (.xlsx)' }],
    pdf: [{ format: 'pdf', label: 'PDF (.pdf)' }],
  } as Record<DocType, { format: 'pptx' | 'docx' | 'xlsx' | 'pdf'; label: string }[]>)[type];

  const run = async (format: 'pptx' | 'docx' | 'xlsx' | 'pdf') => {
    setBusy(format);
    try {
      let payload = content;
      if (type === 'doc') {
        const c = content as DocContent;
        payload = format === 'pdf'
          ? { title, subtitle: '', blocks: c.blocks, settings: { showPageNumbers: true } } satisfies PdfContent
          : { ...c, title };
      } else if (type === 'pdf') {
        payload = { ...(content as PdfContent), title };
      } else if (type === 'sheet') {
        payload = migrateSheetContent(content) as SheetContent;
      }
      await downloadExport(format, title, payload, type);
      toast.success(`Downloaded ${title}.${format}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setBusy(null);
    }
  };

  if (options.length === 1) {
    const only = options[0];
    return (
      <Button
        size="sm"
        onClick={() => void run(only.format)}
        disabled={busy !== null}
        aria-label={`Export as ${only.label}`}
      >
        {busy === only.format ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
        Export {type === 'slides' ? 'PPTX' : type === 'sheet' ? 'XLSX' : 'PDF'}
      </Button>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" disabled={busy !== null}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
          Export
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {options.map(o => (
          <DropdownMenuItem key={o.format} onSelect={() => void run(o.format)}>
            {busy === o.format && <Loader2 className="size-3.5 animate-spin" />}
            {o.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
