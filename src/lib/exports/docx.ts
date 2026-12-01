import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import { Block, DocContent } from '@/lib/types';

const GREEN = '059669';

function blockToParagraphs(b: Block): Paragraph[] {
  switch (b.kind) {
    case 'heading1':
      return [new Paragraph({ text: b.text, heading: HeadingLevel.HEADING_1, spacing: { before: 320, after: 140 } })];
    case 'heading2':
      return [new Paragraph({ text: b.text, heading: HeadingLevel.HEADING_2, spacing: { before: 260, after: 120 } })];
    case 'quote':
      return [
        new Paragraph({
          children: [new TextRun({ text: b.text, italics: true, color: '3F3F46' })],
          indent: { left: 480 },
          spacing: { before: 160, after: 160 },
          border: { left: { style: 'single', size: 12, color: GREEN } },
        }),
      ];
    case 'callout':
      return [
        new Paragraph({
          children: [new TextRun({ text: b.text, bold: true, color: '065F46' })],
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
          children: [new TextRun({ text: item, size: 22 })],
          bullet: { level: 0 },
          spacing: { after: 60 },
        }),
      );
    case 'paragraph':
    default:
      return [new Paragraph({ children: [new TextRun({ text: b.text, size: 22 })], spacing: { after: 140 } })];
  }
}

export async function buildDocx(content: DocContent): Promise<Buffer> {
  const children: Paragraph[] = [
    new Paragraph({
      children: [new TextRun({ text: content.title, bold: true, size: 40, color: '18181B' })],
      spacing: { after: 120 },
    }),
    new Paragraph({
      children: [new TextRun({ text: `Generated with Quartet AI Studio` , size: 18, color: '71717A', italics: true })],
      spacing: { after: 320 },
      border: { bottom: { style: 'single', size: 6, color: 'E4E4E7' } },
    }),
    ...content.blocks.flatMap(blockToParagraphs),
  ];

  const doc = new Document({
    title: content.title,
    styles: {
      default: {
        document: { run: { font: 'Calibri', size: 22 } },
        heading1: { run: { font: 'Calibri', size: 32, bold: true, color: '18181B' } },
        heading2: { run: { font: 'Calibri', size: 26, bold: true, color: '3F3F46' } },
      },
    },
    sections: [{ children }],
  });

  const buf = await Packer.toBuffer(doc);
  return Buffer.from(buf);
}
