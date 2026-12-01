'use client';

import { useEffect, useRef, useState } from 'react';
import { Slide, SlideTheme } from '@/lib/types';
import { SlideView } from './slide-view';
import { cn } from '@/lib/utils';

// Virtual slide canvas: renders at the PPTX-native 960×540 and scales down
// with a transform so fonts, charts and diagrams stay proportional at every
// size — thumbnails, the editor canvas and present mode.

export const SLIDE_W = 960;
export const SLIDE_H = 540;

export function SlideFrame({
  slide, theme, sectionNo, className, rounded = 'rounded-md',
}: {
  slide: Slide;
  theme: SlideTheme;
  sectionNo?: number;
  className?: string;
  rounded?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(224 / SLIDE_W);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setScale(el.clientWidth / SLIDE_W || 0.2);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={ref} className={cn('relative aspect-video w-full overflow-hidden', rounded, className)}>
      <div
        className="absolute left-0 top-0 origin-top-left"
        style={{ width: SLIDE_W, height: SLIDE_H, transform: `scale(${scale})` }}
      >
        <SlideView slide={slide} theme={theme} sectionNo={sectionNo} />
      </div>
    </div>
  );
}
