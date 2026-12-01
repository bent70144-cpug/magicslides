import { Document, HeadingLevel, Packer, Paragraph, Table, TableCell, TableRow, TextRun, ImageRun, WidthType, ExternalHyperlink, Header, Footer, AlignmentType, PageNumber } from 'docx';
import sharp from 'sharp';
import { Block, DocContent } from '@/lib/types';
import { parseInline } from '@/lib/richtext';

const GREEN = '059669';

// ------------------------------------------------------------------
// Inline rich text: **bold**, *italic*, [label](url)
// ------------------------------------------------------------------

function inlineRuns(text: string, base: { size?: number; color?: string; bold?: boolean; italics?: boolean } = {}): (TextRun | ExternalHyperlink)[] {
  return parseInline(text).map(run => {
    if (run.link) {
      return new ExternalHyperlink({
        children: [new TextRun({
          text: run.text,
          style: 'Hyperlink',
          size: base.size,
          bold: base.bold || run.bold,
          italics: base.italics || run.italic,
        })],
        link: run.link,
      });
    }
    return new TextRun({
      text: run.text,
      size: base.size,
      color: base.color,
      bold: base.bold || run.bold,
      italics: base.italics || run.italic,
    });
  });
}

// ------------------------------------------------------------------
// Blocks → docx elements
// ------------------------------------------------------------------

function blockToElements(b: Block): (Paragraph | Table)[] {
  switch (b.kind) {
    case 'heading1':
      return [new Paragraph({ children: inlineRuns(b.text), heading: HeadingLevel.HEADING_1, spacing: { before: 320, after: 140 } })];
    case 'heading2':
      return [new Paragraph({ children: inlineRuns(b.text), heading: HeadingLevel.HEADING_2, spacing: { before: 260, after: 120 } })];
    case 'quote':
      return [
        new Paragraph({
          children: inlineRuns(b.text, { italics: true, color: '3F3F46' }),
          indent: { left: 480 },
          spacing: { before: 160, after: 160 },
          border: { left: { style: 'single', size: 12, color: GREEN } },
        }),
      ];
    case 'callout':
      return [
        new Paragraph({
          children: inlineRuns(b.text, { bold: true, color: '065F46' }),
          spacing: { before: 180, after: 180 },
          shading: { fill: 'ECFDF5' },
          border: {
            left: { style: 'single', size: 18, color: GREEN },
            top: { style: 'single', size: 2, color: 'D1FAE5' },
            bottom: { style: 'single', size: 2, color: 'D1FAE5' },
            right: { style: 'single', size: 2, color: 'D1FAE5' },
          },
          indent: { left: 120, right: 120 },
        }),
      ];
    case 'bullets':
      return (b.items ?? []).map(
        item => new Paragraph({
          children: inlineRuns(item, { size: 22 }),
          bullet: { level: 0 },
          spacing: { after: 60 },
        }),
      );
    case 'table':
      return [tableBlock(b)];
    case 'paragraph':
    default:
      return [new Paragraph({ children: inlineRuns(b.text, { size: 22 }), spacing: { after: 140 } })];
  }
}

function tableBlock(b: Block): Table {
  const rows = (b.rows ?? []).filter(r => r.length > 0);
  if (rows.length === 0) {
    return new Table({ rows: [new TableRow({ children: [new TableCell({ children: [new Paragraph('')] })] })] });
  }
  const colCount = rows[0].length;

  const headerCells = rows[0].map(cell => new TableCell({
    children: [new Paragraph({ children: [new TextRun({ text: cell, bold: true, color: 'FAFAFA', size: 20 })] })],
    shading: { fill: '065F46' },
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
  }));

  const bodyRows = rows.slice(1).map(row => {
    const cells = Array.from({ length: colCount }, (_, c) => row[c] ?? '');
    return new TableRow({
      children: cells.map(cell => new TableCell({
        children: [new Paragraph({ children: inlineRuns(String(cell), { size: 20 }) })],
        margins: { top: 50, bottom: 50, left: 100, right: 100 },
      })),
    });
  });

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [new TableRow({ tableHeader: true, children: headerCells }), ...bodyRows],
  });
}

