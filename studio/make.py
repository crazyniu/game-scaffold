"""工作室启动画面：按 studio.json 生成游戏要用的东西（studio/README.md）。在仓库根目录跑：python3 studio/make.py

1. client/assets/scripts/studio/spec.ts      运行时参数（颜色、笑脸两帧、字标的方块、版式、时长），自动生成，别手改。
   字标「littlejoy games」用 Chrome 照定稿 HTML 的写法渲染（Silkscreen），再拆成一个个方块：游戏里用 Graphics 直接画，
   不读图、不用等，接在引擎插屏后面第一帧就是完整的
2. Cocos 引擎插屏（项目设置 → 插屏设置）：client/settings/splash-logo.png（笑脸 + 字标，和游戏里画的一模一样）、
   client/settings/v2/packages/builder.json 的 splash-setting（底色、图、显示比例、时长）
3. 原生启动屏的底色：
   - iOS   client/native/engine/ios/LaunchScreenBackground*.png 铺纯色，Base.lproj/LaunchScreen.storyboard 的底色
   - Android client/native/engine/android/res/values/studio_splash.xml 的颜色 studio_splash_bg（styles.xml 里引用它）
缺哪个文件就跳过哪个并打印出来。生成结果都要提交。
"""
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
REPO = HERE.parent
CLIENT = REPO / 'client'
SPEC = json.loads((HERE / 'studio.json').read_text())
BG = SPEC['colors']['background']
# 字标、插屏图按定稿图的几倍渲染（1440 宽的手机上正好一比一，360 × 4）
SCALE = 4


def rgb(hex_color: str) -> tuple[int, int, int]:
    h = hex_color.lstrip('#')
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def chrome() -> str:
    for name in ('google-chrome', 'chromium', 'chromium-browser'):
        p = shutil.which(name)
        if p:
            return p
    mac = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    if Path(mac).exists():
        return mac
    sys.exit('要用 Chrome 渲染字标，没找到 google-chrome / chromium')


def render_wordmark() -> Image.Image:
    """字标：和定稿 HTML 一样的写法（Silkscreen、字距、两个词之间 0.3em），一行高 = fontSize，左右裁到笔画；按 SCALE 倍渲染"""
    lay, col = SPEC['layout'], SPEC['colors']
    size = lay['fontSize']
    page_w = lay['reference'][0] * 2
    html = f"""<!doctype html><meta charset="utf-8"><style>
@font-face {{ font-family: Silkscreen; src: url("{(HERE / 'silkscreen.woff2').as_uri()}") format("woff2"); font-weight: 700; }}
html, body {{ margin: 0; background: transparent; }}
div {{ position: absolute; left: 8px; top: 0; font: 700 {size}px/1 Silkscreen; letter-spacing: {lay['letterSpacing']}em; white-space: nowrap; color: {col['littlejoy']}; }}
span {{ color: {col['games']}; margin-left: {lay['wordSpace']}em; }}
</style><div>littlejoy<span>games</span></div>"""
    with tempfile.TemporaryDirectory() as tmp:
        src = Path(tmp) / 'wordmark.html'
        shot = Path(tmp) / 'wordmark.png'
        src.write_text(html)
        subprocess.run(
            [chrome(), '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
             f'--force-device-scale-factor={SCALE}', f'--window-size={page_w},{size * 2}',
             '--default-background-color=00000000', '--virtual-time-budget=2000', f'--screenshot={shot}', src.as_uri()],
            check=True, capture_output=True)
        im = Image.open(shot).convert('RGBA')
    box = im.getchannel('A').getbbox()
    if not box:
        sys.exit('字标没渲染出来（字体没读到？）')
    line = size * SCALE
    if box[3] > line:
        sys.exit(f'字标的笔画超出一行高（{box[3]} > {line}），裁了会缺')
    return im.crop((box[0], 0, box[2], line))


