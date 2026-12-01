import ZAI from 'z-ai-web-dev-sdk';
import sharp from 'sharp';

// Server-side slide image generation via z-ai-web-dev-sdk.
// Images are converted to compressed JPEG data-urls so decks stay lightweight
// and export cleanly to PPTX.

const STYLE_SUFFIX =
  'professional presentation visual, clean modern composition, cinematic lighting, no text, high quality, detailed';

export async function generateSlideImage(prompt: string): Promise<string> {
  const zai = await ZAI.create();
  const res = await zai.images.generations.create({
    prompt: `${prompt.trim()}, ${STYLE_SUFFIX}`,
    size: '1152x864',
  });

  const b64 = res.data?.[0]?.base64;
  if (!b64) throw new Error('Image generation returned no data');

  const png = Buffer.from(b64, 'base64');
  const jpg = await sharp(png).jpeg({ quality: 82 }).toBuffer();
  return `data:image/jpeg;base64,${jpg.toString('base64')}`;
}

/** Auto-generate images for the first N image slides of a deck (failures skipped). */
export async function fillSlideImages(
  slides: { image?: { prompt: string; dataUrl?: string } }[],
  limit = 3,
): Promise<void> {
  const targets = slides
    .map((s, i) => ({ i, prompt: s.image?.prompt ?? '' }))
    .filter(t => t.prompt.trim().length >= 3 && !slides[t.i].image?.dataUrl)
    .slice(0, limit);

  await Promise.all(targets.map(async t => {
    try {
      const dataUrl = await generateSlideImage(t.prompt);
      slides[t.i].image = { prompt: t.prompt, dataUrl };
    } catch (err) {
      console.error('[fillSlideImages] failed for slide', t.i, err);
    }
  }));
}
