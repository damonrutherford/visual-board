"""Makes 24 sample images with known text. Handwriting here is a handwriting-style FONT,
which is neater and more regular than real writing, so those scores are a best case."""
import json, random, sys
from pathlib import Path
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont

out, hand = Path(sys.argv[1]), Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
fonts = Path(__file__).parent.parent / 'public/fonts'
PRINT, HANDS = fonts / 'SourceSans3.ttf', [hand / 'Caveat.ttf', hand / 'Reenie.ttf', hand / 'Homemade.ttf']
NOTES = [
    ['Website', 'Design', '[ ] Review homepage', 'Outreach', 'Which clinics first?'],
    ['Launch plan', '- Book the venue by 14 March', '- Confirm three speakers', 'Budget is 2,450 pounds', 'Who signs it off?'],
    ['Team meeting', 'Decision: move to weekly demos', '1. Update the calendar', '2. Tell the design group', 'Risk: holiday cover in August'],
    ['Customer feedback', 'Search is slow on large boards', 'Export keeps losing bullets', 'Ask Priya about invoices', 'Follow up on Thursday'],
]
manifest = []

def draw(lines, font, size=54, wh=(1400, 900), xy=(90, 80), img=None, step=2.0):
    img = img or Image.new('RGB', wh, (250, 250, 247)); d = ImageDraw.Draw(img); f = ImageFont.truetype(str(font), size)
    boxes = []
    for i, t in enumerate(lines):
        p = (xy[0] + (0 if i == 0 else 50), xy[1] + int(i * size * step)); d.text(p, t, font=f, fill=(35, 40, 70)); boxes.append(d.textbbox(p, t, font=f))
    return img, boxes

def save(kind, n, img, lines):
    name = f'{kind}-{n + 1}.jpg'; img.save(out / name, quality=88); manifest.append({'file': name, 'kind': kind, 'lines': lines})

for n, note in enumerate(NOTES):
    f = HANDS[n % 3]; big = 84 if f.name != 'Homemade.ttf' else 50; step = 1.7 if big == 84 else 2.8
    save('print', n, draw(note, PRINT)[0], note)
    img = draw(note, f, big, step=step)[0]; save('handwriting-font', n, img, note)
    a = np.array(draw(note, PRINT)[0]); h, w = a.shape[:2]
    src = np.float32([[0, 0], [w, 0], [w, h], [0, h]]); k = 1 if n % 2 else -1
    dst = np.float32([[90, 60 + 50 * k], [w - 40, 60 - 50 * k + 40], [w - 130, h - 40], [30, h - 90]])
    save('skew', n, Image.fromarray(cv2.warpPerspective(a, cv2.getPerspectiveTransform(src, dst), (w, h), borderValue=(120, 110, 100))), note)
    a = np.array(draw(note, PRINT)[0]).astype(np.float32); y, x = np.mgrid[0:h, 0:w]
    g = np.exp(-(((x - 420 - 90 * n) / 260) ** 2 + ((y - 400) / 170) ** 2)) * 235
    save('glare', n, Image.fromarray(np.clip(a * 0.8 + g[..., None], 0, 255).astype(np.uint8)), note)
    img, boxes = draw(note, PRINT); d = ImageDraw.Draw(img); b = boxes[2]; m = (b[1] + b[3]) // 2 + 4
    d.line([(b[0] - 8, m + 4), ((b[0] + b[2]) // 2, m - 5), (b[2] + 8, m + 2)], fill=(35, 40, 70), width=6)
    save('crossed-out', n, img, [l for i, l in enumerate(note) if i != 2])
    other = NOTES[(n + 1) % 4]; img, _ = draw(note, PRINT, 40, (1500, 900)); draw(other, PRINT, 40, xy=(790, 80), img=img)
    save('columns', n, img, note + other)
(out / 'manifest.json').write_text(json.dumps(manifest, indent=1)); print(len(manifest), 'images')
