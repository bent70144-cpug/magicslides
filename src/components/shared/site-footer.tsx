'use client';

import Link from 'next/link';

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t bg-background">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-xs">
            <p className="font-semibold">Quartet AI</p>
            <p className="mt-1 text-sm text-muted-foreground">
              One prompt in, a finished file out — slides, docs, sheets and PDFs, ready to edit and download.
            </p>
          </div>
          <nav className="grid grid-cols-2 gap-x-10 gap-y-1 text-sm sm:grid-cols-2" aria-label="Footer">
            <Link href="#formats" className="text-muted-foreground hover:text-foreground">Slides</Link>
            <Link href="#formats" className="text-muted-foreground hover:text-foreground">Docs</Link>
            <Link href="#formats" className="text-muted-foreground hover:text-foreground">Sheets</Link>
            <Link href="#formats" className="text-muted-foreground hover:text-foreground">PDFs</Link>
            <Link href="#how" className="text-muted-foreground hover:text-foreground">How it works</Link>
            <Link href="#faq" className="text-muted-foreground hover:text-foreground">FAQ</Link>
          </nav>
        </div>
        <p className="mt-6 text-xs text-muted-foreground">
          © 2026 Quartet AI · Exports to PPTX, DOCX, XLSX and PDF · Generated content is editable before download.
        </p>
      </div>
    </footer>
  );
}
