"""Check sheets for the exported store screenshots (owner 2026-12-20: Slide Out went live on Google Play with every
headline cut; nobody had looked at the Google Play size in every language).

Usage: python3 tools/store/sheet.py [store ...]   (default: google_play app_store_6.3)
Reads store/images/<store>/<lang>/<n>.jpg (from tools/store/export.py) and writes store/images/<store>/_sheet.jpg:
one row per language, one column per position, labelled. Open each sheet and look at every picture: the headline is
complete with a margin at the top, the thing it talks about is in view, nothing important is cut at the bottom.
Not committed (store/images/ is local). Needs Pillow; on a Mac without it, re-runs under /usr/bin/python3."""
import subprocess
import sys
from pathlib import Path

try:
    from PIL import Image, ImageDraw
except ImportError:
    import os
    py = '/usr/bin/python3'
    if os.path.exists(py) and os.path.realpath(sys.executable) != os.path.realpath(py) \
            and subprocess.run([py, '-c', 'import PIL'], capture_output=True).returncode == 0:
        os.execv(py, [py, *sys.argv])
    raise SystemExit('tools/store/sheet.py needs Pillow (python3 -m pip install pillow)')

OUT = Path(__file__).resolve().parents[2] / 'store/images'
TILE_W = 180
LABEL_W = 70


def sheet(store: str) -> Path:
    root = OUT / store
    langs = sorted(p for p in root.iterdir() if p.is_dir() and any(p.glob('[0-9]*.jpg')))
    if not langs:
        raise SystemExit(f'no exported pictures in {root}: run python3 tools/store/export.py first')
    cols = max(int(f.stem) for d in langs for f in d.glob('[0-9]*.jpg'))
    sample = next(langs[0].glob('[0-9]*.jpg'))
    with Image.open(sample) as im:
        tile_h = round(TILE_W * im.height / im.width)
    gap = 8
    W = Image.new('RGB', (LABEL_W + cols * (TILE_W + gap), len(langs) * (tile_h + gap) + 24), 'white')
    d = ImageDraw.Draw(W)
    for c in range(cols):
        d.text((LABEL_W + c * (TILE_W + gap) + 4, 4), str(c + 1), fill='black')
    for r, lang in enumerate(langs):
        y = 24 + r * (tile_h + gap)
        d.text((4, y + 4), lang.name, fill='black')
        for c in range(cols):
            f = lang / f'{c + 1}.jpg'
            x = LABEL_W + c * (TILE_W + gap)
            if f.exists():
                with Image.open(f) as im:
                    W.paste(im.convert('RGB').resize((TILE_W, tile_h)), (x, y))
            else:
                d.rectangle((x, y, x + TILE_W, y + tile_h), outline='red')
                d.text((x + 4, y + 4), 'missing', fill='red')
    dst = root / '_sheet.jpg'
    W.save(dst, quality=88)
    return dst


if __name__ == '__main__':
    for store in sys.argv[1:] or ['google_play', 'app_store_6.3']:
        print(sheet(store))
