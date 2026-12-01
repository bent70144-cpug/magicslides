'use client';

import { useEffect, useRef } from 'react';
import { Textarea } from '@/components/ui/textarea';

export function AutoTextarea(props: React.ComponentProps<typeof Textarea>) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (el) {
      el.style.height = 'auto';
      el.style.height = `${el.scrollHeight}px`;
    }
  }, [props.value]);

  return <Textarea ref={ref} {...props} />;
}
