#!/usr/bin/env python3
"""Candy UI parts (docs/09 §2, owner 2026-12-12): bright glossy casual-game look.

Every UI frame is its own bitmap, all drawn by this one script with the same rules, so the kit stays one style:
- "cream" raised parts (popup buttons, keys): dark hairline, cream rim, dark inner hairline, light-to-dark face,
  thin light rim along the top of the face, darker same-hue bottom lip;
- "outlined" raised parts (price buttons on card strips): thick dark same-hue outline instead of the cream rim;
- boards (popups, panels): cream rim, gold rim, inner shade, flat vivid-blue face;
- recessed cells: shaded top edge, flat face (dark blue on boards, tan on cream cards).

Colours and proportions were measured from the owner's reference screenshots (2026-12-12).
Drawn at 4x and downsampled; output client/assets/resources/ui/skin/c_*.png (3x bitmaps, kit.RES).
Slice borders go into client/tools/art/slices_skin.json ([top, bottom, left, right]; plates use left/right only).
Usage: python3 tools/art/candy_skin.py [--sheet out.png]
"""
import json
import math
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

REPO = Path(__file__).resolve().parents[2]
OUT = REPO / 'client/assets/resources/ui/skin'
SLICES = REPO / 'client/tools/art/slices_skin.json'
SS = 4

CREAM = (255, 243, 225)
EDGE_BROWN = (120, 72, 52)
GOLD = (255, 228, 3)
GOLD_LOW = (255, 180, 0)
GOLD_EDGE = (214, 98, 10)
BOARD = (0, 78, 255)
INSET = (12, 52, 193)
INSET_EDGE = (8, 34, 146)
NAVY_LINE = (10, 14, 110)

# face top, face bottom, lip
BUTTONS = {
    'green': ((78, 230, 2), (4, 171, 2), (2, 102, 9)),
    'red': ((247, 72, 56), (198, 6, 5), (122, 8, 10)),
    'blue': ((40, 150, 255), (8, 86, 232), (6, 46, 160)),
    'orange': ((255, 160, 30), (240, 96, 4), (164, 52, 0)),
    'yellow': ((255, 222, 40), (255, 160, 0), (190, 98, 0)),
    'gray': ((200, 208, 220), (140, 152, 168), (92, 100, 116)),
    'purple': ((176, 108, 255), (118, 52, 228), (70, 24, 150)),
}


def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(len(a)))


def dark(c, k):
    return lerp(c, (0, 0, 0), k)


def light(c, k):
    return lerp(c, (255, 255, 255), k)


def mask_rr(W, H, box, r, corners=None):
    m = Image.new('L', (W, H), 0)
    ImageDraw.Draw(m).rounded_rectangle(box, max(0, r), fill=255, corners=corners)
    return m


def vgrad(W, H, top, bot, y0=0, y1=None):
    y1 = H if y1 is None else y1
    g = Image.new('RGBA', (1, H))
    for y in range(H):
        t = min(1, max(0, (y - y0) / max(1, y1 - y0)))
        g.putpixel((0, y), lerp(top, bot, t) + (255,))
    return g.resize((W, H))


def hgrad(W, H, stops):
    """Horizontal gradient through (t, colour) stops."""
    g = Image.new('RGBA', (W, 1))
    for x in range(W):
        t = x / max(1, W - 1)
        for (t0, c0), (t1, c1) in zip(stops, stops[1:]):
            if t0 <= t <= t1:
                g.putpixel((x, 0), lerp(c0, c1, (t - t0) / max(1e-6, t1 - t0)) + (255,))
                break
    return g.resize((W, H))


def paste(im, layer, mask):
    im.alpha_composite(Image.composite(layer, Image.new('RGBA', im.size, (0, 0, 0, 0)), mask))


def fill(im, color, mask):
    paste(im, Image.new('RGBA', im.size, tuple(color) + (255,)), mask)


def down(im, w, h):
    return im.resize((w, h), Image.LANCZOS)


