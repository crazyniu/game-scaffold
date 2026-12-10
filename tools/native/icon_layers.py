"""应用图标的三张源图（docs/03 第 3 节）：天蓝放射底 + 草坡 + 吉祥物牛（Codex 出的 art/approved/logo/icon_cow.png）。
2026-12-07 换成过牛、猪、羊挤在一起的一版，用户当天看了说「现在元素太多了，看不清楚」，又说「改为之前那只奔跑的牛吧」——图标只放这一头牛。

  python3 tools/native/icon_layers.py        # 写 art/approved/logo/ 下的三张，再跑 ./run.sh native-icons

- logo_1024.png：整张图标（不透明），iOS、旧安卓、商店用；牛占画面高度八成，站在草坡上。
- icon_bg_1024.png、icon_fg_1024.png：安卓自适应图标的背景层、前景层（108dp = 1024 像素）。系统按各家形状裁，
  只保证中间直径 66dp（约 626 像素）的圆露出来，所以前景的牛整只缩进这个圆，坡也跟着抬高，牛脚踩在坡上。
底和坡是代码画的（放射渐变、光芒、坡的明暗），牛按线性空间、预乘透明缩放。
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
LOGO_DIR = ROOT / 'art/approved/logo'
COW = LOGO_DIR / 'icon_cow.png'
S = 1024
K = 2  # 形状先按 2 倍画再缩回来，边缘平滑

SKY_IN = np.array([125, 214, 255], float)  # 中间亮
SKY_MID = np.array([52, 168, 250], float)
SKY_OUT = np.array([20, 116, 222], float)  # 四角深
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
    """线性空间、预乘透明的 Lanczos 缩放（不出暗边）"""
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
    """天蓝放射渐变 + 光芒 + 草坡；hill_top、glow_y 是画布高度的比例"""
    n = S * K
    y, x = np.mgrid[0:n, 0:n].astype(np.float64) / n
    cx, cy = 0.5, glow_y
    r = np.hypot(x - cx, y - cy)
    t = np.clip(r / 0.78, 0, 1)
    t1 = smoothstep(0, 0.55, t)[..., None]
    t2 = smoothstep(0.45, 1, t)[..., None]
    col = SKY_IN * (1 - t1) + SKY_MID * t1
    col = col * (1 - t2) + SKY_OUT * t2
    # 光芒：16 道柔边的亮条，越往外越淡
    theta = np.arctan2(y - cy, x - cx)
    ray = smoothstep(0.25, 0.75, 0.5 + 0.5 * np.cos(RAYS * theta))
    fall = np.clip(1 - r / 0.72, 0, 1) ** 1.3
    a_ray = (0.16 * ray * fall)[..., None]
    col = col * (1 - a_ray) + 255 * a_ray
    # 中间一团柔光（头后面）
    a_glow = (0.30 * np.exp(-((r / 0.24) ** 2)))[..., None]
    col = col * (1 - a_glow) + 255 * a_glow
    # 草坡：一个大椭圆的顶，上亮下暗，顶边一道亮边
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
    """脚下一团软影子（透明图）"""
    m = Image.new('L', (S, S), 0)
    from PIL import ImageDraw

    ImageDraw.Draw(m).ellipse([cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2], fill=int(255 * alpha))
    m = m.filter(ImageFilter.GaussianBlur(h * 0.45))
    sh = Image.new('RGBA', (S, S), (20, 60, 20, 0))
    sh.putalpha(m)
    return sh


def cow_layer(height: float, bottom: float) -> Image.Image:
    """透明画布上一只牛：height 是牛的高（像素），bottom 是脚底的 y（像素），左右居中；脚下带影子"""
    cow = Image.open(COW).convert('RGBA')
    w = round(cow.width * height / cow.height)
    small = resize_rgba(cow, (w, round(height)))
    layer = shadow(S / 2, bottom - height * 0.025, w * 0.62, height * 0.075, 0.30)
    layer.alpha_composite(small, (round((S - w) / 2), round(bottom - height)))
    return layer


def main() -> None:
    # 整张：牛高 0.80，脚底在 0.965；坡顶 0.80
    full = background(hill_top=0.80, glow_y=0.44).convert('RGBA')
    full.alpha_composite(cow_layer(0.80 * S, 0.965 * S))
    full.convert('RGB').save(LOGO_DIR / 'logo_1024.png', optimize=True)
    # 自适应：牛高 560、整只居中（蹄子也在 66dp 的圆里），脚底在 0.775；坡顶抬到 0.70，牛脚还踩在坡上
    background(hill_top=0.70, glow_y=0.44).save(LOGO_DIR / 'icon_bg_1024.png', optimize=True)
    cow_layer(560, 0.775 * S).save(LOGO_DIR / 'icon_fg_1024.png', optimize=True)
    print('wrote', ', '.join(p.name for p in sorted(LOGO_DIR.glob('*_1024.png'))))


if __name__ == '__main__':
    main()
