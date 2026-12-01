import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { chatJSON, extractJSON } from '@/lib/llm';
import { buildOutlinePrompt, normalizeOutline } from '@/lib/prompts';
import { GenParams, isDocType } from '@/lib/types';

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

    const raw = await chatJSON(buildOutlinePrompt(params));
    const data = extractJSON(raw);
    const outline = normalizeOutline(params, data);

    return NextResponse.json({ outline });
  } catch (err) {
    console.error('[generate/outline]', err);
    return NextResponse.json({ error: 'Could not generate the outline. Please try again.' }, { status: 500 });
  }
}