def raised(w, h, top, bot, lip, radius=0.40, style='cream', lip_k=0.08, corners=None, unit=None):
    """Raised part. unit = the length the rim widths are fractions of (default h)."""
    W, H = w * SS, h * SS
    U = (unit or h) * SS
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    r = min(H, W) / 2 if radius >= 0.5 else U * radius
    lp = round(U * lip_k)

    def rr(i, bottom=0):
        return mask_rr(W, H, (i, i, W - 1 - i, H - 1 - i - bottom), r - i, corners)

    if style == 'cream':
        o = round(U * 0.012) + 2
        fill(im, EDGE_BROWN, rr(0))
        fill(im, CREAM, rr(o))
        i = o + round(U * 0.045)
        fill(im, dark(lip, 0.25), rr(i))
        i += round(U * 0.012) + 1
    else:
        fill(im, dark(lip, 0.15), rr(0))
        i = round(U * 0.035) + 2
    fill(im, lip, rr(i))
    face = rr(i, lp)
    paste(im, vgrad(W, H, top, bot, i, H - i - lp), face)
    # thin light rim along the top of the face, fading out downward
    rim = ImageChops.subtract(face, mask_rr(W, H, (i + round(U * 0.02), i + round(U * 0.035), W - 1 - i - round(U * 0.02), H - 1 - i - lp), r - i - round(U * 0.02), corners))
    hl = vgrad(W, H, light(top, 0.55), top, i, H * 0.6)
    paste(im, hl, rim)
    # soft gloss on the upper third
    g = Image.new('RGBA', (W, H), (255, 255, 255, 0))
    gy0, gy1 = i + round(U * 0.06), i + round((H - 2 * i - lp) * 0.42)
    for y in range(gy0, gy1):
        t = (y - gy0) / max(1, gy1 - gy0)
        g.paste((255, 255, 255, round(70 * (1 - t))), (0, y, W, y + 1))
    gm = mask_rr(W, H, (i + round(U * 0.08), gy0, W - 1 - i - round(U * 0.08), gy1), (gy1 - gy0) / 2)
    gl = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    gl.paste(g, (0, 0), gm)
    im.alpha_composite(gl)
    return down(im, w, h)


# Measured layer by layer from the owner's reference (2026-12-12, settings popup buttons): per hue
# (bevel top band, bevel sides, bottom lip, panel top, panel bottom, panel rim top, panel rim bottom)
BEVEL = {
    'green': ((168, 251, 0), (19, 157, 4), (0, 101, 4), (80, 231, 0), (5, 168, 0), (187, 251, 56), (26, 207, 18)),
    'red': ((240, 62, 56), (222, 48, 40), (144, 6, 0), (247, 66, 55), (199, 9, 6), (253, 135, 135), (216, 21, 18)),
    'blue': ((70, 182, 255), (10, 100, 228), (6, 48, 160), (52, 160, 255), (8, 92, 234), (160, 214, 255), (30, 124, 246)),
    'yellow': ((255, 240, 70), (238, 166, 0), (186, 96, 0), (255, 222, 40), (255, 164, 0), (255, 246, 160), (255, 192, 40)),
    'orange': ((255, 176, 50), (228, 100, 0), (160, 50, 0), (255, 150, 30), (240, 94, 4), (255, 206, 140), (250, 124, 24)),
    'gray': ((222, 228, 236), (148, 158, 174), (92, 100, 116), (206, 214, 226), (140, 152, 168), (240, 244, 250), (164, 174, 190)),
    'purple': ((196, 140, 255), (108, 50, 216), (68, 24, 146), (176, 108, 255), (118, 52, 228), (220, 186, 255), (138, 74, 240)),
}
RIM_CREAM = (252, 243, 240)
RIM_PINK = (247, 198, 173)
RIM_BROWN = (165, 88, 34)
RIM_TAN = (214, 159, 116)
RIM_DARK = (40, 50, 20)


def sdf_rr(W, H, box, r):
    """Signed distance (px, negative inside) to a rounded rectangle, for every pixel."""
    import numpy as np
    x0, y0, x1, y1 = box
    cx, cy, hw, hh = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2
    r = max(0.0, min(r, hw, hh))
    ys, xs = np.mgrid[0:H, 0:W].astype(np.float32)
    qx = np.abs(xs + 0.5 - cx) - (hw - r)
    qy = np.abs(ys + 0.5 - cy) - (hh - r)
    out = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r
    return out


