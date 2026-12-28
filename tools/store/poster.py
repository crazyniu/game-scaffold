#!/usr/bin/env python3
"""Store pictures put together from two drawings (docs/13 section 2.1): the text-free scene (store/scenes/<scene>.jpg) and the headline.

    python3 tools/store/poster.py <out.jpg> [lang...]     one check picture: every position of these languages (default all), App Store shape

The headlines are drawn too, never set in a font: up to three per sheet on a transparent ground (store/headlines/<lang>_a.png = positions 1-3,
_b.png = 4-6; briefs: tools/store/headlines.py). So the scene and every number in it is the same in all languages, the headline has the same
place and size in the whole set, and a language costs two drawings instead of six. tools/store/export.py calls poster() for every store size.
store/poster.json says where the sky of each scene ends; what a taller picture needs more is sky added at the top. Needs Pillow and numpy."""
import json
import sys
from functools import lru_cache
from pathlib import Path

try:
    import numpy as np
    from PIL import Image, ImageFilter
except ImportError as e:
    raise SystemExit(f'tools/store/poster.py: {e} (python3 -m pip install numpy pillow)')

sys.path.insert(0, str(Path(__file__).resolve().parent))
from headlines import HEADLINES, REPO, ready, rows, sheets  # noqa: E402

SCENES = REPO / 'store/scenes'
# Share of the width a headline may take
WIDE = 0.88
# Where the headline begins, share of the picture's height: phones' camera and status bar in the App Store's tall picture, nothing on Google Play
BEGIN_TALL, BEGIN_SHORT = 0.092, 0.035
# Between headline and scene, share of the width
GAP = 0.03


def place(scene: str) -> dict:
    p = json.loads((REPO / 'store/poster.json').read_text(encoding='utf-8')).get(scene)
    if not p:
        raise SystemExit(f'store/poster.json says nothing about {scene}: where its sky ends (sky, top, foot)')
    return p


@lru_cache(maxsize=None)
def calm(scene: str) -> np.ndarray:
    """The scene with nothing but sky where the headline goes"""
    a = np.asarray(Image.open(SCENES / f'{scene}.jpg').convert('RGB'), np.float32).copy()
    end = round(place(scene)['sky'] * len(a))
    sky = np.median(a[:end], axis=1)
    k = np.ones(25) / 25
    sky = np.stack([np.convolve(np.pad(sky[:, c], 12, 'edge'), k, 'valid') for c in range(3)], 1)
    fade = np.clip((end - np.arange(end)) / 14, 0, 1)[:, None, None]
    a[:end] += (sky[:, None] - a[:end]) * fade
    return a


@lru_cache(maxsize=None)
def headlines(lang: str) -> dict:
    """The language's headlines by position, each cut to its letters"""
    out = {}
    for part, some in sheets(rows()):
        im = Image.open(HEADLINES / f'{lang}_{part}.png').convert('RGBA')
        solid = np.flatnonzero((np.asarray(im.getchannel('A')) > 40).sum(1) > 0)
        # The widest free stripes between the first and the last letter part the headlines
        want = len(some) - 1
        gaps = sorted(((b - a, a, b) for a, b in zip(solid, solid[1:]) if b - a > 1), reverse=True)[:want]
        if len(gaps) < want:
            raise SystemExit(f'store/headlines/{lang}_{part}.png: {len(some)} headlines with free space between them expected')
        cuts = sorted((a + b) // 2 for _, a, b in gaps)
        for r, top, bottom in zip(some, [0, *cuts], [*cuts, im.height]):
            piece = im.crop((0, top, im.width, bottom))
            out[int(r['pos'])] = piece.crop(piece.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox())
    return out


def poster(scene: str, pos: int, lang: str, w: int, h: int) -> Image.Image:
    a, p = calm(scene), place(scene)
    sh, sw = a.shape[:2]
    tall = round(sw * h / w)
    # The window over the scene: down to its end, on a short picture only as far as needed; above it goes on as sky
    last = sh if tall > sh else min(sh, round(p['foot'] * sh) + round(0.012 * sh))
    first = last - tall
    top = round(p['top'] * sh) - first
    if first < 0:
        step = (a[:160].mean((0, 1)) - a[160:320].mean((0, 1))) / 160 if round(p['sky'] * sh) >= 320 else np.zeros(3)
        more = a[:1].mean(1)[:, None] + step * np.arange(-first, 0, -1)[:, None, None] * 0.6
        a = np.concatenate([np.repeat(np.clip(more, 0, 255), sw, 1), a])
    else:
        a = a[first:last]
    im = Image.fromarray(np.clip(a[:tall] + 0.5, 0, 255).astype(np.uint8)).resize((w, h), Image.LANCZOS)
    im = im.filter(ImageFilter.UnsharpMask(radius=1.4, percent=60, threshold=2))
    begin = (BEGIN_TALL if h / w > 1.9 else BEGIN_SHORT) * h
    room = top * w / sw - GAP * w - begin
    if room <= 0:
        raise SystemExit(f'{scene}: no sky for a headline in {w}x{h} (store/poster.json: top {p["top"]}, foot {p["foot"]})')
    all_ = headlines(lang)
    # One letter size for the whole set, only a headline too high for its sky is a little smaller
    x = all_[pos]
    k = min(*(WIDE * w / y.width for y in all_.values()), room / x.height)
    x = x.resize((round(x.width * k), round(x.height * k)), Image.LANCZOS)
    im.paste(x, ((w - x.width) // 2, round(begin + min(0.5 * (room - x.height), 0.02 * h))), x)
    return im


def main() -> None:
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    all_ = rows()
    langs = sys.argv[2:] or [c for c in (all_[0] if all_ else {}) if c not in ('pos', 'scene') and ready(c)]
    if not langs:
        raise SystemExit('no language has all its sheets in store/headlines/ yet (tools/store/headlines.py)')
    w, h = 300, 652
    o = Image.new('RGB', (len(all_) * (w + 8), len(langs) * (h + 8)), 'white')
    for j, lang in enumerate(langs):
        for i, r in enumerate(all_):
            o.paste(poster(r['scene'], int(r['pos']), lang, w * 2, h * 2).resize((w, h), Image.LANCZOS), (i * (w + 8), j * (h + 8)))
    o.save(sys.argv[1], quality=90)


if __name__ == '__main__':
    main()
