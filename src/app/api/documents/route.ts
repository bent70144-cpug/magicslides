import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { isDocType } from '@/lib/types';

export const runtime = 'nodejs';

export async function GET() {
  try {
    const docs = await db.document.findMany({
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true, type: true, title: true, prompt: true,
        audience: true, tone: true, language: true,
        createdAt: true, updatedAt: true,
      },
      take: 100,
    });
    return NextResponse.json({ documents: docs });
  } catch (err) {
    console.error('[documents:list]', err);
    return NextResponse.json({ error: 'Could not load documents' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { type, title, prompt, content } = body ?? {};
    if (!isDocType(type) || typeof title !== 'string' || !title.trim() || content === undefined) {
      return NextResponse.json({ error: 'Invalid document payload' }, { status: 400 });
    }
    const saved = await db.document.create({
      data: {
        type,
        title: title.trim().slice(0, 120),
        prompt: typeof prompt === 'string' ? prompt.slice(0, 2000) : '',
        content: JSON.stringify(content),
      },
    });
    return NextResponse.json({ id: saved.id });
  } catch (err) {
    console.error('[documents:create]', err);
    return NextResponse.json({ error: 'Could not save document' }, { status: 500 });
  }
}
