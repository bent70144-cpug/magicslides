'use client';

import { FileText, Presentation, Table2, FileType, type LucideIcon } from 'lucide-react';
import { DocType } from '@/lib/types';

export function TypeIcon({ type, className }: { type: DocType; className?: string }) {
  const map: Record<DocType, LucideIcon> = {
    slides: Presentation,
    doc: FileText,
    sheet: Table2,
    pdf: FileType,
  };
  const Icon = map[type];
  return <Icon className={className} aria-hidden="true" />;
}

export function BrandMark({ className }: { className?: string }) {
  return (
    <span className={`inline-grid grid-cols-2 gap-[2px] rotate-3 ${className ?? ''}`} aria-hidden="true">
      <span className="size-[9px] rounded-[3px] bg-primary" />
      <span className="size-[9px] rounded-[3px] bg-primary/40" />
      <span className="size-[9px] rounded-[3px] bg-primary/60" />
      <span className="size-[9px] rounded-[3px] bg-foreground/70" />
    </span>
  );
}