def normal_up(W, H, box, r):
    """How much each pixel lies above (1) / beside (0) / below (-1) the rounded rectangle box (outward normal's up part)."""
    import numpy as np
    x0, y0, x1, y1 = box
    cx, cy, hw, hh = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2
    r = max(1.0, min(r, hw, hh))
    ys, xs = np.mgrid[0:H, 0:W].astype(np.float32)
    dx, dy = xs + 0.5 - cx, ys + 0.5 - cy
    nx = dx - np.clip(dx, -(hw - r), hw - r)
    ny = dy - np.clip(dy, -(hh - r), hh - r)
    ln = np.hypot(nx, ny)
    up = np.where(ln > 1e-3, -ny / np.maximum(ln, 1e-3), 0)
    return up


def by_normal(up, side, top, bot):
    """Colour per pixel: side colour turning to top colour above, bottom colour below."""
    import numpy as np
    s, t, b = (np.array(c, np.float32) for c in (side, top, bot))
    u = up[..., None]
    return np.where(u > 0, s + (t - s) * np.power(np.clip(u, 0, 1), 1.2), s + (b - s) * np.power(np.clip(-u, 0, 1), 0.8))


def bevel_part(w, h, color, style='cream', radius=0.34, unit=None):
    """Button / key in the reference's build: cream rim (brown base showing under it, a tan line and a dark hairline inside),
    then a bevel ring (bright top band, darker sides, thick dark bottom lip) around a raised panel with a thin light rim
    and a top-to-bottom gradient. style 'outlined' = dark outline instead of the cream rim (price buttons on card strips).
    Proportions are fractions of unit (default h); radius >= 0.5 = round."""
    import numpy as np
    W, H = w * SS, h * SS
    U = (unit or h) * SS
    top, side, lip, ptop, pbot, rtop, rbot = BEVEL[color]
    R = min(W, H) / 2 if radius >= 0.5 else U * radius
    img = np.zeros((H, W, 4), np.float32)

    def put(mask, rgb):
        img[mask, :3] = np.broadcast_to(np.asarray(rgb, np.float32), img.shape[:2] + (3,))[mask]
        img[mask, 3] = 255

    if style == 'cream':
        put(sdf_rr(W, H, (0, U * 0.03, W, H), R) < 0, RIM_BROWN)
        cream = sdf_rr(W, H, (0, 0, W, H - U * 0.028), R) < 0
        put(cream, RIM_CREAM)
        ys = np.mgrid[0:H, 0:W][0]
        put(cream & (ys > H - U * 0.028 - U * 0.03), RIM_PINK)
        iS, iB = U * 0.06, U * 0.085
        t1 = U * 0.035
        put(sdf_rr(W, H, (t1, t1, W - t1, H - iB + U * 0.008), R - t1) < 0, RIM_TAN)
        t2 = U * 0.052
        put(sdf_rr(W, H, (t2, t2, W - t2, H - iB + U * 0.008), R - t2) < 0, RIM_DARK)
    else:
        put(sdf_rr(W, H, (0, 0, W, H), R) < 0, dark(lip, 0.35))
        iS, iB = U * 0.02, U * 0.02
    body = (iS, iS, W - iS, H - iB)
    RB = max(R - iS, U * 0.05)
    bmask = sdf_rr(W, H, body, RB) < 0
    pan = (body[0] + U * 0.09, body[1] + U * 0.06, body[2] - U * 0.09, body[3] - U * 0.08)
    if radius >= 0.5:
        side_in = min(pan[2] - pan[0], pan[3] - pan[1])
        cx, cy = (pan[0] + pan[2]) / 2, (pan[1] + pan[3]) / 2
        pan = (cx - side_in / 2, cy - side_in / 2, cx + side_in / 2, cy + side_in / 2)
        RP = side_in / 2
    else:
        RP = max(RB - U * 0.04, U * 0.05)
    ring = by_normal(normal_up(W, H, pan, RP), side, top, lip)
    img[bmask, :3] = ring[bmask]
    img[bmask, 3] = 255
    pd = sdf_rr(W, H, pan, RP)
    pmask = pd < 0
    ys = np.mgrid[0:H, 0:W][0].astype(np.float32)
    t = np.clip((ys - pan[1]) / max(1.0, pan[3] - pan[1]), 0, 1)[..., None]
    face = np.array(ptop, np.float32) + (np.array(pbot, np.float32) - np.array(ptop, np.float32)) * t
    img[pmask, :3] = face[pmask]
    # thin light rim just inside the panel edge: bright on top, faint on the sides, lighter again at the bottom
    rim = pmask & (pd > -U * 0.022)
    mid = lerp(ptop, pbot, 0.5)
    rcol = by_normal(normal_up(W, H, pan, RP), light(mid, 0.14), rtop, rbot)
    img[rim, :3] = rcol[rim]
    out = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8), 'RGBA')
    return down(out, w, h)


