import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { chatJSON, extractJSON } from '@/lib/llm';
import { buildContentPrompt, normalizeOutline } from '@/lib/prompts';
import { GenParams, isDocType, Outline } from '@/lib/types';
import { db } from '@/lib/db';
import {
  normalizeDocContent, normalizePdfContent, normalizeSheetContent, normalizeSlidesContent,
} from '@/lib/prompts';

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
  outline: z.unknown(),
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

    // Re-normalize the outline the client sent (it may have been edited)
    const outline = normalizeOutline(params, parsed.data.outline as Record<string, unknown>) as Outline;

    const raw = await chatJSON(buildContentPrompt(params, outline));
    const data = extractJSON(raw);

    let content: unknown;
    switch (params.type) {
      case 'slides':
        content = normalizeSlidesContent(data, outline.title);
        break;
      case 'sheet':
        content = normalizeSheetContent(data, (outline as { headers?: string[] }).headers ?? [], (outline as { rowCount?: number }).rowCount ?? 8);
        break;
      case 'doc':
        content = normalizeDocContent({ ...((data ?? {}) as object), title: (outline as { title: string }).title }, outline.title);
        break;
      case 'pdf':
        content = normalizePdfContent({ ...((data ?? {}) as object), title: (outline as { title: string }).title, subtitle: (outline as { subtitle?: string }).subtitle }, outline.title, (outline as { subtitle?: string }).subtitle ?? '');
        break;
    }

    const title = (outline as { title?: string }).title || params.prompt.slice(0, 80);

    const saved = await db.document.create({
      data: {
        type: params.type,
        title: title.slice(0, 120),
        prompt: params.prompt,
        audience: params.audience,
        tone: params.tone,
        language: params.language,
        content: JSON.stringify(content),
      },
    });

    return NextResponse.json({
      id: saved.id,
      type: saved.type,
      title: saved.title,
      prompt: saved.prompt,
      audience: saved.audience,
      tone: saved.tone,
      language: saved.language,
      content,
      createdAt: saved.createdAt,
      updatedAt: saved.updatedAt,
    });
  } catch (err) {
    console.error('[generate/document]', err);
    return NextResponse.json({ error: 'Could not generate the document. Please try again.' }, { status: 500 });
  }
}
