import PptxGenJS from 'pptxgenjs';
import { SlidesContent, themeById } from '@/lib/types';

export async function buildPptx(title: string, content: SlidesContent): Promise<Buffer> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';
  pptx.title = title;
  pptx.author = 'Quartet AI Studio';

  const theme = themeById(content.theme);
  const W = 10; // 16x9 layout width in inches
  const H = 5.625;

  for (const slide of content.slides) {
    const s = pptx.addSlide();
    s.background = { color: theme.bg };

    if (slide.kind === 'title' || slide.kind === 'closing') {
      s.addText(slide.title, {
        x: 0.7, y: H / 2 - 0.9, w: W - 1.4, h: 1.1,
        fontSize: slide.kind === 'title' ? 40 : 34,
        bold: true, color: theme.fg, align: 'center', valign: 'middle',
      });
      if (slide.subtitle) {
        s.addText(slide.subtitle, {
          x: 1, y: H / 2 + 0.25, w: W - 2, h: 0.6,
          fontSize: 18, color: theme.muted, align: 'center',
        });
      }
      s.addShape(pptx.ShapeType.rect, {
        x: W / 2 - 0.5, y: H / 2 + 1.05, w: 1, h: 0.045, fill: { color: theme.accent },
      });
    } else {
      s.addText(slide.title, {
        x: 0.6, y: 0.45, w: W - 1.2, h: 0.75,
        fontSize: 28, bold: true, color: theme.fg,
      });
      s.addShape(pptx.ShapeType.rect, {
        x: 0.62, y: 1.2, w: 0.55, h: 0.04, fill: { color: theme.accent },
      });
      const bullets = (slide.bullets ?? []).map(b => b.trim()).filter(Boolean);
      if (bullets.length > 0) {
        s.addText(
          bullets.map(b => ({ text: b, options: { bullet: { code: '2022' }, breakLine: true } })),
          {
            x: 0.85, y: 1.55, w: W - 1.7, h: H - 2.2,
            fontSize: 16, color: theme.fg, lineSpacingMultiple: 1.35, valign: 'top',
          },
        );
      }
    }

    if (slide.notes && slide.notes.trim()) {
      s.addNotes(slide.notes.trim());
    }
  }

  const out = await pptx.write({ outputType: 'nodebuffer' } as Parameters<PptxGenJS['write']>[0]);
  if (Buffer.isBuffer(out)) return out;
  if (out instanceof ArrayBuffer) return Buffer.from(out);
  if (out instanceof Uint8Array) return Buffer.from(out);
  return Buffer.from(String(out), 'binary');
}
