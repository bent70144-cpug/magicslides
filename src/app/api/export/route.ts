import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { buildPptx } from '@/lib/exports/pptx';
import { buildDocx } from '@/lib/exports/docx';
import { buildXlsx } from '@/lib/exports/xlsx';
import { buildPdf } from '@/lib/exports/pdf';
import { DocContent, PdfContent, SheetContent, SlidesContent } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 120;

const bodySchema = z.object({
  format: z.enum(['pptx', 'docx', 'xlsx', 'pdf']),
  title: z.string().trim().min(1).max(160),
  content: z.unknown(),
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
    let buf: Buffer;

    switch (format) {
      case 'pptx':
        buf = await buildPptx(title, content as SlidesContent);
        break;
      case 'docx':
        buf = await buildDocx(content as DocContent);
        break;
      case 'xlsx':
        buf = await buildXlsx(content as SheetContent);
        break;
      case 'pdf': {
        const c = content as PdfContent;
        buf = await buildPdf(title, { ...c, title });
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
