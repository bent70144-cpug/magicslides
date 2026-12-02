import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { buildPptx } from '@/lib/exports/pptx';
import { buildDocx } from '@/lib/exports/docx';
import { buildXlsx } from '@/lib/exports/xlsx';
import { buildPdf } from '@/lib/exports/pdf';
import { buildSlidesPdf } from '@/lib/exports/slides-pdf';
import { DocContent, DocType, PdfContent, SheetContent, SlidesContent, isDocType, migrateSheetContent } from '@/lib/types';
import { validateContent } from '@/lib/validate';

export const runtime = 'nodejs';
export const maxDuration = 120;

// Export endpoint. Validates the content first (hard failures block the
// download with actionable messages) then builds the real file bytes.

const bodySchema = z.object({
  format: z.enum(['pptx', 'docx', 'xlsx', 'pdf']),
  title: z.string().trim().min(1).max(160),
  content: z.unknown(),
  /** type of the source document (doc exports can target pdf) */
  docType: z.string().refine(isDocType).optional(),
});

const MIME: Record<string, string> = {
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
};

function asciiName(title: string, ext: string): string {
  const cleaned = title.replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'document';
  return `${cleaned}.${ext}`;
}

export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const parsed = bodySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid export request' }, { status: 400 });
    }
    const { format, title, content } = parsed.data;
    const docType = (parsed.data.docType ?? (format === 'pptx' ? 'slides' : format === 'xlsx' ? 'sheet' : format === 'docx' ? 'doc' : 'pdf')) as DocType;

    // Validate the source content before building the file
    const report = validateContent(docType, content);
    if (!report.ok) {
      const issues = report.issues.filter(i => i.level === 'error').map(i => i.message);
      return NextResponse.json({ error: `Fix these issues before exporting: ${issues.join('; ')}`, issues }, { status: 422 });
    }

    let buf: Buffer;

    switch (format) {
      case 'pptx':
        buf = await buildPptx(title, content as SlidesContent);
        break;
      case 'docx':
        buf = await buildDocx(content as DocContent);
        break;
      case 'xlsx':
        buf = await buildXlsx(migrateSheetContent(content) as SheetContent);
        break;
      case 'pdf': {
        // decks export to a themed 16:9 PDF; doc blocks use the A4 report builder
        if (docType === 'slides') {
          buf = await buildSlidesPdf(title, content as SlidesContent);
        } else {
          const c = content as PdfContent;
          buf = await buildPdf(title, { ...c, title });
        }
        break;
      }
    }

    const ext = format;
    const bytes = new Uint8Array(buf);
    const filename = asciiName(title, ext);
    const encoded = encodeURIComponent(filename);

    return new NextResponse(bytes, {
      status: 200,
      headers: {
        'Content-Type': MIME[format],
        'Content-Disposition': `attachment; filename="${filename.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encoded}`,
        'Content-Length': String(bytes.byteLength),
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('[export]', err);
    return NextResponse.json({ error: 'Export failed. Check the document content and try again.' }, { status: 500 });
  }
}
