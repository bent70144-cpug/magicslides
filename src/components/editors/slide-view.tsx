'use client';

import { Slide, SlideTheme } from '@/lib/types';
import { cn } from '@/lib/utils';

// Read-only slide rendering (present mode + thumbnails)

export function SlideView({ slide, theme, className }: { slide: Slide; theme: SlideTheme; className?: string }) {
  const fg = `#${theme.fg}`;
  const muted = `#${theme.muted}`;
  const accent = `#${theme.accent}`;

  if (slide.kind === 'title' || slide.kind === 'closing') {
    return (
      <div className={cn('flex h-full w-full flex-col items-center justify-center gap-4 px-12 text-center', className)}
        style={{ background: `#${theme.bg}`, color: fg }}>
        <h2 className="text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
          {slide.title || 'Untitled slide'}
        </h2>
        <span className="h-1 w-14 rounded-full" style={{ background: accent }} />
        {slide.subtitle && (
          <p className="max-w-2xl text-base sm:text-lg" style={{ color: muted }}>
            {slide.subtitle}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className={cn('flex h-full w-full flex-col px-10 py-8 sm:px-12', className)}
      style={{ background: `#${theme.bg}`, color: fg }}>
      <h2 className="text-2xl font-bold leading-tight tracking-tight sm:text-3xl">
        {slide.title || 'Untitled slide'}
      </h2>
      <span className="mt-2 h-[3px] w-12 rounded-full" style={{ background: accent }} />
      <ul className="mt-6 flex flex-col gap-3.5">
        {(slide.bullets ?? []).filter(Boolean).map((b, i) => (
          <li key={i} className="flex items-start gap-3 text-left">
            <span className="mt-[9px] size-1.5 shrink-0 rounded-full" style={{ background: accent }} />
            <span className="text-[15px] leading-snug sm:text-base">{b}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
