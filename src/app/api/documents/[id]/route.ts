import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { normalizeStoredContent } from '@/lib/validate';
import { DocType } from '@/lib/types';

export const runtime = 'nodejs';

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const doc = await db.document.findUnique({ where: { id } });
    if (!doc) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    let content: unknown;
    try {
      content = JSON.parse(doc.content);
    } catch {
      content = {};
    }
    // migrate legacy shapes (e.g. single-sheet workbooks) to the current models
    content = normalizeStoredContent(doc.type as DocType, content);
    return NextResponse.json({
      id: doc.id,
      type: doc.type,
      title: doc.title,
      prompt: doc.prompt,
      audience: doc.audience,
      tone: doc.tone,
      language: doc.language,
      content,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    });
  } catch (err) {
    console.error('[documents:get]', err);
    return NextResponse.json({ error: 'Could not load document' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const body = await req.json();
    const { title, content } = body ?? {};
    const data: { title?: string; content?: string } = {};
    if (typeof title === 'string' && title.trim()) data.title = title.trim().slice(0, 120);
    if (content !== undefined) data.content = JSON.stringify(content);
    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: 'Nothing to update' }, { status: 400 });
    }
    const updated = await db.document.update({ where: { id }, data });
    return NextResponse.json({ id: updated.id, updatedAt: updated.updatedAt });
  } catch (err) {
    console.error('[documents:update]', err);
    return NextResponse.json({ error: 'Could not save document' }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    await db.document.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('[documents:delete]', err);
    return NextResponse.json({ error: 'Could not delete document' }, { status: 500 });
  }
}
