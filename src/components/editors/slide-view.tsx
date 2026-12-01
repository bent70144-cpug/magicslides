'use client';

// Read-only slide rendering (present mode + thumbnails + editor canvas preview).
// Renders every layout: charts, diagrams, stats, quotes, images and decorated
// headline slides — all vector-based so it scales from thumbnail to fullscreen.

import { Slide, SlideTheme, slideLayout } from '@/lib/types';
import { rgba } from '@/lib/palette';
import { cn } from '@/lib/utils';
import { ChartSvg, DiagramSvg, SlideDecor, SlideImageBox } from './slide-visuals';

export function SlideView({ slide, theme, className, sectionNo }: {
  slide: Slide;
  theme: SlideTheme;
  className?: string;
  sectionNo?: number;
}) {
  const layout = slideLayout(slide);
  const fg = `#${theme.fg}`;
  const accent = `#${theme.accent}`;
  const muted = `#${theme.muted}`;

  // ---------- headline slides (title / section / closing / quote) ----------
  if (layout === 'title' || layout === 'closing') {
    return (
      <div className={cn('relative flex h-full w-full flex-col items-center justify-center gap-4 overflow-hidden px-12 text-center', className)}
        style={{ background: `#${theme.bg}`, color: fg }}>
        <SlideDecor variant={layout === 'title' ? 'title' : 'closing'} theme={theme} />
        <h2 className="relative z-10 max-w-3xl text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
          {slide.title || 'Untitled slide'}
        </h2>
        <span className="relative z-10 h-1 w-14 rounded-full" style={{ background: accent }} />
        {slide.subtitle && (
          <p className="relative z-10 max-w-2xl text-base sm:text-lg" style={{ color: muted }}>
            {slide.subtitle}
          </p>
        )}
      </div>
    );
  }

  if (layout === 'section') {
    const num = String(sectionNo ?? 1).padStart(2, '0');
    return (
      <div className={cn('relative flex h-full w-full flex-col justify-center overflow-hidden px-12 sm:px-16', className)}
        style={{ background: `#${theme.bg}`, color: fg }}>
        <SlideDecor variant="section" theme={theme} />
        <span className="relative z-10 text-xs font-semibold uppercase tracking-[0.25em]" style={{ color: accent }}>
          Section {num}
        </span>
        <h2 className="relative z-10 mt-2 max-w-xl text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
          {slide.title || 'Untitled section'}
        </h2>
        <span className="relative z-10 mt-4 h-[3px] w-16 rounded-full" style={{ background: accent }} />
        {slide.subtitle && (
          <p className="relative z-10 mt-4 max-w-md text-sm sm:text-base" style={{ color: muted }}>
            {slide.subtitle}
          </p>
        )}
        <span className="absolute -bottom-6 right-8 select-none text-[9rem] font-bold leading-none"
          style={{ color: accent, opacity: 0.14 }} aria-hidden="true">
          {num}
        </span>
      </div>
    );
  }

  if (layout === 'quote') {
    return (
      <div className={cn('relative flex h-full w-full flex-col items-center justify-center gap-5 overflow-hidden px-14 text-center', className)}
        style={{ background: `#${theme.bg}`, color: fg }}>
        <SlideDecor variant="closing" theme={theme} />
        {slide.title && (
          <span className="relative z-10 text-xs font-semibold uppercase tracking-[0.25em]" style={{ color: accent }}>
            {slide.title}
          </span>
        )}
        <svg viewBox="0 0 48 36" className="relative z-10 h-9 w-12" aria-hidden="true">
          <path d="M0 36V22C0 9 6 2 19 0l2.4 6C13 8.5 10 13 10 21h8v15H0Zm28 0V22c0-13 6-20 19-22l2.4 6C41 8.5 38 13 38 21h8v15H28Z"
            fill={accent} opacity="0.85" />
        </svg>
        <p className="relative z-10 max-w-2xl text-2xl font-medium italic leading-relaxed sm:text-[26px]">
          “{slide.quote?.text || 'Add a memorable quote in the editor.'}”
        </p>
        {slide.quote?.author && (
          <p className="relative z-10 text-sm font-medium tracking-wide" style={{ color: muted }}>
            — {slide.quote.author}
          </p>
        )}
        <span className="relative z-10 h-1 w-14 rounded-full" style={{ background: accent }} />
      </div>
    );
  }

  // ---------- content slides ----------
  const header = (
    <div className="relative z-10 flex-none">
      <h2 className="text-2xl font-bold leading-tight tracking-tight sm:text-3xl">
        {slide.title || 'Untitled slide'}
      </h2>
      <span className="mt-2 block h-[3px] w-12 rounded-full" style={{ background: accent }} />
    </div>
  );

  const shell = (children: React.ReactNode) => (
    <div className={cn('relative flex h-full w-full flex-col overflow-hidden px-10 py-8 sm:px-12', className)}
      style={{ background: `#${theme.bg}`, color: fg }}>
      {header}
      {children}
    </div>
  );

  if (layout === 'two-column') {
    return shell(
      <div className="relative z-10 mt-6 grid min-h-0 flex-1 grid-cols-2 gap-8">
        <BulletList items={slide.bullets} theme={theme} />
        <div className="absolute inset-y-0 left-1/2 w-px" style={{ background: rgba(theme.fg, 0.12) }} aria-hidden="true" />
        <BulletList items={slide.bullets2} theme={theme} />
      </div>
    );
  }

  if (layout === 'stats') {
    const stats = (slide.stats ?? []).filter(s => s.value || s.label);
    return shell(
      stats.length === 0 ? (
        <EmptyHint theme={theme} text="Add highlight numbers for this slide." />
      ) : (
        <div className="relative z-10 mt-2 flex min-h-0 flex-1 items-center">
          <div className="grid w-full grid-cols-1 gap-2 sm:grid-cols-2" style={{ gap: '1.25rem' }}>
            {stats.map((s, i) => (
              <div key={i} className="flex flex-col gap-1.5 border-l-2 pl-4" style={{ borderColor: accent }}>
                <span className="text-4xl font-bold leading-none tracking-tight" style={{ color: accent }}>
                  {s.value || '—'}
                </span>
                <span className="text-sm font-semibold leading-snug">{s.label}</span>
                {s.sub && <span className="text-xs leading-snug" style={{ color: muted }}>{s.sub}</span>}
              </div>
            ))}
          </div>
        </div>
      ),
    );
  }

  if (layout === 'chart' && slide.chart) {
    const spec = slide.chart;
    return shell(
      <div className="relative z-10 mt-4 flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 rounded-xl p-3" style={{
          background: rgba(theme.fg, 0.04),
          border: `1px solid ${rgba(theme.fg, 0.1)}`,
        }}>
          <ChartSvg spec={spec} theme={theme} />
        </div>
        {spec.caption && (
          <p className="mt-2 flex-none text-center text-xs italic" style={{ color: muted }}>
            {spec.caption}
          </p>
        )}
      </div>
    );
  }

  if (layout === 'chart') {
    return shell(<EmptyHint theme={theme} text="Add a chart with data points in the editor." />);
  }

  if (layout === 'diagram' && slide.diagram) {
    return shell(
      <div className="relative z-10 mt-4 flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 rounded-xl p-2" style={{
          background: rgba(theme.fg, 0.04),
          border: `1px solid ${rgba(theme.fg, 0.1)}`,
        }}>
          <DiagramSvg spec={slide.diagram} theme={theme} />
        </div>
      </div>,
    );
  }

  if (layout === 'diagram') {
    return shell(<EmptyHint theme={theme} text="Add a diagram with nodes in the editor." />);
  }

  if (layout === 'image-right' || layout === 'image-left') {
    const imageBlock = (
      <div className="relative z-10 min-h-0 w-[38%] shrink-0">
        <SlideImageBox src={slide.image?.dataUrl} alt={slide.image?.prompt || 'Slide image'} theme={theme} />
      </div>
    );
    const textBlock = (
      <div className="relative z-10 min-h-0 flex-1 pl-2">
        <BulletList items={slide.bullets} theme={theme} />
      </div>
    );
    return shell(
      <div className="mt-5 flex min-h-0 flex-1 items-stretch gap-6">
        {layout === 'image-right' ? <>{textBlock}{imageBlock}</> : <>{imageBlock}{textBlock}</>}
      </div>,
    );
  }

  // bullets (default)
  return shell(
    <div className="relative z-10 mt-6 flex min-h-0 flex-1 flex-col">
      <BulletList items={slide.bullets} theme={theme} />
    </div>,
  );
}

function BulletList({ items, theme }: { items?: string[]; theme: SlideTheme }) {
  const list = (items ?? []).filter(Boolean);
  if (list.length === 0) {
    return <EmptyHint theme={theme} text="Add bullet points for this slide." />;
  }
  return (
    <ul className="flex flex-col gap-3.5">
      {list.map((b, i) => (
        <li key={i} className="flex items-start gap-3 text-left">
          <span className="mt-[9px] size-1.5 shrink-0 rounded-full" style={{ background: `#${theme.accent}` }} />
          <span className="text-[15px] leading-snug sm:text-base">{b}</span>
        </li>
      ))}
    </ul>
  );
}

function EmptyHint({ theme, text }: { theme: SlideTheme; text: string }) {
  return (
    <div className="flex h-full min-h-24 w-full items-center justify-center rounded-xl border-2 border-dashed"
      style={{ borderColor: rgba(theme.fg, 0.18), background: rgba(theme.fg, 0.03) }}>
      <span className="px-4 text-center text-sm italic" style={{ color: `#${theme.muted}` }}>
        {text}
      </span>
    </div>
  );
}
