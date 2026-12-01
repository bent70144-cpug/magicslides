import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { buildPptx } from '@/lib/exports/pptx';
import { buildDocx } from '@/lib/exports/docx';
import { buildXlsx } from '@/lib/exports/xlsx';
import { buildPdf } from '@/lib/exports/pdf';
import { DocContent, DocType, PdfContent, SheetContent, SlidesContent, isDocType, migrateSheetContent } from '@/lib/types';
import { validateContent } from '@/lib/validate';

export const runtime = 'nodejs';
export const maxDuration = 120;

// Render endpoint — server-side rendering of a document's content into real
// file bytes. Powers the PDF editor's live preview and any embedded viewer.
// Unlike /api/export it returns JSON errors and sets no download headers.

const bodySchema = z.object({
  type: z.string().refine(isDocType, { message: 'Invalid document type' }),
  title: z.string().trim().min(1).max(160).default('Document'),
  content: z.unknown(),
});

const MIME: Record<DocType, string> = {
  slides: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  doc: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  sheet: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
};

export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const parsed = bodySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid render request' }, { status: 400 });
    }
    const { type, title, content } = parsed.data as { type: DocType; title: string; content: unknown };

    // validate before rendering — surface issues instead of broken files
    const report = validateContent(type, content);
    if (!report.ok) {
      return NextResponse.json({ error: 'Document failed validation', issues: report.issues }, { status: 422 });
    }

    let buf: Buffer;
    switch (type) {
      case 'slides':
        buf = await buildPptx(title, content as SlidesContent);
        break;
      case 'doc':
        buf = await buildDocx(content as DocContent);
        break;
      case 'sheet':
        buf = await buildXlsx(migrateSheetContent(content) as SheetContent);
        break;
      case 'pdf':
        buf = await buildPdf(title, { ...(content as PdfContent), title });
        break;
    }

    const bytes = new Uint8Array(buf);
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        'Content-Type': MIME[type],
        'Content-Length': String(bytes.byteLength),
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('[render]', err);
    return NextResponse.json({ error: 'Rendering failed. Check the document content and try again.' }, { status: 500 });
  }
}
