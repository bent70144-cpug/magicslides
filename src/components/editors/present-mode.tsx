'use client';

import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SlidesContent, sectionNumberFor, themeById } from '@/lib/types';
import { SlideView } from './slide-view';

export function PresentMode({
  content, start, onClose,
}: {
  content: SlidesContent;
  start: number;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(start);
  const theme = themeById(content.theme);
  const slides = content.slides;
  const total = slides.length;

  const next = useCallback(() => setIndex(i => Math.min(i + 1, total - 1)), [total]);
  const prev = useCallback(() => setIndex(i => Math.max(i - 1, 0)), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') { e.preventDefault(); next(); }
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); prev(); }
      else if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [next, prev, onClose]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-zinc-950 text-zinc-50" role="dialog" aria-label="Presentation mode">
      <div className="flex items-center justify-between px-4 py-3">
        <span className="text-sm text-zinc-400">
          Slide {index + 1} / {total} · press Esc to exit
        </span>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label="Exit presentation" className="text-zinc-400 hover:text-zinc-50">
          <X className="size-5" />
        </Button>
      </div>

      <div className="relative flex min-h-0 flex-1 items-center justify-center px-4">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={index}
            initial={{ opacity: 0, x: 40 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -40 }}
            transition={{ duration: 0.25, ease: 'easeOut' }}
            className="aspect-video max-h-full w-auto max-w-[min(96vw,1280px)] overflow-hidden rounded-xl shadow-2xl"
          >
            <SlideView slide={slides[index]} theme={theme} sectionNo={sectionNumberFor(slides, index)} />
          </motion.div>
        </AnimatePresence>

        <button
          type="button"
          onClick={prev}
          aria-label="Previous slide"
          className="absolute left-2 top-1/2 hidden size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 md:flex"
        >
          <ChevronLeft className="size-6" />
        </button>
        <button
          type="button"
          onClick={next}
          aria-label="Next slide"
          className="absolute right-2 top-1/2 hidden size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 md:flex"
        >
          <ChevronRight className="size-6" />
        </button>
      </div>

      <div className="flex items-center justify-center gap-1.5 px-4 py-4">
        {slides.map((_, i) => (
          <button
            key={i}
            type="button"
            onClick={() => setIndex(i)}
            aria-label={`Go to slide ${i + 1}`}
            className={`h-1.5 rounded-full transition-all ${i === index ? 'w-6 bg-emerald-400' : 'w-1.5 bg-white/25 hover:bg-white/50'}`}
          />
        ))}
      </div>
    </div>
  );
}