def bevel_plate(h, color, style='cream'):
    cap = round(h * 0.62)
    return bevel_part(cap * 2 + 4, h, color, style), [0, 0, cap, cap]


def plate_part(h, top, bot, lip, radius=0.40, style='cream', cap=None):
    cap = cap or round(h * 0.62)
    w = cap * 2 + 4
    return raised(w, h, top, bot, lip, radius, style), [0, 0, cap, cap]


def board(s, r, face=BOARD, cream=18, gold=11):
    """Popup board: brown hairline, cream rim, brown hairline, gold rim, dark line, inner shade, flat face. Px at 3x."""
    W = H = s * SS
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    R = r * SS
    i = 0
    for color, t in ((EDGE_BROWN, 3), (CREAM, cream), ((170, 81, 19), 3), (GOLD, gold), ((110, 70, 60), 3)):
        fill(im, color, mask_rr(W, H, (i, i, W - 1 - i, H - 1 - i), R - i))
        i += t * SS
    fill(im, NAVY_LINE, mask_rr(W, H, (i, i, W - 1 - i, H - 1 - i), R - i))
    # inner shade: navy at the rim fading into the face over ~16 px
    steps = 16
    for k in range(1, steps + 1):
        c = lerp(NAVY_LINE, face, k / steps)
        j = i + k * SS
        fill(im, c, mask_rr(W, H, (j, j, W - 1 - j, H - 1 - j), R - j))
    return down(im, s, s), i // SS + steps + 8


def inset(w, h, r, face, edge, top_k=0.06):
    W, H, R = w * SS, h * SS, r * SS
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    fill(im, edge, mask_rr(W, H, (0, 0, W - 1, H - 1), R))
    t = round(top_k * min(W, H))
    paste(im, vgrad(W, H, dark(face, 0.12), face, t, H * 0.5), mask_rr(W, H, (round(SS * 1.5), t, W - 1 - round(SS * 1.5), H - 1 - SS), R - SS))
    return down(im, w, h)


def ribbon(w, h):
    """Title ribbon: flat top with small rounded corners, sides slanting in, big rounded bottom corners;
    gold rim (with orange outer line) along sides and bottom, navy line between blue and gold."""
    W, H = w * SS, h * SS
    s = H * 0.24        # how far the sides come in at the bottom
    rb = H * 0.30       # bottom corner radius
    rt = H * 0.10

    def shape(dx, dy_bot):
        """Trapezoid top part + rounded-rect bottom, merged and smoothed."""
        m = Image.new('L', (W, H), 0)
        d = ImageDraw.Draw(m)
        x0, x1, yb = dx, W - 1 - dx, H - 1 - dy_bot
        d.rounded_rectangle((x0, 0, x1, rt * 3), rt, fill=255)
        d.polygon([(x0, rt), (x1, rt), (x1 - s, yb - rb), (x0 + s, yb - rb)], fill=255)
        d.rounded_rectangle((x0 + s, yb - 2 * rb, x1 - s, yb), rb, fill=255)
        return m.filter(ImageFilter.GaussianBlur(H * 0.035)).point(lambda v: 255 if v > 127 else 0).filter(ImageFilter.GaussianBlur(SS * 0.5))

    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    fill(im, GOLD_EDGE, shape(0, 0))
    paste(im, vgrad(W, H, GOLD, GOLD_LOW, H * 0.5, H), shape(round(H * 0.035), round(H * 0.03)))
    fill(im, NAVY_LINE, shape(round(H * 0.075), round(H * 0.105)))
    face = shape(round(H * 0.09), round(H * 0.125))
    paste(im, vgrad(W, H, (34, 150, 248), (10, 58, 227), 0, H * 0.85), face)
    # top highlight line + soft gloss
    hl = mask_rr(W, H, (H * 0.2, H * 0.04, W - H * 0.2, H * 0.10), H * 0.03)
    fill(im, (110, 190, 255), ImageChops.multiply(hl, face))
    return down(im, w, h)


