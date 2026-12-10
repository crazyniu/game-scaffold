#!/usr/bin/env python3
"""单张彩色大图标进包（主页入口键、页签栏的图标，ui/clay/ic_*）：Codex 出的透明底图，
透明处 alpha < 24 的碎点、光晕清掉，主体 alpha ≥ 252 改成 255，裁掉四周空白，最长边缩到 SIZE，存到 client/assets/resources/ui/clay/<名字>.png。
用法：python3 client/tools/clay_icon.py <图> <名字> [最长边，默认 220]        （要 Pillow、numpy）
完了跑 ./run.sh art-compress 和 ./run.sh meta。
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
src, name = Path(sys.argv[1]), sys.argv[2]
size = int(sys.argv[3]) if len(sys.argv) > 3 else 220
a = np.array(Image.open(src).convert('RGBA'))
al = a[:, :, 3]
al[al < 24] = 0
al[al >= 252] = 255
ys, xs = np.nonzero(al)
a = a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
im = Image.fromarray(a)
k = size / max(im.size)
if k < 1:
    im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
out = ROOT / 'client/assets/resources/ui/clay' / f'{name}.png'
im.save(out)
print(out, im.size)
