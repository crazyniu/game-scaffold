#!/usr/bin/env python3
"""脚本算出来的磨砂部件和页面背景（不从画出来的图里抠：用户「抠出来的带锯齿」），用有向距离场（SDF）算、边缘按像素覆盖率抗锯齿：

- ui/clay/prop_disc.png   局内道具键、主页入口键的底盘（用户 2026-12-07 定，照设计图「方向五 局内 1」）：深色半透明的磨砂圆盘，一圈细亮边、顶上一点柔光
- ui/clay/glass.png       签到、礼包、集市、皮肤、充值这些页面的深色磨砂面板（九宫格，圆角 36），和上面的圆盘一个质感
- ui/clay/glass_cell.png  面板里的浅色磨砂格子（九宫格，圆角 28）
- ui/bg/page.jpg          这些页面的背景：主页背景（ui/bg/home.jpg）虚化、压暗一点，下半截再压一道暗（Animal Out 用户 2026-12-07：子页面不用单独的纯色底，要和主页一个调子）

九宫格的边距写在 client/tools/art/slices_clay.json，tools/cocos/meta.mjs 生成 .meta 时读。
用法：python3 client/tools/clay_shapes.py        （要 Pillow、numpy）；跑完 ./run.sh art-compress、./run.sh meta。
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageEnhance, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'client/assets/resources/ui/clay'
BG = ROOT / 'client/assets/resources/ui/bg'
# 部件按设计尺寸的 3 倍画（ui/kit.ts 的 RES）
RES = 3


def smooth(e0, e1, v):
    t = np.clip((v - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def layer(c, color, alpha):
    """把一层（颜色 3 或 h×w×3，覆盖率 h×w）叠到画布上（预乘的 over）"""
    a = alpha[..., None]
    col = np.broadcast_to(np.asarray(color, dtype=np.float64), c[..., :3].shape)
    c[..., :3] = col * a + c[..., :3] * (1 - a)
    c[..., 3:] = a + c[..., 3:] * (1 - a)


def glass_disc(s):
    y, x = np.mgrid[0:s, 0:s].astype(np.float64) + 0.5
    R = s / 2 - 1
    d = np.hypot(x - s / 2, y - s / 2) - R          # 外形，里面为负
    inside = np.clip(0.5 - d, 0, 1)
    t = np.clip(y / s, 0, 1)
    c = np.zeros((s, s, 4))
    # 深绿黑的磨砂底：上面淡一点、下面浓一点
    body = np.array([22.0, 38, 20])
    layer(c, body, inside * (0.50 + 0.18 * t))
    # 一圈细亮边：上沿亮、下沿暗
    rim = inside * smooth(-5.0, -1.5, d)
    layer(c, np.array([255.0, 255, 255]), rim * (0.55 - 0.40 * t))
    # 顶上一点柔光
    hi = np.hypot((x - s / 2) / 0.75, y - s * 0.22) - R * 0.42
    layer(c, np.array([255.0, 255, 255]), inside * 0.10 * smooth(R * 0.25, -R * 0.2, hi))
    return c


def glass_panel(s, r, body, body_a, rim_top, rim_bottom):
    """磨砂圆角方块（九宫格用）：s 边长、r 圆角（像素）。底色上下一样浓（中间那段要拉伸），亮边上沿亮、下沿暗"""
    y, x = np.mgrid[0:s, 0:s].astype(np.float64) + 0.5
    h = s / 2 - 1
    qx = np.abs(x - s / 2) - (h - r)
    qy = np.abs(y - s / 2) - (h - r)
    d = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r
    inside = np.clip(0.5 - d, 0, 1)
    t = np.clip(y / s, 0, 1)
    c = np.zeros((s, s, 4))
    layer(c, np.asarray(body, dtype=np.float64), inside * body_a)
    rim = inside * smooth(-5.5, -1.5, d)
    layer(c, np.array([255.0, 255, 255]), rim * (rim_top + (rim_bottom - rim_top) * t))
    return c


def page_bg():
    """子页面的背景：主页背景缩到 540 宽、虚化、压暗，下半截再压一道深色。虚了以后小图放大看不出来，文件也小"""
    im = Image.open(BG / 'home.jpg').convert('RGB')
    w = 540
    im = im.resize((w, round(w * im.height / im.width)), Image.LANCZOS)
    im = im.filter(ImageFilter.GaussianBlur(5))
    im = ImageEnhance.Brightness(im).enhance(0.86)
    a = np.asarray(im).astype(np.float64)
    t = np.linspace(0, 1, a.shape[0])[:, None, None]
    k = np.clip((t - 0.47) / 0.53, 0, 1) ** 1.5 * 0.35
    a = a * (1 - k) + np.array([10.0, 30, 14]) * k
    Image.fromarray(a.round().astype(np.uint8)).save(BG / 'page.jpg', quality=82, optimize=True)
    print(f'  bg/page.jpg {a.shape[1]}x{a.shape[0]}')


def save(c, name):
    a = c[..., 3:]
    col = np.where(a > 0, c[..., :3] / np.maximum(a, 1e-6), 0)
    im = np.concatenate([np.clip(col, 0, 255), np.clip(a * 255, 0, 255)], axis=2).round().astype(np.uint8)
    Image.fromarray(im, 'RGBA').save(OUT / f'{name}.png')
    print(f'  {name}.png {im.shape[1]}x{im.shape[0]}')


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    save(glass_disc(336), 'prop_disc')
    # 面板：圆角 36、格子：圆角 28（设计尺寸），九宫格边距比圆角多留一点
    save(glass_panel(264, 36 * RES, (22, 38, 20), 0.60, 0.42, 0.12), 'glass')
    save(glass_panel(200, 28 * RES, (255, 255, 255), 0.15, 0.50, 0.22), 'glass_cell')
    (ROOT / 'client/tools/art/slices_clay.json').write_text(json.dumps({'glass': [120] * 4, 'glass_cell': [94] * 4}, indent=2) + '\n')
    page_bg()


if __name__ == '__main__':
    main()