async function imageBlock(b: Block): Promise<Paragraph> {
  const url = b.url ?? '';
  let data: Buffer | undefined;
  let width = 480, height = 300;

  if (url.startsWith('data:')) {
    try {
      const base64 = url.split(',')[1] ?? '';
      data = Buffer.from(base64, 'base64');
      const meta = await sharp(data).metadata();
      if (meta.width && meta.height) {
        const scale = Math.min(1, 480 / meta.width);
        width = Math.round(meta.width * scale);
        height = Math.round(meta.height * scale);
      }
    } catch {
      data = undefined;
    }
  }

  if (!data) {
    // no embedded binary available — render the description as a framed note
    return new Paragraph({
      children: [new TextRun({ text: `[image: ${b.caption || b.text || 'image'}]`, italics: true, color: '71717A', size: 20 })],
      alignment: AlignmentType.CENTER,
      spacing: { before: 120, after: 60 },
    });
  }

  const children: Paragraph[] = [
    new Paragraph({
      children: [new ImageRun({ data, transformation: { width, height } })],
      alignment: AlignmentType.CENTER,
      spacing: { before: 120, after: 60 },
    }),
  ];
  if (b.caption) {
    children.push(new Paragraph({
      children: [new TextRun({ text: b.caption, italics: true, color: '71717A', size: 18 })],
      alignment: AlignmentType.CENTER,
      spacing: { after: 140 },
    }));
  }
  return children[0];
}

// ------------------------------------------------------------------
// Document assembly
// ------------------------------------------------------------------

export async function buildDocx(content: DocContent): Promise<Buffer> {
  const settings = content.settings ?? {};
  const font = settings.fontFamily === 'serif' ? 'Georgia' : 'Calibri';
  const margins = settings.margins ?? { top: 1, right: 1, bottom: 1, left: 1 };

  // blocks in order; images resolve asynchronously
  const children: (Paragraph | Table)[] = [
    new Paragraph({
      children: [new TextRun({ text: content.title, bold: true, size: 40, color: '18181B' })],
      spacing: { after: 120 },
    }),
    new Paragraph({
      children: [new TextRun({ text: 'Generated with Quartet AI Studio', size: 18, color: '71717A', italics: true })],
      spacing: { after: 320 },
      border: { bottom: { style: 'single', size: 6, color: 'E4E4E7' } },
    }),
  ];

  for (const b of content.blocks) {
    if (b.kind === 'image') {
      children.push(await imageBlock(b));
      if (b.caption) {
        children.push(new Paragraph({
          children: [new TextRun({ text: b.caption, italics: true, color: '71717A', size: 18 })],
          alignment: AlignmentType.CENTER,
          spacing: { after: 140 },
        }));
      }
    } else {
      children.push(...blockToElements(b));
    }
  }

  const headers = settings.headerText?.trim()
    ? { default: new Header({ children: [new Paragraph({ children: [new TextRun({ text: settings.headerText, size: 16, color: '71717A' })], alignment: AlignmentType.RIGHT })] }) }
    : undefined;

  const footerChildren: Paragraph[] = [];
  if (settings.footerText?.trim()) {
    footerChildren.push(new Paragraph({ children: [new TextRun({ text: settings.footerText, size: 16, color: '71717A' })] }));
  }
  if (settings.showPageNumbers) {
    footerChildren.push(new Paragraph({
      alignment: AlignmentType.RIGHT,
      children: [new TextRun({ children: [PageNumber.CURRENT], size: 16, color: '71717A' })],
    }));
  }
  const footers = footerChildren.length > 0 ? { default: new Footer({ children: footerChildren }) } : undefined;

  const doc = new Document({
    title: content.title,
    styles: {
      default: {
        document: { run: { font, size: 22 } },
        heading1: { run: { font, size: 32, bold: true, color: '18181B' } },
        heading2: { run: { font, size: 26, bold: true, color: '3F3F46' } },
        hyperlink: { run: { color: '059669', underline: true } },
      },
    },
    sections: [{
      properties: {
        page: {
          margin: {
            top: margins.top, right: margins.right, bottom: margins.bottom, left: margins.left,
          },
        },
      },
      ...(headers ? { headers } : {}),
      ...(footers ? { footers } : {}),
      children,
    }],
  });

  const buf = await Packer.toBuffer(doc);
  return Buffer.from(buf);
}
