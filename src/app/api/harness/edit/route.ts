import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { runAiEdit } from '@/lib/harness';
import { DocType, isDocType } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 300;

// AI contextual editing endpoint. Understands the instruction (edit vs
// cross-format conversion), runs the matching skill through the harness and
// returns either the edited content or a brand-new converted document.

const bodySchema = z.object({
  type: z.string().refine(isDocType, { message: 'Invalid document type' }),
  title: z.string().trim().min(1).max(160),
  content: z.unknown(),
  instruction: z.string().trim().min(3).max(1000),
  language: z.string().trim().max(40).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const parsed = bodySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid request', details: parsed.error.flatten().fieldErrors }, { status: 400 });
    }
    const { type, title, content, instruction, language } = parsed.data;

    const result = await runAiEdit({
      type: type as DocType,
      title,
      content,
      instruction,
      language: language || undefined,
    });

    if (result.action === 'convert') {
      return NextResponse.json({
        action: 'convert',
        doc: result.doc,
        reason: result.reason,
        issues: result.issues,
      });
    }

    return NextResponse.json({
      action: 'edit',
      content: result.content,
      reason: result.reason,
      issues: result.issues,
      attempts: result.attempts,
    });
  } catch (err) {
    console.error('[harness/edit]', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'The edit could not be applied. Please try again.' },
      { status: 500 },
    );
  }
}
