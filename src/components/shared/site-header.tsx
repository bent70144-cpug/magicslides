'use client';

import Link from 'next/link';
import { FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useApp } from '@/store/app-store';
import { BrandMark } from './brand';
import { ThemeToggle } from './theme-toggle';

const NAV = [
  { href: '#create', label: 'Create' },
  { href: '#how', label: 'How it works' },
  { href: '#formats', label: 'Formats' },
  { href: '#faq', label: 'FAQ' },
];

export function SiteHeader() {
  const view = useApp(s => s.view);
  const setView = useApp(s => s.setView);
  const reset = useApp(s => s.reset);
  const dirty = useApp(s => s.dirty);

  return (
    <header className="sticky top-0 z-40 w-full border-b bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4 sm:px-6">
        <button
          className="flex items-center gap-2 font-semibold tracking-tight"
          onClick={() => {
            if (dirty && !window.confirm('You have unsaved changes. Leave the editor?')) return;
            reset();
          }}
          aria-label="Quartet AI home"
        >
          <BrandMark />
          <span className="text-[15px]">Quartet AI</span>
        </button>

        {view === 'home' && (
          <nav className="ml-6 hidden items-center gap-1 md:flex" aria-label="Main">
            {NAV.map(item => (
              <Link
                key={item.href}
                href={item.href}
                className="rounded-md px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                {item.label}
              </Link>
            ))}
          </nav>
        )}

        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          <Button variant="ghost" size="sm" onClick={() => setView('library')} className="hidden sm:inline-flex">
            <FileText className="size-4" />
            My documents
          </Button>
          <Button
            size="sm"
            onClick={() => {
              if (dirty && view !== 'home' && !window.confirm('You have unsaved changes. Leave the editor?')) return;
              reset();
              requestAnimationFrame(() => {
                document.getElementById('create')?.scrollIntoView({ behavior: 'smooth' });
              });
            }}
          >
            New document
          </Button>
        </div>
      </div>
    </header>
  );
}
