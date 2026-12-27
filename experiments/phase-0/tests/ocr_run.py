"""Reads every sample with two free local engines and scores the result against the known text."""
import json, re, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from rapidocr_onnxruntime import RapidOCR

src = Path(sys.argv[1]); items = json.loads((src / 'manifest.json').read_text())
norm = lambda s: re.sub(r'\s+', ' ', s).strip()

def distance(a, b):
    row = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        prev, row[0] = row[0], i
        for j, y in enumerate(b, 1): prev, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, prev + (x != y))
    return row[-1]

def tess(f):
    r = subprocess.run(['tesseract', str(f), '-', '--psm', '3'], capture_output=True, text=True, check=True)
    return [norm(l) for l in r.stdout.splitlines() if norm(l)]

engine = RapidOCR()
def paddle(f):
    res, _ = engine(str(f))
    return [norm(r[1]) for r in sorted(res or [], key=lambda r: r[0][0][1])]

def score(want, got):
    """Match each true line to its closest recognised line, so reading order is judged separately."""
    left, edits, exact = list(got), 0, 0
    for w in want:
        best = min(left, key=lambda g: distance(w, g), default='')
        if distance(w, best) < len(w): left.remove(best); e = distance(w, best)
        else: e = len(w)
        edits += e; exact += e == 0
    pos = [got.index(w) for w in want if w in got]
    # Unwanted extra lines (such as crossed-out text) each cost one deletion.
    return dict(chars=sum(map(len, want)), edits=edits, lines=len(want), exact=exact, extra=len(left), orderKept=pos == sorted(pos))

def run(it):
    f = src / it['file']; out = []
    for name, fn in (('Tesseract', tess), ('PaddleOCR v3', paddle)):
        t = time.time(); got = fn(f); out.append(dict(engine=name, file=it['file'], kind=it['kind'], seconds=round(time.time() - t, 2), got=got, **score(it['lines'], got)))
    return out

rows = [r for it in items for r in run(it)]
summary = []
for e in ('Tesseract', 'PaddleOCR v3'):
    for k in dict.fromkeys(i['kind'] for i in items):
        g = [r for r in rows if r['engine'] == e and r['kind'] == k]; t = lambda f: sum(r[f] for r in g)
        summary.append(dict(engine=e, kind=k, images=len(g), wrongCharacters=f"{100 * t('edits') / t('chars'):.0f}%", perfectLines=f"{t('exact')}/{t('lines')}",
                            strayLines=t('extra'), readingOrderKept=f"{sum(r['orderKept'] for r in g)}/{len(g)}", correctionKeysVsTyping=f"{t('edits') + t('extra')}/{t('chars')}"))
for s in summary: print(*s.values(), sep=' | ')
Path(sys.argv[2]).write_text(json.dumps(dict(summary=summary, images=rows), indent=1))
