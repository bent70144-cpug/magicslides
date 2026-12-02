import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { generateDocument } from '@/lib/harness';
import { GenParams, isDocType } from '@/lib/types';
import { PLAN_MONTHLY, refundCredit, reserveCredit } from '@/lib/credits';

export const runtime = 'nodejs';
export const maxDuration = 300;

// Generation endpoint — thin wrapper around the document harness
// (src/lib/harness). The harness selects the matching skill, builds the
// content, validates it and persists the result.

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

    // Reserve a presentation credit first; the whole generation is one
    // synchronous request, so a failed generation refunds the reserve.
    const reason = `${parsed.data.type}: ${parsed.data.prompt.slice(0, 60)}`;
    const reserved = await reserveCredit(reason);
    if (!reserved) {
      return NextResponse.json(
        { error: `You have used all ${PLAN_MONTHLY} free presentations this month. Generation resumes on the 1st — your saved documents, editing and exports keep working.`, code: 'credits_exhausted' },
        { status: 402 },
      );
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

    // The outline is re-normalized inside the harness (it may have been edited)
    let doc;
    try {
      doc = await generateDocument(params, parsed.data.outline);
    } catch (err) {
      await refundCredit(reason).catch(() => {});
      throw err;
    }

    return NextResponse.json({
      id: doc.id,
      type: doc.type,
      title: doc.title,
      prompt: doc.prompt,
      audience: doc.audience,
      tone: doc.tone,
      language: doc.language,
      content: doc.content,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    });
  } catch (err) {
    console.error('[generate/document]', err);
    const message = err instanceof Error && err.message ? err.message : 'Could not generate the document. Please try again.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
