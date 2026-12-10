"""成就、排行榜在 Play 游戏服务、Game Center 后台用的图标（docs/10 第 5.4 节）：每个成就、2 个榜各一张 512×512，不透明。
（从 Animal Out 搬来；store/achievements/、store/leaderboards/ 里现在是 Animal Out 的图当占位，每款游戏让 Codex 出自己的主体小图再跑一遍。）

主体是 Codex 出的 7 样黏土小图（art/raw/ach-icons/，gen.sh；不进仓库），这里给每个成就配底色、档位和数字：
过关数、放走只数按铜、银、金（、紫）分档，主体下面一块小牌写数字；别的成就各一种底色。
两个商店都会把图裁成圆的或圆角的，所以主体和数字牌都放在中间的圆里。

两个榜用同一批小图里的两样，不带数字牌：通关榜是小旗（金底），周榜另挑一样（蓝底）。

用法：python3 -P tools/store/achievements.py   → store/achievements/<成就编号>.png、store/leaderboards/<榜的编号>.png
"""
import math
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / 'art/raw/ach-icons'
OUT = ROOT / 'store/achievements'
OUT_BOARDS = ROOT / 'store/leaderboards'
FONT = ROOT / 'art/raw/fonts/LilitaOne-Regular.ttf'
S = 1024  # 先按 1024 画，最后缩到 512

# 档位的底色：(中间, 边上)
BRONZE = ('#E8A26A', '#B4683A')
SILVER = ('#D5DEEA', '#8C9BB3')
GOLD = ('#FFD96A', '#E79A1E')
PURPLE = ('#B79CFF', '#6E4FD6')
TEAL = ('#7FE3D0', '#23A892')
INDIGO = ('#8D97FF', '#4650D8')
PINK = ('#FFB1C8', '#E8608F')
GREEN = ('#A6E27A', '#4FA935')
SKY = ('#8FD0FF', '#3A8FE0')

# 成就编号 → (主体, 底色, 小牌上的数字或 None)
ICONS = {
    'level_10': ('level_1', BRONZE, '10'),
    'level_50': ('level_1', SILVER, '50'),
    'level_100': ('level_1', GOLD, '100'),
    'clear_500': ('herd_2', BRONZE, '500'),
    'clear_5000': ('herd_2', SILVER, '5K'),
    'clean_win': ('clean_2', TEAL, None),
    'combo_20': ('combo_2', INDIGO, 'x20'),
    'collect_10': ('skins_2', PINK, None),
    'signin_7': ('signin_2', GREEN, None),
    'first_tool': ('tool_1', SKY, None),
}

# 榜的编号 → (主体, 底色)
BOARDS = {
    'level': ('level_1', GOLD),
    'week': ('herd_2', SKY),
}


def rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def background(inner, outer):
    """从中间往外由浅到深的底，上面一圈很淡的光芒"""
    a, b = rgb(inner), rgb(outer)
    grad = Image.radial_gradient('L').resize((S * 3 // 2, S * 3 // 2)).crop((S // 4, S // 4, S // 4 + S, S // 4 + S))
    bg = Image.composite(Image.new('RGB', (S, S), b), Image.new('RGB', (S, S), a), grad)
    rays = Image.new('L', (S, S), 0)
    d = ImageDraw.Draw(rays)
    n = 12
    for i in range(n):
        t0 = 2 * math.pi * i / n - math.pi / 2
        t1 = t0 + math.pi / n
        d.polygon([(S / 2, S / 2), (S / 2 + S * math.cos(t0), S / 2 + S * math.sin(t0)), (S / 2 + S * math.cos(t1), S / 2 + S * math.sin(t1))], fill=34)
    rays = rays.filter(ImageFilter.GaussianBlur(3))
    return Image.composite(Image.new('RGB', (S, S), (255, 255, 255)), bg, rays)


def trimmed(path):
    im = Image.open(path).convert('RGBA')
    box = im.getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox()
    return im.crop(box)


def shadow_of(im, blur, alpha):
    a = im.getchannel('A').filter(ImageFilter.GaussianBlur(blur)).point(lambda v: int(v * alpha))
    sh = Image.new('RGBA', im.size, (40, 24, 8, 0))
    sh.putalpha(a)
    return sh


def plate(text, dark):
    """主体下面写数字的小牌：白底、深褐色的边，字是这一档的深色"""
    font = ImageFont.truetype(str(FONT), 150)
    w = int(font.getlength(text)) + 130
    h = 196
    im = Image.new('RGBA', (w + 24, h + 24), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((4, 4, w + 20, h + 20), radius=(h + 16) // 2, fill=(92, 52, 22, 255))
    d.rounded_rectangle((16, 16, w + 8, h + 8), radius=(h - 8) // 2, fill=(255, 250, 238, 255))
    d.text(((w + 24) / 2, (h + 24) / 2 - 6), text, font=font, fill=dark + (255,), anchor='mm')
    return im


def icon(subject, colors, text):
    out = background(*colors).convert('RGBA')
    sub = trimmed(RAW / f'{subject}.png')
    box = 560 if text else 640
    k = min(box / sub.width, box / sub.height)
    sub = sub.resize((round(sub.width * k), round(sub.height * k)), Image.LANCZOS)
    cy = S // 2 - (70 if text else 0)
    x, y = (S - sub.width) // 2, cy - sub.height // 2
    pad = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    pad.paste(sub, (x, y), sub)
    sh = ImageChops.offset(shadow_of(pad, 18, 0.45), 0, 22)
    out = Image.alpha_composite(out, sh)
    out = Image.alpha_composite(out, pad)
    if text:
        dark = tuple(int(c * 0.62) for c in rgb(colors[1]))
        p = plate(text, dark)
        layer = Image.new('RGBA', (S, S), (0, 0, 0, 0))
        layer.paste(p, ((S - p.width) // 2, 716), p)
        out = Image.alpha_composite(out, ImageChops.offset(shadow_of(layer, 10, 0.4), 0, 10))
        out = Image.alpha_composite(out, layer)
    return out.convert('RGB').resize((512, 512), Image.LANCZOS)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for aid, (subject, colors, text) in ICONS.items():
        icon(subject, colors, text).save(OUT / f'{aid}.png', optimize=True)
        print('✓', aid)
    OUT_BOARDS.mkdir(parents=True, exist_ok=True)
    for bid, (subject, colors) in BOARDS.items():
        icon(subject, colors, None).save(OUT_BOARDS / f'{bid}.png', optimize=True)
        print('✓', bid)
    if len(sys.argv) > 1:  # 给一个路径就再拼一张总览（自己看用，不进仓库）
        ids = list(ICONS)
        sheet = Image.new('RGB', (512 * 6 // 2, 512 * 2 // 2 * 1), (30, 30, 30))
        for i, aid in enumerate(ids):
            im = Image.open(OUT / f'{aid}.png').resize((256, 256), Image.LANCZOS)
            # 商店里是圆的：总览也按圆裁，看有没有东西被切到
            m = Image.new('L', (256, 256), 0)
            ImageDraw.Draw(m).ellipse((0, 0, 255, 255), fill=255)
            sheet.paste(im, ((i % 6) * 256, (i // 6) * 256), m)
        sheet.save(sys.argv[1], quality=90)


if __name__ == '__main__':
    main()
