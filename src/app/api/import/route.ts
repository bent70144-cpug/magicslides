import { NextRequest, NextResponse } from 'next/server';
import { importFile, persistImport } from '@/lib/harness';

export const runtime = 'nodejs';
export const maxDuration = 120;

const MAX_BYTES = 15 * 1024 * 1024; // 15 MB

// File import endpoint: multipart upload → skill parser → validated content →
// new library document. Accepts .pptx, .docx, .xlsx/.xlsm and .pdf.

export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const file = form.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'No file uploaded.' }, { status: 400 });
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json({ error: 'File too large — the limit is 15 MB.' }, { status: 413 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const result = await importFile(buffer, file.name);
    const doc = await persistImport(result, file.name);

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
      importIssues: result.issues,
    });
  } catch (err) {
    console.error('[import]', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Could not import this file.' },
      { status: 422 },
    );
  }
}
