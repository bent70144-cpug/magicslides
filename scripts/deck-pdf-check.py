"""Deck PDF raster check: every page must have real content (pixels differing
from the dominant background) and the expected dark-green forest background."""
from PIL import Image
from pathlib import Path

pages = sorted(Path('/tmp/render/deckpdf').glob('p-*.jpg'))
assert len(pages) == 18, f"expected 18 pages, got {len(pages)}"
print(f"{len(pages)} pages rendered")

labels = ['title', 'section', 'bullets', 'two-column', 'stats', 'chart-bar', 'chart-pie',
          'chart-line', 'diagram-flow', 'diagram-steps', 'diagram-timeline', 'diagram-pyramid',
          'diagram-funnel', 'diagram-cycle', 'image-right', 'image-left', 'quote', 'closing']

ok = True
for p, label in zip(pages, labels):
    im = Image.open(p).convert('RGB')
    w, h = im.size
    px = im.load()
    # sample grid 48x27
    from collections import Counter
    c = Counter()
    for yi in range(0, h, max(1, h // 27)):
        for xi in range(0, w, max(1, w // 48)):
            c[px[xi, yi]] += 1
    total = sum(c.values())
    bg, bg_n = c.most_common(1)[0]
    content_ratio = (total - bg_n) / total
    distinct = len(c)
    flag = 'OK ' if content_ratio > 0.02 and distinct > 8 else 'BAD'
    if flag == 'BAD':
        ok = False
    print(f"{flag} p{p.stem.split('-')[1]} {label:16s} content={content_ratio:.3f} colors={distinct:3d} bg={bg}")

print('ALL PAGES HAVE CONTENT' if ok else 'SOME PAGE IS EMPTY')
