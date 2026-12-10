"""App icon source images (docs/03 §3): sky-blue radial background + grassy hill + the game's mascot
(a Codex cut-out on transparency, art/approved/logo/icon_mascot.png). Keep the icon to one mascot: Animal Out's
three-animal icon was rejected on 2026-12-07 as too busy.

  python3 tools/native/icon_layers.py        # writes the three images under art/approved/logo/, then run ./run.sh native-icons

- logo_1024.png: the whole icon (opaque), for iOS, old Android and the stores; the mascot is 80% of the height, standing on the hill.
- icon_bg_1024.png, icon_fg_1024.png: Android adaptive icon background and foreground layers (108 dp = 1024 px). Launchers crop
  to their own shapes and only the centre 66 dp circle (about 626 px) is guaranteed visible, so the foreground mascot fits
  inside that circle and the hill is raised to stay under its feet.
Background and hill are drawn in code (radial gradient, rays, hill shading); the mascot is scaled in linear light with
premultiplied alpha. Change the colours below to fit the game.
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
LOGO_DIR = ROOT / 'art/approved/logo'
MASCOT = LOGO_DIR / 'icon_mascot.png'
S = 1024
K = 2  # shapes drawn at 2x, then scaled down for smooth edges

SKY_IN = np.array([125, 214, 255], float)  # bright centre
SKY_MID = np.array([52, 168, 250], float)
SKY_OUT = np.array([20, 116, 222], float)  # dark corners
HILL_TOP = np.array([132, 224, 86], float)
HILL_BOTTOM = np.array([62, 168, 48], float)
HILL_RIM = np.array([186, 244, 122], float)
RAYS = 16


def srgb_to_linear(c: np.ndarray) -> np.ndarray:
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def linear_to_srgb(c: np.ndarray) -> np.ndarray:
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def resize_rgba(im: Image.Image, size: tuple[int, int]) -> Image.Image:
    """Lanczos scaling in linear light with premultiplied alpha (no dark fringes)"""
    a = np.asarray(im.convert('RGBA'), dtype=np.float64) / 255
    alpha = a[..., 3:4]
    lin = srgb_to_linear(a[..., :3]) * alpha
    chans = [lin[..., i] for i in range(3)] + [alpha[..., 0]]
    out = [np.asarray(Image.fromarray(c.astype(np.float32), 'F').resize(size, Image.LANCZOS), dtype=np.float64) for c in chans]
    al = np.clip(out[3], 0, 1)
    rgb = np.stack(out[:3], -1) / np.maximum(al[..., None], 1e-6)
    rgb = linear_to_srgb(rgb)
    res = np.concatenate([rgb, al[..., None]], -1)
    return Image.fromarray((res * 255 + 0.5).astype(np.uint8), 'RGBA')


def smoothstep(e0: float, e1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def background(hill_top: float, glow_y: float) -> Image.Image:
    """Sky radial gradient + rays + hill; hill_top and glow_y are fractions of the canvas height"""
    n = S * K
    y, x = np.mgrid[0:n, 0:n].astype(np.float64) / n
    cx, cy = 0.5, glow_y
    r = np.hypot(x - cx, y - cy)
    t = np.clip(r / 0.78, 0, 1)
    t1 = smoothstep(0, 0.55, t)[..., None]
    t2 = smoothstep(0.45, 1, t)[..., None]
    col = SKY_IN * (1 - t1) + SKY_MID * t1
    col = col * (1 - t2) + SKY_OUT * t2
    # rays: 16 soft bright bands, fading outwards
    theta = np.arctan2(y - cy, x - cx)
    ray = smoothstep(0.25, 0.75, 0.5 + 0.5 * np.cos(RAYS * theta))
    fall = np.clip(1 - r / 0.72, 0, 1) ** 1.3
    a_ray = (0.16 * ray * fall)[..., None]
    col = col * (1 - a_ray) + 255 * a_ray
    # a soft glow in the middle (behind the head)
    a_glow = (0.30 * np.exp(-((r / 0.24) ** 2)))[..., None]
    col = col * (1 - a_glow) + 255 * a_glow
    # hill: top of a big ellipse, light at the top, darker below, a bright rim on the edge
    rx, ry = 1.0, 0.70
    ey = hill_top + ry
    d = ((x - 0.5) / rx) ** 2 + ((y - ey) / ry) ** 2
    inside = (d <= 1).astype(np.float64)
    gy = smoothstep(hill_top, 1.0, y)[..., None]
    hill = HILL_TOP * (1 - gy) + HILL_BOTTOM * gy
    rim = (smoothstep(0.90, 0.985, d) * inside)[..., None]
    hill = hill * (1 - rim) + HILL_RIM * rim
    col = col * (1 - inside[..., None]) + hill * inside[..., None]
    img = Image.fromarray(np.clip(col + 0.5, 0, 255).astype(np.uint8), 'RGB')
    return img.resize((S, S), Image.LANCZOS)


def shadow(cx: float, cy: float, w: float, h: float, alpha: float) -> Image.Image:
    """A soft shadow under the feet (transparent image)"""
    m = Image.new('L', (S, S), 0)
    from PIL import ImageDraw

    ImageDraw.Draw(m).ellipse([cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2], fill=int(255 * alpha))
    m = m.filter(ImageFilter.GaussianBlur(h * 0.45))
    sh = Image.new('RGBA', (S, S), (20, 60, 20, 0))
    sh.putalpha(m)
    return sh


def mascot_layer(height: float, bottom: float) -> Image.Image:
    """The mascot on a transparent canvas: height in px, bottom = y of the feet in px, centred horizontally; shadow underneath"""
    mascot = Image.open(MASCOT).convert('RGBA')
    w = round(mascot.width * height / mascot.height)
    small = resize_rgba(mascot, (w, round(height)))
    layer = shadow(S / 2, bottom - height * 0.025, w * 0.62, height * 0.075, 0.30)
    layer.alpha_composite(small, (round((S - w) / 2), round(bottom - height)))
    return layer


def main() -> None:
    if not MASCOT.exists():
        raise SystemExit(f'missing {MASCOT.relative_to(ROOT)}: a mascot cut-out on transparency (Codex, docs/03 §5)')
    # whole icon: mascot 0.80 high, feet at 0.965; hill top 0.80
    full = background(hill_top=0.80, glow_y=0.44).convert('RGBA')
    full.alpha_composite(mascot_layer(0.80 * S, 0.965 * S))
    full.convert('RGB').save(LOGO_DIR / 'logo_1024.png', optimize=True)
    # adaptive: mascot 560 high, fully inside the 66 dp circle, feet at 0.775; hill top raised to 0.70 so the feet stay on it
    background(hill_top=0.70, glow_y=0.44).save(LOGO_DIR / 'icon_bg_1024.png', optimize=True)
    mascot_layer(560, 0.775 * S).save(LOGO_DIR / 'icon_fg_1024.png', optimize=True)
    print('wrote', ', '.join(p.name for p in sorted(LOGO_DIR.glob('*_1024.png'))))


if __name__ == '__main__':
    main()
