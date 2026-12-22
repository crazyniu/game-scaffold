#!/usr/bin/env python3
"""Cut one picture out of a flat magenta (#FF00FF) ground, with clean edges (docs/03 §6): the hero, icons with holes, purple things.

  key_cut.py <in.png> <out.png> [--box x0,y0,x1,y1] [--purple] [--fit w,h] [--pad 0.03]

--box     only this part of the sheet (pixels)
--purple  the piece itself is purple or pink: key only what is close to pure magenta
--fit     scaled into w x h, centred; without it the picture is only cropped to its bounds
The colour of the edge pixels is taken from the piece beside them, so that no pink rim stays.
"""
import argparse

import numpy as np
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument('src'); ap.add_argument('out')
ap.add_argument('--box', default=''); ap.add_argument('--purple', action='store_true')
ap.add_argument('--fit', default=''); ap.add_argument('--pad', type=float, default=0.03)
a = ap.parse_args()

im = Image.open(a.src).convert('RGB')
if a.box:
    im = im.crop(tuple(int(v) for v in a.box.split(',')))
c = np.asarray(im).astype(np.float64)
key = np.clip((np.minimum(c[..., 0], c[..., 2]) - c[..., 1]) / 255, 0, 1)   # 1 = pure magenta
lo, hi = (0.42, 0.85) if a.purple else (0.10, 0.80)
alpha = 1 - np.clip((key - lo) / (hi - lo), 0, 1)


def grow(m: np.ndarray) -> np.ndarray:
    out = m.copy()
    for ax in (0, 1):
        for d in (1, -1):
            out |= np.roll(m, d, ax)
    return out


# Edge band: everything within 4 pixels of a pixel that is not solid; its colour spreads out from the piece
band = alpha < 1
for _ in range(4):
    band = grow(band)
known = ~band
col = np.where(known[..., None], c, 0)
for _ in range(12):
    if known.all():
        break
    s, n = np.zeros_like(col), np.zeros(known.shape)
    for ax in (0, 1):
        for d in (1, -1):
            k = np.roll(known, d, ax)
            s += np.roll(col, d, ax) * k[..., None]
            n += k
    new = ~known & (n > 0)
    col[new] = s[new] / n[new][:, None]
    known |= new
# Inside the band the piece keeps its own colour where it is solid and not tinted by the ground
keep = (alpha >= 1) & (key < lo * 0.5)
col = np.where(keep[..., None], c, col)
res = Image.fromarray(np.dstack([col, alpha * 255]).round().clip(0, 255).astype(np.uint8), 'RGBA')
res = res.crop(res.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox())
if a.fit:
    w, h = (int(v) for v in a.fit.split(','))
    k = min(w * (1 - 2 * a.pad) / res.width, h * (1 - 2 * a.pad) / res.height)
    res = res.resize((round(res.width * k), round(res.height * k)), Image.LANCZOS)
    sheet = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    sheet.alpha_composite(res, ((w - res.width) // 2, (h - res.height) // 2))
    res = sheet
res.save(a.out)
print(a.out, res.size)