def close_key(s):
    """Red round close key with the X baked in (dark red outline around a cream X)."""
    S = s * SS
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.ellipse((0, 0, S - 1, S - 1), fill=(110, 8, 22, 255))
    t = round(S * 0.05)
    d.ellipse((t, t, S - 1 - t, S - 1 - t), fill=(150, 10, 26, 255))
    m = Image.new('L', (S, S), 0)
    t2 = round(S * 0.085)
    ImageDraw.Draw(m).ellipse((t2, t2, S - 1 - t2, S - 1 - t2 - round(S * 0.04)), fill=255)
    paste(im, vgrad(S, S, (250, 82, 70), (200, 22, 32), t2, S - t2), m)
    g = Image.new('L', (S, S), 0)
    ImageDraw.Draw(g).ellipse((S * 0.2, S * 0.12, S * 0.8, S * 0.48), fill=70)
    im.alpha_composite(Image.composite(Image.new('RGBA', (S, S), (255, 255, 255, 255)), Image.new('RGBA', (S, S), (0, 0, 0, 0)), g))

    def cross(width, color):
        x = Image.new('RGBA', (S, S), (0, 0, 0, 0))
        dd = ImageDraw.Draw(x)
        a, b = S * 0.32, S * 0.68
        dd.line([(a, a), (b, b)], fill=color, width=round(width))
        dd.line([(a, b), (b, a)], fill=color, width=round(width))
        for p in ((a, a), (b, b), (a, b), (b, a)):
            dd.ellipse((p[0] - width / 2, p[1] - width / 2, p[0] + width / 2, p[1] + width / 2), fill=color)
        return x

    im.alpha_composite(cross(S * 0.2, (110, 8, 22, 255)))
    im.alpha_composite(cross(S * 0.13, (255, 238, 232, 255)))
    return down(im, s, s)


def sash(s, face, edge):
    """Diagonal corner sash (card top-left): band from the left edge to the top edge, gold stripes, folded ends."""
    S = s * SS
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    a, b = 0.56, 0.86

    def band(k0, k1, color):
        d.polygon([(0, k0 * S), (k0 * S, 0), (k1 * S, 0), (0, k1 * S)], fill=color)

    band(a, b, edge)
    band(a + 0.03, b - 0.03, GOLD)
    band(a + 0.05, b - 0.05, face)
    band(a + 0.07, b - 0.07, light(face, 0.08))
    d.polygon([(0, b * S), (0, (b + 0.06) * S), (S * 0.05, (b + 0.01) * S)], fill=dark(edge, 0.35))
    d.polygon([(b * S, 0), ((b + 0.06) * S, 0), ((b + 0.01) * S, S * 0.05)], fill=dark(edge, 0.35))
    return down(im, s, s)


