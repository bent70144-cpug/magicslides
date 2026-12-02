import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { chatJSON, extractJSON } from '@/lib/llm';
import { buildOutlinePrompt, normalizeOutline } from '@/lib/prompts';
import { GenParams, Outline, SlidesOutline, isDocType } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 300;

const bodySchema = z.object({
  type: z.string().refine(isDocType, { message: 'Invalid document type' }),
  prompt: z.string().trim().min(3).max(2000),
  audience: z.string().trim().min(1).max(60).default('General'),
  tone: z.string().trim().min(1).max(60).default('Professional'),
  language: z.string().trim().min(1).max(40).default('English'),
  length: z.number().int().min(1).max(4000),
  extra: z.string().trim().max(1000).optional().default(''),
});

export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const parsed = bodySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid request', details: parsed.error.flatten().fieldErrors }, { status: 400 });
    }

    const params: GenParams = {
      type: parsed.data.type as GenParams['type'],
      prompt: parsed.data.prompt,
      audience: parsed.data.audience,
      tone: parsed.data.tone,
      language: parsed.data.language,
      length: parsed.data.length,
      extra: parsed.data.extra || undefined,
    };

    // Retry degenerate outlines (empty sections / single slide fallback) so
    // the content generation never starts from a starved plan.
    const degenerate = (o: Outline): boolean => {
      if (params.type === 'slides') return (o as SlidesOutline).slides.length < 2;
      if (params.type === 'sheet') return ((o as { headers?: string[] }).headers ?? []).length < 2;
      return ((o as { sections?: unknown[] }).sections ?? []).length < 2;
    };

    let outline: Outline;
    let lastRawHead = '';
    for (let attempt = 0; attempt < 3; attempt++) {
      const raw = await chatJSON(buildOutlinePrompt(params), 2);
      lastRawHead = raw.slice(0, 300).replace(/\s+/g, ' ');
      outline = normalizeOutline(params, extractJSON(raw));
      if (!degenerate(outline)) break;
      console.error(`[generate/outline] attempt ${attempt + 1}: degenerate outline (${JSON.stringify(outline).slice(0, 200)}), retrying. raw head: ${lastRawHead}`);
    }

    return NextResponse.json({ outline });
  } catch (err) {
    console.error('[generate/outline]', err);
    const message = err instanceof Error && err.message ? err.message : 'Could not generate the outline. Please try again.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
