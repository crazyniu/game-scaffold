"""Batch-2 caption pictures in several typographic looks (PIL), so the videos don't all look alike.
python3 caps2.py <out_dir>   -> <out_dir>/<game>/<name>.png (transparent, cropped)"""
import json, sys, math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter
F = Path(__file__).parent / 'fonts'
def font(name, size, var=None):
    f = ImageFont.truetype(str(F / name), size)
    if var: f.set_variation_by_name(var)
    return f
def lines_size(d, lines, f, sp):
    ws = [d.textbbox((0, 0), l, font=f)[2] for l in lines]
    asc, desc = f.getmetrics(); lh = asc + desc
    return ws, lh, lh * len(lines) + sp * (len(lines) - 1)
def crop(im, pad=8):
    bb = im.getbbox(); x0, y0, x1, y1 = bb
    return im.crop((max(0, x0 - pad), max(0, y0 - pad), min(im.width, x1 + pad), min(im.height, y1 + pad)))
def stroked(lines, f, fill, stroke, sw, sp=6, shadow=None, W=1400):
    im = Image.new('RGBA', (W, 900), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    ws, lh, H = lines_size(d, lines, f, sp); y = (900 - H) // 2
    if shadow:
        sh = Image.new('RGBA', im.size, (0, 0, 0, 0)); sd = ImageDraw.Draw(sh); yy = y
        for l, w in zip(lines, ws):
            sd.text(((W - w) // 2 + shadow[0], yy + shadow[1]), l, font=f, fill=shadow[2], stroke_width=sw, stroke_fill=shadow[2]); yy += lh + sp
        im = Image.alpha_composite(im, sh.filter(ImageFilter.GaussianBlur(shadow[3]))); d = ImageDraw.Draw(im)
    for l, w in zip(lines, ws):
        d.text(((W - w) // 2, y), l, font=f, fill=fill, stroke_width=sw, stroke_fill=stroke); y += lh + sp
    return crop(im)
def boxed(lines, f, fg, bg, pad=(44, 26), r=36, border=None, shadow=True, tilt=0, sp=4):
    tmp = Image.new('RGBA', (10, 10)); d = ImageDraw.Draw(tmp)
    ws, lh, H = lines_size(d, lines, f, sp); W = max(ws) + 2 * pad[0]; Hh = H + 2 * pad[1]
    im = Image.new('RGBA', (W + 80, Hh + 80), (0, 0, 0, 0))
    if shadow:
        sh = Image.new('RGBA', im.size, (0, 0, 0, 0)); ImageDraw.Draw(sh).rounded_rectangle((40, 50, 40 + W, 50 + Hh), r, fill=(0, 0, 0, 110))
        im = Image.alpha_composite(im, sh.filter(ImageFilter.GaussianBlur(12)))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((40, 40, 40 + W, 40 + Hh), r, fill=bg, outline=border[0] if border else None, width=border[1] if border else 0)
    y = 40 + pad[1] - 4
    for l, w in zip(lines, ws):
        d.text((40 + (W - w) // 2, y), l, font=f, fill=fg); y += lh + sp
    if tilt: im = im.rotate(tilt, resample=Image.BICUBIC, expand=True)
    return crop(im)
def band(lines, f):  # subtitle band: white on translucent black
    return boxed(lines, f, (255, 255, 255, 255), (12, 12, 20, 190), pad=(40, 22), r=18, shadow=False)

STYLE = {
 # TikTok-native: heavy white, black outline
 'native': lambda t, c: stroked(t, font('Inter-Black.otf', 92), (255, 255, 255, 255), (10, 10, 10, 255), 11),
 # sticker card: navy on white, slight tilt
 'card': lambda t, c: boxed(t, font('lilita_one.ttf', 88), (28, 36, 72, 255), (255, 255, 255, 250), border=((28, 36, 72, 255), 6), tilt=-2),
 # power-ups: big yellow with dark stroke, tilted
 'power': lambda t, c: stroked(t, font('lilita_one.ttf', 122), (255, 214, 60, 255), (70, 24, 96, 255), 12, shadow=(0, 10, (0, 0, 0, 150), 6)).rotate(4, resample=Image.BICUBIC, expand=True),
 'power2': lambda t, c: stroked(t, font('lilita_one.ttf', 84), (255, 255, 255, 255), (70, 24, 96, 255), 10, shadow=(0, 8, (0, 0, 0, 140), 6)),
 # teaser: subtitle band
 'teaser': lambda t, c: band(t, font('Inter-Black.otf', 70)),
 # ladder: level badge in the game's colour
 'ladder': lambda t, c: boxed(t, font('lilita_one.ttf', 96), (255, 255, 255, 255), c, pad=(56, 18), r=60, border=((255, 255, 255, 255), 8)),
 'ladder_cap': lambda t, c: stroked(t, font('lilita_one.ttf', 96), (255, 255, 255, 255), c, 12, shadow=(0, 8, (0, 0, 0, 120), 6)),
 # chill: soft rounded white with a soft shadow
 'chill': lambda t, c: stroked(t, font('nunito.ttf', 90, 'ExtraBold'), (255, 255, 255, 255), (40, 52, 70, 200), 5, shadow=(0, 5, (0, 0, 0, 170), 9)),
 # challenge: red-orange with white outline
 'challenge': lambda t, c: stroked(t, font('lilita_one.ttf', 104), (255, 92, 60, 255), (255, 255, 255, 255), 11, shadow=(0, 8, (0, 0, 0, 140), 6)),
 # looks (skins): pink rounded sticker
 'looks': lambda t, c: boxed(t, font('lilita_one.ttf', 90), (255, 255, 255, 255), (255, 112, 166, 255), pad=(50, 24), r=48, border=((255, 255, 255, 255), 7), tilt=3),
}
if __name__ == '__main__':
    out = Path(sys.argv[1]); spec = json.loads((Path(__file__).parent / 'caps2.json').read_text())
    for g, items in spec.items():
        col = tuple(items.pop('_color')) + (255,)
        (out / g).mkdir(parents=True, exist_ok=True)
        for name, (style, text) in items.items():
            im = STYLE[style](text.split('|'), col)
            if im.width > 1000: im = im.resize((1000, round(im.height * 1000 / im.width)), Image.LANCZOS)
            im.save(out / g / f'{name}.png')
    print('ok')