def awning(w, h):
    """One pair of awning stripes (dark, light) with round bottoms; tiled across the page head."""
    W, H = w * SS, h * SS
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    half = W // 2
    rad = half / 2
    for k, (top, bot) in enumerate((((3, 108, 242), (5, 122, 247)), ((0, 150, 246), (1, 166, 250)))):
        x0 = k * half
        body = Image.new('L', (W, H), 0)
        d = ImageDraw.Draw(body)
        d.rectangle((x0, 0, x0 + half - 1, H - rad - SS * 10), fill=255)
        d.ellipse((x0, H - 2 * rad - SS * 10, x0 + half - 1, H - 1 - SS * 10), fill=255)
        shadow = Image.new('L', (W, H), 0)
        ImageDraw.Draw(shadow).ellipse((x0 + SS * 2, H - 2 * rad, x0 + half - 1 - SS * 2, H - 1), fill=150)
        shadow = ImageChops.subtract(shadow, body)
        im.alpha_composite(Image.composite(Image.new('RGBA', (W, H), (8, 30, 90, 255)), Image.new('RGBA', (W, H), (0, 0, 0, 0)), shadow))
        paste(im, vgrad(W, H, top, bot, 0, H), body)
        # rounded-tube shading: darker at the stripe edges, bright line left of centre
        shade = hgrad(half, H, [(0, dark(top, 0.12)), (0.2, top), (0.35, light(top, 0.12)), (0.6, top), (1, dark(top, 0.15))])
        layer = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        layer.paste(shade, (x0, 0))
        paste(im, layer, body)
        # darker rim along the round bottom
        rim = ImageChops.subtract(body, (lambda m: m)(Image.new('L', (W, H), 0)))
        inner = Image.new('L', (W, H), 0)
        ImageDraw.Draw(inner).rectangle((x0, 0, x0 + half - 1, H - rad - SS * 14), fill=255)
        ImageDraw.Draw(inner).ellipse((x0 + SS * 4, H - 2 * rad - SS * 14, x0 + half - 1 - SS * 4, H - 1 - SS * 16), fill=255)
        fill(im, dark(top, 0.35), ImageChops.subtract(body, inner))
    return down(im, w, h)


def pillar(w, h):
    """Gold side pillar of the shop frame (tiled vertically)."""
    return down(hgrad(w * SS, h * SS, [(0, (90, 54, 14)), (0.12, (160, 104, 34)), (0.35, (232, 182, 86)), (0.5, (250, 214, 130)), (0.7, (206, 147, 57)), (0.9, (140, 88, 26)), (1, (70, 40, 10))]), w, h)


def tab_bar(h):
    """Bottom tab bar band (stretched horizontally): cream top line, blue face."""
    W, H = 8, h * SS
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    im.paste(vgrad(W, H, (18, 100, 222), (8, 80, 196), 0, H * 0.5), (0, 0))
    d = ImageDraw.Draw(im)
    line = round(H * 0.06)
    d.rectangle((0, 0, W, line), fill=CREAM + (255,))
    d.rectangle((0, line, W, line + SS * 2), fill=(236, 206, 196, 255))
    d.rectangle((0, line + SS * 2, W, line + SS * 5), fill=(6, 56, 170, 255))
    return im.resize((2, h), Image.LANCZOS)


def tab_sel(w, h):
    """Selected tab: raised blue tile with rounded top corners, cream outline, lighter rim at the top (open at the bottom)."""
    W, H = w * SS, h * SS
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    r = round(W * 0.14)
    top = (True, True, False, False)
    fill(im, CREAM, mask_rr(W, H, (0, 0, W - 1, H + r), r, top))
    t = round(W * 0.03)
    fill(im, (6, 60, 176), mask_rr(W, H, (t, t, W - 1 - t, H + r), r - t, top))
    i = t + SS * 2
    fill(im, (78, 155, 252), mask_rr(W, H, (i, i, W - 1 - i, H + r), r - i, top))
    j = i + round(W * 0.025)
    paste(im, vgrad(W, H, (36, 120, 240), (12, 86, 210), 0, H * 0.7), mask_rr(W, H, (j, j, W - 1 - i, H + r), r - j, top))
    return down(im, w, h)


def pill(h, face_top, face_bot, rim=None, shade=True):
    cap = round(h * 0.6)
    w = cap * 2 + 4
    W, H = w * SS, h * SS
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    r = H / 2
    i = 0
    if rim:
        fill(im, dark(rim, 0.4), mask_rr(W, H, (0, 0, W - 1, H - 1), r))
        fill(im, rim, mask_rr(W, H, (SS * 2, SS * 2, W - 1 - SS * 2, H - 1 - SS * 2), r - SS * 2))
        i = round(H * 0.1)
    paste(im, vgrad(W, H, face_top, face_bot, i, H - i), mask_rr(W, H, (i, i, W - 1 - i, H - 1 - i), r - i))
    if shade:
        band = mask_rr(W, H, (i, i, W - 1 - i, H - 1 - i), r - i)
        upper = mask_rr(W, H, (i, i, W - 1 - i, H - 1 - i - round(H * 0.1)), r - i)
        fill(im, (222, 200, 190), ImageChops.subtract(band, upper))
    return down(im, w, h), [0, 0, cap, cap]


