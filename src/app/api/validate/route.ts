import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { DocType, isDocType } from '@/lib/types';
import { validateContent } from '@/lib/validate';

export const runtime = 'nodejs';

// Content validation endpoint — structural QA for any document content.
// Used before export/download to catch broken layouts, malformed tables and
// formula errors before the file reaches the user.

const bodySchema = z.object({
  type: z.string().refine(isDocType, { message: 'Invalid document type' }),
  content: z.unknown(),
});

export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const parsed = bodySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    }
    const { type, content } = parsed.data as { type: DocType; content: unknown };
    const report = validateContent(type, content);
    return NextResponse.json(report);
  } catch (err) {
    console.error('[validate]', err);
    return NextResponse.json({ error: 'Validation failed' }, { status: 500 });
  }
}
