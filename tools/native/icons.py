"""应用图标（docs/10-scaffold.md）：从一张 1024 的方形图标生成各平台要的尺寸，结果进仓库。iOS 启动屏不在这里画，由 studio/make.py 生成。

用法：python3 tools/native/icons.py [图标.png]
  默认图标 art/approved/logo/logo_1024.png。换了图标再跑一次。

- iOS：native/engine/ios/Images.xcassets/AppIcon.appiconset/*.png（按 Contents.json 的尺寸，不带透明，App Store 要求）
- Android：native/engine/android/res/mipmap-*/ic_launcher.png（圆角，Android 7 及以下和没有自适应图标的桌面用）；
       自适应图标的两层 ic_launcher_fg.png、ic_launcher_bg.png，由 mipmap-anydpi-v26/ic_launcher.xml 引用
       （art/approved/logo/icon_fg_1024.png、icon_bg_1024.png 按 108dp = 1024 像素画，直接缩，不加边距）
- 商店：store/images/icon/app_store_1024.png、google_play_512.png
"""
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw

REPO = Path(__file__).resolve().parents[2]
ENGINE = REPO / 'client/native/engine'
ICON = Path(sys.argv[1]) if len(sys.argv) > 1 else REPO / 'art/approved/logo/logo_1024.png'
FG_LAYER = REPO / 'art/approved/logo/icon_fg_1024.png'
BG_LAYER = REPO / 'art/approved/logo/icon_bg_1024.png'

ADAPTIVE = '''<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_bg" />
    <foreground android:drawable="@mipmap/ic_launcher_fg" />
</adaptive-icon>
'''


def square(size: int) -> Image.Image:
    return Image.open(ICON).convert('RGB').resize((size, size), Image.LANCZOS)


def rounded(size: int) -> Image.Image:
    im = square(size).convert('RGBA')
    mask = Image.new('L', (size * 4, size * 4), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, size * 4 - 1, size * 4 - 1], radius=size * 4 * 0.18, fill=255)
    im.putalpha(mask.resize((size, size), Image.LANCZOS))
    return im


def ios() -> None:
    folder = ENGINE / 'ios/Images.xcassets/AppIcon.appiconset'
    meta = json.loads((folder / 'Contents.json').read_text())
    for img in meta['images']:
        px = int(img.get('expected-size') or round(float(img['size'].split('x')[0]) * int(img['scale'][0])))
        square(px).save(folder / img['filename'])
    # 启动屏（LaunchScreenBackground*.png）不在这里画：工作室启动画面的底色由 studio/make.py 生成
    print('ios', len(meta['images']), 'icons')


def android() -> None:
    for name, px in {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}.items():
        folder = ENGINE / f'android/res/mipmap-{name}'
        folder.mkdir(parents=True, exist_ok=True)
        rounded(px).save(folder / 'ic_launcher.png')
    print('android 5 icons')
    if not (FG_LAYER.exists() and BG_LAYER.exists()):
        return
    for name, px in {'mdpi': 108, 'hdpi': 162, 'xhdpi': 216, 'xxhdpi': 324, 'xxxhdpi': 432}.items():
        folder = ENGINE / f'android/res/mipmap-{name}'
        Image.open(FG_LAYER).convert('RGBA').resize((px, px), Image.LANCZOS).save(folder / 'ic_launcher_fg.png', optimize=True)
        Image.open(BG_LAYER).convert('RGB').resize((px, px), Image.LANCZOS).save(folder / 'ic_launcher_bg.png', optimize=True)
    folder = ENGINE / 'android/res/mipmap-anydpi-v26'
    folder.mkdir(parents=True, exist_ok=True)
    (folder / 'ic_launcher.xml').write_text(ADAPTIVE, encoding='utf8')
    print('android adaptive icon')


def store() -> None:
    out = REPO / 'store/images/icon'
    out.mkdir(parents=True, exist_ok=True)
    square(1024).save(out / 'app_store_1024.png')
    square(512).save(out / 'google_play_512.png')
    square(144).save(out / 'wechat_144.png')
    print('store icons')


if __name__ == '__main__':
    ios()
    android()
    store()