def card(w, h, r):
    """Cream card body (strip and inset go on top); navy drop shadow baked under it."""
    W, H, R = w * SS, h * SS, r * SS
    sh = 42 * SS
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    fill(im, (8, 41, 149), mask_rr(W, H, (0, sh, W - 1, H - 1), R))
    fill(im, (214, 172, 128), mask_rr(W, H, (0, 0, W - 1, H - 1 - sh), R))
    paste(im, vgrad(W, H, (255, 236, 214), (242, 207, 169), 0, H * 0.9), mask_rr(W, H, (SS, SS, W - 1 - SS, H - 1 - sh - SS * 2), R - SS))
    return down(im, w, h)


def strip(w, h, top, bot, lip):
    """Card footer strip: square top, rounded bottom corners, light top line, darker lip."""
    W, H = w * SS, h * SS
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    r = 80 * SS
    corners = (False, False, True, True)
    fill(im, lip, mask_rr(W, H, (0, 0, W - 1, H - 1), r, corners))
    lp = round(H * 0.10)
    paste(im, vgrad(W, H, top, bot, 0, H - lp), mask_rr(W, H, (0, 0, W - 1, H - 1 - lp), r, corners))
    ImageDraw.Draw(im).rectangle((0, 0, W, round(H * 0.035)), fill=light(top, 0.4) + (255,))
    return down(im, w, h)


def section_line(h):
    """Gold line the section plate sits on (stretched horizontally)."""
    W, H = 8, h * SS
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    im.paste(vgrad(W, H, (255, 214, 40), (251, 186, 2)), (0, 0))
    ImageDraw.Draw(im).rectangle((0, round(H * 0.78), W, H), fill=(196, 92, 40, 255))
    return im.resize((2, h), Image.LANCZOS)


def section(h, face=(242, 73, 6), low=(200, 60, 4), edge=(190, 70, 8)):
    """Section plate: coloured face (orange; red for the coin packs' head) with gold rim and a darker outline."""
    cap = round(h * 0.62)
    w = cap * 2 + 4
    W, H = w * SS, h * SS
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    r = H * 0.40
    fill(im, edge, mask_rr(W, H, (0, 0, W - 1, H - 1), r))
    t = round(H * 0.03)
    paste(im, vgrad(W, H, GOLD, GOLD_LOW), mask_rr(W, H, (t, t, W - 1 - t, H - 1 - t), r - t))
    i = round(H * 0.11)
    fill(im, low, mask_rr(W, H, (i, i, W - 1 - i, H - 1 - i), r - i))
    fill(im, face, mask_rr(W, H, (i, i, W - 1 - i, H - 1 - i - round(H * 0.08)), r - i))
    return down(im, w, h), [0, 0, cap, cap]


def check(s):
    im = bevel_part(s, s, 'green', radius=0.5)
    S = s * SS
    t = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(t).line([(S * 0.30, S * 0.48), (S * 0.45, S * 0.62), (S * 0.71, S * 0.34)], fill='white', width=round(S * 0.11), joint='curve')
    im.alpha_composite(down(t, s, s))
    return im


