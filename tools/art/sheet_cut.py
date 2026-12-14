#!/usr/bin/env python3
"""Cut a Codex sprite sheet on plain white into separate transparent pictures (docs/03 §6).

  sheet_cut.py <sheet.png> <rows> <cols> <out pattern with {i}> <w> <h> [--only 0,3,5] [--names a,b,c] [--pad 3]

Each grid cell: the white touching the cell's border becomes transparent (soft edge), white inside the piece stays;
the piece is cropped to its bounds and fitted, centred, into w x h.
"""
import argparse
import numpy as np
from PIL import Image, ImageDraw

ap = argparse.ArgumentParser()
ap.add_argument('sheet'); ap.add_argument('rows', type=int); ap.add_argument('cols', type=int)
ap.add_argument('out'); ap.add_argument('w', type=int); ap.add_argument('h', type=int)
ap.add_argument('--only', default=''); ap.add_argument('--names', default=''); ap.add_argument('--pad', type=int, default=3)
ap.add_argument('--bottom', action='store_true', help='align to the bottom instead of the centre')
a = ap.parse_args()

src = np.asarray(Image.open(a.sheet).convert('RGB')).astype(int)
H, W = src.shape[:2]
ch, cw = H / a.rows, W / a.cols
only = [int(x) for x in a.only.split(',')] if a.only else list(range(a.rows * a.cols))
names = a.names.split(',') if a.names else None
for n, i in enumerate(only):
    r, k = divmod(i, a.cols)
    cell = src[int(r * ch):int((r + 1) * ch), int(k * cw):int((k + 1) * cw)]
    d = 255 - cell.min(axis=2)
    m = Image.fromarray(np.where(d < 28, 255, 0).astype(np.uint8), 'L').copy()
    for x in range(0, m.width, 8):
        for y in (0, m.height - 1):
            if m.getpixel((x, y)) == 255: ImageDraw.floodfill(m, (x, y), 128)
    for y in range(0, m.height, 8):
        for x in (0, m.width - 1):
            if m.getpixel((x, y)) == 255: ImageDraw.floodfill(m, (x, y), 128)
    outside = np.array(m) == 128
    alpha = np.where(outside, np.clip((d - 6) * 255 / 22, 0, 255), 255).astype(np.uint8)
    p = Image.fromarray(np.dstack([cell.astype(np.uint8), alpha]), 'RGBA')
    p = p.crop(Image.fromarray(np.where(alpha > 40, 255, 0).astype(np.uint8)).getbbox())
    s = min((a.w - 2 * a.pad) / p.width, (a.h - 2 * a.pad) / p.height)
    p = p.resize((max(1, round(p.width * s)), max(1, round(p.height * s))), Image.LANCZOS)
    o = Image.new('RGBA', (a.w, a.h), (0, 0, 0, 0))
    y = a.h - a.pad - p.height if a.bottom else (a.h - p.height) // 2
    o.paste(p, ((a.w - p.width) // 2, y), p)
    o.save(a.out.format(i=names[n] if names else i))
