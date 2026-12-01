'use client';

import { useEffect } from 'react';
import { useApp } from '@/store/app-store';
import { SiteHeader } from '@/components/shared/site-header';
import { SiteFooter } from '@/components/shared/site-footer';
import { Landing } from '@/components/landing/landing';
import { Studio } from '@/components/studio/studio';
import { EditorShell } from '@/components/editors/editor-shell';
import { Library } from '@/components/library/library';

export default function Page() {
  const view = useApp(s => s.view);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [view]);

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="flex min-h-[calc(100vh-3.5rem)] flex-col">
        {view === 'home' && <Landing />}
        {view === 'studio' && <Studio />}
        {view === 'editor' && <EditorShell />}
        {view === 'library' && <Library />}
      </main>
      {(view === 'home' || view === 'library') && <SiteFooter />}
    </div>
  );
}