def wordmark_rects(im: Image.Image) -> dict:
    """把字标拆成方块：Silkscreen 是像素字，竖着每 1/8 em 一行；每行取中间那条像素线找出笔画（不透明度过半算），
    上下几行一样的段合成一块。坐标是定稿图的 CSS 像素，原点在字标左上角，y 往下；c 是 l（littlejoy 的白）或 g（games 的黄）"""
    col = SPEC['colors']
    w, h = im.size
    px = im.load()
    rows = [y for y in range(h) if any(px[x, y][3] >= 128 for x in range(w))]
    top, bottom = rows[0], rows[-1] + 1
    pitch = SPEC['layout']['fontSize'] * SCALE / 8
    n = round((bottom - top) / pitch)
    step = (bottom - top) / n
    ref = {'l': rgb(col['littlejoy']), 'g': rgb(col['games'])}

    def nearest(c: tuple) -> str:
        return min(ref, key=lambda k: sum((a - b) ** 2 for a, b in zip(c[:3], ref[k])))

    bands = []
    for i in range(n):
        y = int(top + (i + 0.5) * step)
        runs, x = [], 0
        while x < w:
            if px[x, y][3] >= 128:
                s0 = x
                while x < w and px[x, y][3] >= 128:
                    x += 1
                runs.append((s0, x, nearest(px[(s0 + x) // 2, y])))
            else:
                x += 1
        bands.append(runs)
    rects, open_ = [], {}
    for i, runs in enumerate(bands + [[]]):
        cur = set(runs)
        for r in list(open_):
            if r not in cur:
                rects.append((r, open_.pop(r), i))
        for r in runs:
            open_.setdefault(r, i)
    out = []
    for (x0, x1, c), i0, i1 in sorted(rects, key=lambda t: (t[1], t[0][0])):
        out.append([round(x0 / SCALE, 3), round((top + i0 * step) / SCALE, 3), round((x1 - x0) / SCALE, 3),
                    round((i1 - i0) * step / SCALE, 3), c])
    return {'width': round(w / SCALE, 3), 'rects': out}


def draw_group(word: dict, scale: int) -> Image.Image:
    """笑脸 + 字标（平时那一帧），每个定稿 CSS 像素画 scale 个像素，透明底；和 splash.ts 画的是同一套方块"""
    lay, col = SPEC['layout'], SPEC['colors']
    rows = SPEC['logo']['open']
    cell = lay['logoPixel']
    logo_w, logo_h = len(rows[0]) * cell, len(rows) * cell
    width = max(logo_w, word['width'])
    height = logo_h + lay['gap'] + lay['fontSize']
    im = Image.new('RGBA', (round(width * scale), round(height * scale)), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)

    def rect(x: float, y: float, w: float, h: float, color: str) -> None:
        d.rectangle([round(x * scale), round(y * scale), round((x + w) * scale) - 1, round((y + h) * scale) - 1], fill=color)

    lx = (width - logo_w) / 2
    for y, row in enumerate(rows):
        for x, k in enumerate(row):
            rect(lx + x * cell, y * cell, cell, cell, col['logo'][k])
    wx, wy = (width - word['width']) / 2, logo_h + lay['gap']
    for x, y, w, h, c in word['rects']:
        rect(wx + x, wy + y, w, h, col['littlejoy'] if c == 'l' else col['games'])
    return im


def engine_splash(word: dict) -> None:
    """Cocos 引擎插屏的图和设置。引擎把图的中心放在屏幕高度 logoCenterY 处、图高 = 屏幕高 × logoHeight × displayRatio；
    游戏里整组按 k = 屏幕高 / 640 × scale 放、中心比屏幕正中高 lift × k。图的上面补一段透明，让两边的笑脸和字标对在同一个地方"""
    lay, eng = SPEC['layout'], SPEC['engine']
    ref_h = lay['reference'][1]
    group = draw_group(word, SCALE)
    group_h = group.height / SCALE
    # 图中心比整组中心高多少（定稿 CSS 像素，乘 k 是屏幕上的距离）：引擎图中心在正中上方 (logoCenterY − ½) × 屏幕高
    above = (eng['logoCenterY'] - 0.5) * ref_h / lay['scale'] - lay['lift']
    if above < 0:
        sys.exit('引擎插屏的图比整组还低，补不出来：lift 太大或 scale 太大')
    pad = round(2 * above * SCALE)
    im = Image.new('RGBA', (group.width, group.height + pad), (0, 0, 0, 0))
    im.alpha_composite(group, (0, pad))
    out = CLIENT / 'settings/splash-logo.png'
    # 调色板 PNG（CLAUDE.md 第 12 条）：只有几种纯色，没有抗锯齿
    im.quantize(colors=16, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(out, optimize=True)
    ratio = round((group_h + pad / SCALE) * lay['scale'] / ref_h / eng['logoHeight'], 4)
    cfg = CLIENT / 'settings/v2/packages/builder.json'
    data = json.loads(cfg.read_text())
    r, g, b = (c / 255 for c in rgb(BG))
    data['splash-setting'] = {
        'background': {'type': 'color', 'color': {'x': r, 'y': g, 'z': b, 'w': 1}},
        'logo': {'image': 'project://settings/splash-logo.png', 'type': 'custom'},
        'totalTime': eng['totalTime'],
        'displayRatio': ratio,
    }
    cfg.write_text(json.dumps(data, indent=2) + '\n')
    print(f'engine splash {im.width}×{im.height}, displayRatio {ratio} → {out.relative_to(REPO)}、{cfg.relative_to(REPO)}')


def spec_ts(word: dict) -> None:
    out = CLIENT / 'assets/scripts/studio/spec.ts'
    out.parent.mkdir(parents=True, exist_ok=True)
    data = {k: SPEC[k] for k in ('studio', 'colors', 'logo', 'layout', 'timing')}
    data['wordmark'] = word
    data = json.loads(json.dumps(data), object_hook=lambda d: {k: v for k, v in d.items() if k != '_comment'})
    body = json.dumps(data, ensure_ascii=False, indent=2)
    # 最里层的数组（字标的一个方块）放一行
    body = re.sub(r'\[[^\[\]{}]*\]', lambda m: '[' + ', '.join(x.strip() for x in m.group(0)[1:-1].split(',')) + ']'
                  if '\n' in m.group(0) and len(m.group(0)) < 400 and m.group(0).count(',') < 8 else m.group(0), body)
    out.write_text(
        '// 自动生成：python3 studio/make.py（来源 studio/studio.json），别手改。工作室启动画面的参数，所有游戏一样\n'
        f'export const STUDIO = {body} as const;\n')
    print(f'spec → {out.relative_to(REPO)}')


def ios() -> None:
    folder = CLIENT / 'native/engine/ios'
    if not folder.exists():
        print('跳过 iOS（没有 native/engine/ios）')
        return
    # Cocos 构建时按方向把 LaunchScreenBackgroundPortrait.png 拷成 LaunchScreenBackground.png，三张都铺纯色
    for name, size in (('LaunchScreenBackground', (1290, 2796)), ('LaunchScreenBackgroundPortrait', (1290, 2796)),
                       ('LaunchScreenBackgroundLandscape', (2796, 1290))):
        im = Image.new('P', size, 0)
        im.putpalette(rgb(BG))
        im.save(folder / f'{name}.png', optimize=True)
    board = folder / 'Base.lproj/LaunchScreen.storyboard'
    if board.exists():
        r, g, b = (c / 255 for c in rgb(BG))
        text = board.read_text()
        new = re.sub(r'<color key="backgroundColor"[^>]*/>',
                     f'<color key="backgroundColor" red="{r:.4f}" green="{g:.4f}" blue="{b:.4f}" alpha="1" '
                     'colorSpace="custom" customColorSpace="sRGB"/>', text)
        board.write_text(new)
    print('ios launch screen →', BG)


def android() -> None:
    values = CLIENT / 'native/engine/android/res/values'
    if not values.exists():
        print('跳过 Android（没有 native/engine/android/res/values）')
        return
    (values / 'studio_splash.xml').write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<!-- 自动生成：python3 studio/make.py（studio/studio.json）。工作室启动画面的底色：styles.xml 的窗口底色、Android 12+ 启动屏底色用它 -->\n'
        f'<resources>\n    <color name="studio_splash_bg">{BG}</color>\n</resources>\n')
    print('android studio_splash_bg →', BG)


if __name__ == '__main__':
    word = wordmark_rects(render_wordmark())
    spec_ts(word)
    engine_splash(word)
    ios()
    android()
