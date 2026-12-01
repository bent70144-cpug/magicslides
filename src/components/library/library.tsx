'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { FileUp, Loader2, Plus, Sparkles, Trash2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { formatDistanceToNow } from 'date-fns';
import { toast } from 'sonner';
import { api } from '@/lib/client';
import { DocType, StoredDoc, TYPE_META } from '@/lib/types';
import { useApp } from '@/store/app-store';
import { TypeIcon } from '@/components/shared/brand';

interface DocListItem {
  id: string;
  type: DocType;
  title: string;
  prompt: string;
  updatedAt: string;
}

const FILTERS: { value: string; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'slides', label: 'Slides' },
  { value: 'doc', label: 'Docs' },
  { value: 'sheet', label: 'Sheets' },
  { value: 'pdf', label: 'PDFs' },
];

export function Library() {
  const [docs, setDocs] = useState<DocListItem[] | null>(null);
  const [filter, setFilter] = useState('all');
  const [importing, setImporting] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const openDocument = useApp(s => s.openDocument);
  const reset = useApp(s => s.reset);

  const load = useCallback(async () => {
    try {
      const res = await api<{ documents: DocListItem[] }>('/api/documents');
      setDocs(res.documents);
    } catch {
      setDocs([]);
      toast.error('Could not load your documents');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const del = async (id: string) => {
    const previous = docs ?? [];
    setDocs(previous.filter(d => d.id !== id));
    try {
      await api(`/api/documents/${id}`, { method: 'DELETE' });
      toast.success('Document deleted');
    } catch {
      setDocs(previous);
      toast.error('Delete failed');
    }
  };

  // ---- file import ----
  const importFile = async (file: File) => {
    setImporting(true);
    try {
      const body = new FormData();
      body.append('file', file);
      const res = await fetch('/api/import', { method: 'POST', body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || `Import failed (${res.status})`);
      }
      await load();
      openDocument(data);
      toast.success(`Imported "${file.name}"`, {
        description: data?.importIssues?.[0],
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setImporting(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const filtered = (docs ?? []).filter(d => filter === 'all' || d.type === filter);

  return (
    <div className="flex-1">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold tracking-tight">My documents</h1>
          <div className="ml-auto flex items-center gap-2">
            <input
              ref={fileInput}
              type="file"
              accept=".pptx,.docx,.xlsx,.xlsm,.pdf"
              className="hidden"
              onChange={e => {
                const file = e.target.files?.[0];
                if (file) void importFile(file);
              }}
              aria-label="Import a document file"
            />
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => fileInput.current?.click()}
              disabled={importing}
            >
              {importing ? <Loader2 className="size-4 animate-spin" /> : <FileUp className="size-4" />}
              Import file
            </Button>
            <Button size="sm" className="gap-1.5" onClick={() => reset()}>
              <Plus className="size-4" /> New document
            </Button>
          </div>
        </div>

        <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
          <Upload className="size-3.5" />
          Import .pptx, .docx, .xlsx or .pdf — the matching skill parses it and you can edit, restyle or convert it here.
        </p>

        <Tabs value={filter} onValueChange={setFilter} className="mt-6">
          <TabsList>
            {FILTERS.map(f => (
              <TabsTrigger key={f.value} value={f.value}>{f.label}</TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        {docs === null ? (
          <div className="mt-10 flex justify-center" aria-label="Loading documents">
            <Loader2 className="size-6 animate-spin text-muted-foreground" />
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState />
        ) : (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map(doc => (
              <Card key={doc.id} className="group transition-all hover:border-primary/40 hover:shadow-lg hover:shadow-primary/5">
                <CardContent
                  className="cursor-pointer pt-5"
                  onClick={() => void open(doc)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={e => {
                    if (e.key === 'Enter') void open(doc);
                  }}
                  aria-label={`Open ${doc.title}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <TypeIcon type={doc.type} className="size-4" />
                    </span>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-8 text-muted-foreground hover:text-destructive"
                          onClick={e => e.stopPropagation()}
                          aria-label={`Delete ${doc.title}`}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent onClick={e => e.stopPropagation()}>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Delete “{doc.title}”?</AlertDialogTitle>
                          <AlertDialogDescription>
                            This removes the document from your library. It cannot be undone.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction onClick={() => void del(doc.id)}>Delete</AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                  <h3 className="mt-3 line-clamp-2 font-semibold leading-snug">{doc.title}</h3>
                  <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-muted-foreground">
                    {doc.prompt || 'No prompt recorded'}
                  </p>
                  <div className="mt-4 flex items-center justify-between">
                    <Badge variant="secondary" className="gap-1.5">
                      <TypeIcon type={doc.type} className="size-3" />
                      {TYPE_META[doc.type].label}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {formatDistanceToNow(new Date(doc.updatedAt), { addSuffix: true })}
                    </span>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  async function open(doc: DocListItem) {
    try {
      const full = await api<StoredDoc>(`/api/documents/${doc.id}`);
      openDocument(full);
    } catch {
      toast.error('Could not open this document');
    }
  }
}

function EmptyState() {
  const reset = useApp(s => s.reset);
  return (
    <div className="mt-10 flex flex-col items-center rounded-2xl border border-dashed py-16 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Sparkles className="size-6" />
      </span>
      <h3 className="mt-4 font-semibold">No documents yet</h3>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">
        Generate your first slide deck, document, spreadsheet or PDF — it takes one prompt.
      </p>
      <Button className="mt-6 gap-1.5" onClick={() => reset()}>
        <Plus className="size-4" /> Create a document
      </Button>
    </div>
  );
}