def build():
    """Every part as a thunk (name -> () -> (image, slice border)): drawing them all takes minutes, --only draws a few."""
    parts = {}
    for k in BUTTONS:
        parts[f'c_btn_{k}'] = lambda k=k: bevel_plate(300, k)
        parts[f'c_obtn_{k}'] = lambda k=k: bevel_plate(300, k, 'outlined')
        parts[f'c_key_{k}'] = lambda k=k: (bevel_part(240, 240, k, radius=0.31), None)
        parts[f'c_round_{k}'] = lambda k=k: (bevel_part(240, 240, k, radius=0.5), None)
    parts['c_popup'] = lambda: (lambda im, b: (im, [b + 40] * 4))(*board(480, 110))
    parts['c_panel'] = lambda: (lambda im, b: (im, [b + 30] * 4))(*board(360, 84, cream=14, gold=9))
    parts['c_inset'] = lambda: (inset(300, 300, 66, INSET, INSET_EDGE), [80, 80, 80, 80])
    parts['c_inset_tan'] = lambda: (inset(300, 300, 66, (219, 178, 134), (190, 140, 96), 0.05), [80, 80, 80, 80])
    parts['c_card'] = lambda: (card(330, 330, 80), [100, 130, 100, 100])
    for k in ('blue', 'orange', 'purple', 'green', 'red'):
        top, bot, lip = {'blue': ((2, 161, 250), (0, 104, 237), (6, 52, 170)), 'orange': ((250, 120, 10), (232, 80, 6), (160, 46, 0))}.get(k, BUTTONS[k])
        parts[f'c_strip_{k}'] = lambda top=top, bot=bot, lip=lip: (strip(330, 240, top, bot, lip), [30, 120, 110, 110])
    parts['c_cell_gold'] = lambda: (raised(300, 300, (255, 226, 70), (255, 170, 10), (200, 104, 0), radius=0.24, lip_k=0.05, unit=200), [86, 96, 86, 86])
    parts['c_cell_blue'] = lambda: (raised(300, 300, (40, 150, 255), (8, 86, 232), (6, 46, 160), radius=0.24, lip_k=0.05, unit=200), [86, 96, 86, 86])
    parts['c_ribbon'] = lambda: (ribbon(600, 300), [0, 0, 210, 210])
    parts['c_close'] = lambda: (close_key(240), None)
    parts['c_section'] = lambda: section(240)
    parts['c_section_red'] = lambda: section(240, (232, 36, 40), (178, 16, 20), (150, 26, 20))
    parts['c_section_line'] = lambda: (section_line(69), None)
    parts['c_sash_purple'] = lambda: (sash(360, (156, 72, 232), (96, 30, 160)), None)
    parts['c_sash_red'] = lambda: (sash(360, (222, 40, 52), (140, 16, 26)), None)
    parts['c_sash_green'] = lambda: (sash(360, (60, 196, 20), (20, 110, 10)), None)
    parts['c_pill'] = lambda: pill(150, (255, 252, 250), (250, 240, 236))
    parts['c_pill_dark'] = lambda: pill(150, (30, 26, 34), (18, 16, 22), rim=(255, 196, 30), shade=False)
    parts['c_awning'] = lambda: (awning(504, 540), None)
    parts['c_tabbar'] = lambda: (tab_bar(330), None)
    parts['c_tab_sel'] = lambda: (tab_sel(300, 390), None)
    parts['c_check'] = lambda: (check(150), None)
    parts['c_dot'] = lambda: (bevel_part(90, 90, 'red', radius=0.5), None)
    return parts


def main():
    parts = build()
    # --only a,b: write just these parts, keep every other file and slice border as it is
    only = sys.argv[sys.argv.index('--only') + 1].split(',') if '--only' in sys.argv else None
    parts = {name: make() for name, make in parts.items() if only is None or name in only}
    if '--sheet' in sys.argv:
        out = Path(sys.argv[sys.argv.index('--sheet') + 1])
        cols, cell = 7, 330
        rows = math.ceil(len(parts) / cols)
        bg = Image.new('RGBA', (cols * cell, rows * cell), (27, 73, 138, 255))
        for k, (name, (im, _)) in enumerate(parts.items()):
            t = im.copy()
            t.thumbnail((cell - 30, cell - 50))
            x, y = (k % cols) * cell, (k // cols) * cell
            bg.alpha_composite(t, (x + (cell - t.width) // 2, y + 10 + (cell - 50 - t.height) // 2))
            ImageDraw.Draw(bg).text((x + 10, y + cell - 30), name, fill='white')
        bg.save(out)
        print('sheet', out)
        return
    OUT.mkdir(parents=True, exist_ok=True)
    slices = json.loads(SLICES.read_text()) if SLICES.exists() else {}
    if only is None:
        for name in [n for n in slices if n.startswith('c_')]:
            del slices[name]
        for old in OUT.glob('c_*.png'):
            old.unlink()
    for name, (im, b) in parts.items():
        if only is not None and name not in only:
            continue
        im.save(OUT / f'{name}.png')
        if b:
            slices[name] = b
    SLICES.write_text(json.dumps(slices, indent=2) + '\n')
    print(f'{len(parts)} parts -> {OUT}')


if __name__ == '__main__':
    main()
