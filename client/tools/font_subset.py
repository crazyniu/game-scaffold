#!/usr/bin/env python3
"""裁剪游戏字体：只保留实际用到的字。

字符来源：i18n/strings.csv、client/assets/resources/config/*.json（不含 levels，关卡里没有文字），
client/assets/scripts 里字符串字面量中的汉字（core/ 除外；少数界面字如语言名「中文」写在代码里），
再加 ASCII 可打印字符、常用中英文标点。只扫字面量、不扫注释：注释里的汉字会让字体大一倍。
Only the characters in use (about 0.3 MB instead of 1.5 MB with the 3755 most common ones); anything else is filled in by the
system font. The font lies in the boot bundle (client/assets/boot/game.ttf), not in resources: the loading page needs it first.

用法: ./run.sh font-subset [--src 原字体.ttf] [--out 输出.ttf] [--lang th（只重裁这一种语言的专用字体）]
字体是荆南麦圆体（从五款里选的：资源圆体太像系统字体、没有游戏感，荆南波波黑看着像加粗的普通字）。不带 --src 时用 art/raw/fonts/KNMaiyuan-Regular.ttf（不进仓库；
没有就从 https://github.com/maoken-fonts/KNMaiyuan/releases 下载 KNMaiyuan-Regular.ttf 放过去，OFL 许可）。
这款字的字形偏小、偏低：裁完按比例放大到汉字高 0.93 个字号（和资源圆体一样大），
再整体上移到汉字中心对准 Cocos 的节点中心（见 normalize()）。
需要 fonttools 与 brotli：pip install fonttools brotli（Linux 上建议装进虚拟环境）。
"""
import argparse
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CLIENT = ROOT / "client"
FONT = CLIENT / "assets/boot/game.ttf"
# 未裁剪的完整原字体（8 MB，不进仓库）
FULL_FONT = ROOT / "art/raw/fonts/KNMaiyuan-Regular.ttf"
FULL_FONT_URL = "https://github.com/maoken-fonts/KNMaiyuan/releases"
# 游戏字体要的字：ASCII 以外的全部字符（中日文、拉丁字母的附加符号、西里尔字母），韩文除外——荆南麦圆体没有韩文，
# 韩文等另裁专用字体（见 LANG_FONTS）。语言清单见 docs/10 第 8 节
NON_ASCII = re.compile(r"[^\x00-\x7e]")
HANGUL = re.compile(r"[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]")
# 字符串字面量；行尾 // 注释（前面不是 : 免得切掉 https://）和整行 * 注释先去掉
LITERAL = re.compile(r"'[^']*'|\"[^\"]*\"|`[^`]*`")
COMMENT = re.compile(r"(?<!:)//.*$|^\s*/?\*.*$")
PUNCT = "，。！？、；：“”‘’《》〈〉【】「」『』—…·～￥％＋－＝×÷℃°•★☆♥♡→←↑↓✓✕−∞«»„‚–’¡¿"
# 土耳其语的 ğ ş İ Ş Ğ 荆南麦圆体没有：用字体里有的字母和附加符号拼成组合字形（add_composites）。拼用的符号也要留下
COMPOSITES = {
    "ğ": ("g", "\u0306", "above"),
    "Ğ": ("G", "\u0306", "above"),
    "ş": ("s", "\u0327", "below"),
    "Ş": ("S", "\u0327", "below"),
    "İ": ("I", "\u0307", "above"),
}
# 另带一套字体的语言（docs/10 第 8 节）：游戏字体（荆南麦圆体）没有这些文字。裁到 resources/font/game_<语言>.ttf，
# 选这种语言时 ui/res.ts 的 LANG_FONT 换上。原字体都是 OFL，不进仓库，放 art/raw/fonts/：
# - ko：资源圆体韩文版 Resource Han Rounded KR Bold（https://github.com/CyanoHao/Resource-Han-Rounded/releases）
# - bn：Noto Sans Bengali（https://github.com/google/fonts/tree/main/ofl/notosansbengali，可变字体，取最粗 900）
# - hi：Baloo 2（https://github.com/google/fonts/tree/main/ofl/baloo2，天城文；取最粗 800）
# - latin：英、德、法、西、葡、意、土耳其、印尼、越南文共用一套 Baloo 2 ExtraBold（800，带越南文和土耳其文的字母）。
#   界面要又宽又粗的圆体，游戏字体（荆南麦圆体）的拉丁字母是细的，靠描边撑粗，风格对不上
# - ru：Nunito Black（https://github.com/google/fonts/tree/main/ofl/nunito，取粗 900），和 Baloo 2 同一路的粗圆体、带西里尔字母
# - ar：Baloo Bhaijaan 2（https://github.com/google/fonts/tree/main/ofl/baloobhaijaan2，阿拉伯文，取最粗 800）
# - th：Mitr Bold（https://github.com/google/fonts/tree/main/ofl/mitr，泰文不带圈的写法，游戏、App 常用）
# sample / height：取样字的字形高按几个字号放、字形中心对准节点中心（normalize）。上下有附标的文字要放小一圈，免得附标顶出行
# （一行 1.25 个字号，基线以上约 1.0、以下约 0.25 个字号）
LATIN_SAMPLE = "HEBNMOXZ0123456789"
LANG_FONTS: dict[str, dict] = {
    "ko": {"src": "ResourceHanRoundedKR-Bold.ttf", "sample": "레벨코인설정상점도감출석시작", "height": 0.93, "heavier": 0.02},
    # 取样用不带上下附标的辅音：带横线的辅音高 0.66 个字号（汉字是 0.93）
    "bn": {"src": "NotoSansBengali[wdth,wght].ttf", "axes": {"wght": 900, "wdth": 100}, "sample": "কখগচজতদনপবমরলসহ", "height": 0.66},
    "hi": {"src": "Baloo2[wght].ttf", "axes": {"wght": 800}, "sample": "कगजतदनपबमरलसह", "height": 0.66},
    # 拉丁字母的几种语言共用一个文件（langs）：大写字母高 0.70 个字号，和原来的越南文一样
    "latin": {"src": "Baloo2[wght].ttf", "axes": {"wght": 800}, "sample": LATIN_SAMPLE, "height": 0.70,
              "langs": ["en", "de", "fr", "es", "pt", "it", "tr", "id", "vi"]},
    "ru": {"src": "Nunito[wght].ttf", "axes": {"wght": 900}, "sample": LATIN_SAMPLE + "БГДЖЗИЛПФЦШЭЮЯ", "height": 0.70},
    # 阿拉伯文下伸很深：字母平均高 0.71，连上下伸、附标约 1.2 个字号
    "ar": {"src": "BalooBhaijaan2[wght].ttf", "axes": {"wght": 800}, "sample": "ابتثدذرزسشصطكلمنهوي", "height": 0.71, "extra": "\u200f"},
    # 泰文元音、声调符号会叠两层在辅音上：辅音高 0.59，连附标约 1.2 个字号
    "th": {"src": "Mitr-Bold.ttf", "sample": "กขคงจฉชซญดตถทธนบปผฝพฟมยรลวสหอฮ", "height": 0.59},
}


def csv_columns() -> dict[str, str]:
    """strings.csv 每一列（语言）的全部文字"""
    import csv

    cols: dict[str, list[str]] = {}
    with open(ROOT / "i18n/strings.csv", encoding="utf-8", newline="") as fh:
        for row in csv.DictReader(fh):
            for k, v in row.items():
                if k != "keys":
                    cols.setdefault(k, []).append(v or "")
    return {k: "".join(v) for k, v in cols.items()}


def own_font_langs() -> set[str]:
    """另带字体的语言（LANG_FONTS 的键，或者一组共用一个文件的 langs）"""
    out: set[str] = set()
    for name, cfg in LANG_FONTS.items():
        out.update(cfg.get("langs", [name]))
    return out


def used_chars() -> str:
    """游戏字体：除另带字体的语言（LANG_FONTS）以外的文案、配置、代码字面量里的非 ASCII 字符（韩文字母不要）"""
    chars: set[str] = set()
    own = own_font_langs()
    for lang, text in csv_columns().items():
        if lang not in own:
            chars.update(NON_ASCII.findall(text))
    for f in sorted((CLIENT / "assets/resources/config").glob("*.json")):
        chars.update(NON_ASCII.findall(f.read_text(encoding="utf-8")))
    scripts = CLIENT / "assets/scripts"
    for f in sorted(scripts.rglob("*.ts")):
        if f.relative_to(scripts).parts[0] == "core":
            continue
        for line in f.read_text(encoding="utf-8").splitlines():
            line = COMMENT.sub("", line)
            for lit in LITERAL.findall(line):
                chars.update(NON_ASCII.findall(lit))
    for base, mark, _ in COMPOSITES.values():
        chars.update(base + mark)
    return "".join(sorted(c for c in chars if not HANGUL.match(c)))


def add_composites(path: Path) -> None:
    """原字体缺的字母用「字母 + 附加符号」拼成组合字形（不画新轮廓）：符号横向居中对准字母，上方的放在字母顶上，下方的贴着基线"""
    from fontTools.ttLib import TTFont
    from fontTools.ttLib.tables._g_l_y_f import Glyph, GlyphComponent

    f = TTFont(str(path))
    cmap = f.getBestCmap()
    glyf = f["glyf"]
    hmtx = f["hmtx"]
    upm = f["head"].unitsPerEm
    order = f.getGlyphOrder()
    added = []
    for ch, (base, mark, where) in COMPOSITES.items():
        if ord(ch) in cmap or ord(base) not in cmap or ord(mark) not in cmap:
            continue
        bn, mn = cmap[ord(base)], cmap[ord(mark)]
        b, m = glyf[bn], glyf[mn]
        b.recalcBounds(glyf)
        m.recalcBounds(glyf)
        dx = round((b.xMin + b.xMax) / 2 - (m.xMin + m.xMax) / 2)
        if where == "above":
            dy = round(b.yMax + upm * 0.04 - m.yMin)
        else:
            dy = round(min(0, b.yMin) - m.yMax + upm * 0.06)
        g = Glyph()
        g.numberOfContours = -1
        comps = []
        for name, x, y, flags in ((bn, 0, 0, 0x200 | 0x4), (mn, dx, dy, 0x4)):
            c = GlyphComponent()
            c.glyphName, c.x, c.y, c.flags = name, x, y, flags
            comps.append(c)
        g.components = comps
        gname = f"uni{ord(ch):04X}"
        glyf.glyphs[gname] = g
        order.append(gname)
        hmtx[gname] = hmtx[bn]
        for t in f["cmap"].tables:
            if t.isUnicode():
                t.cmap[ord(ch)] = gname
        added.append(ch)
    if added:
        f.setGlyphOrder(order)
        glyf.glyphOrder = order
        for gname in order[-len(added):]:
            glyf[gname].recalcBounds(glyf)
        print(f"拼出组合字形：{''.join(added)}")
        f.save(str(path))


# 字体内部的名字换成不带空格的：原名（「Resource Han Rounded CN」「KN Maiyuan」）带空格，拼进 canvas 的 font 串里
# 可能认不出来，界面退回系统字体（Cocos 论坛 topic/145453，去掉空格解决）
FAMILY = "GameFont"


# Cocos 把基线放在节点中心往下 0.37 个字号处（docs/09 第 1 节量过）；汉字的字形中心要落在节点中心
CENTER = 0.37
# 汉字（取样平均）的字形高占几个字号：原来的资源圆体是 0.93，界面的字号、留白都是按它定的
CJK_HEIGHT = 0.93
SAMPLE = "签到商店收藏等级开始关生命设置选关第"


def normalize(path: Path, sample: str = SAMPLE, height: float = CJK_HEIGHT) -> None:
    """
    字形大小、上下位置对齐到原来的资源圆体，界面代码里的字号和居中都不用改：
    1. 改 unitsPerEm 让字整体按比例放大缩小（字宽、字距跟着一起变）；
    2. 全部字形整体上下挪，让汉字的字形中心对准节点中心。
    """
    from fontTools.ttLib import TTFont

    f = TTFont(str(path))
    cmap = f.getBestCmap()
    glyf = f["glyf"]
    boxes = [glyf[cmap[ord(c)]] for c in sample if ord(c) in cmap]
    boxes = [g for g in boxes if g.numberOfContours]
    h = sum(g.yMax - g.yMin for g in boxes) / len(boxes)
    upm = round(h / height)
    if abs(upm - f["head"].unitsPerEm) > 2:
        print(f"字号单位 {f['head'].unitsPerEm} → {upm}（字放大 {f['head'].unitsPerEm / upm:.3f} 倍）")
        f["head"].unitsPerEm = upm
    dy = round(CENTER * upm - sum((g.yMin + g.yMax) / 2 for g in boxes) / len(boxes))
    if abs(dy) < upm * 0.01:
        f.save(str(path))
        return
    for name in f.getGlyphOrder():
        g = glyf[name]
        if g.isComposite() or not g.numberOfContours:
            continue
        g.coordinates.translate((0, dy))
        g.recalcBounds(glyf)
    for name in f.getGlyphOrder():
        g = glyf[name]
        if g.isComposite():
            g.recalcBounds(glyf)
    print(f"字形整体上移 {dy}/{upm} 个字号")
    f.save(str(path))


# How much thicker the strokes of the game font are drawn, in parts of the font size. KN Maiyuan has one weight, a thin one beside
# the heavy Latin font: on the phone the Chinese pages looked weaker than the English ones (docs/09 "Fonts")
CJK_HEAVIER = 0.033
# Outline length of a letter, in font sizes, up to which it takes the full amount (Chinese "shop" has 6.9, "set" 9.8): one with more
# strokes takes less in proportion, else its strokes run together
FULL_LENGTH = 6.6


def heavier(path: Path, by: float) -> None:
    """Moves every outline outwards by half of `by` (FreeType's FT_Outline_Embolden, on the font file instead of on the screen: the
    engine has no switch for it). ASCII is left as it is, merge_latin replaces it. Before normalize(), which brings the letters
    back to their height. How much: `by`, less for a letter of many strokes (FULL_LENGTH)"""
    from math import hypot

    from fontTools.pens.perimeterPen import PerimeterPen
    from fontTools.ttLib import TTFont

    f = TTFont(str(path))
    shapes = f.getGlyphSet()
    glyf, upm = f["glyf"], f["head"].unitsPerEm
    plain = {n for c, n in f.getBestCmap().items() if c < 0x7F}

    def contour(p: list[tuple[int, int]], sign: float, half: float) -> list[tuple[int, int]]:
        n = len(p)
        out = []
        for i in range(n):
            # the next points that lie elsewhere, before and after
            a = next((p[(i - j) % n] for j in range(1, n) if p[(i - j) % n] != p[i]), None)
            b = next((p[(i + j) % n] for j in range(1, n) if p[(i + j) % n] != p[i]), None)
            if a is None or b is None:
                out.append(p[i])
                continue
            la, lb = hypot(p[i][0] - a[0], p[i][1] - a[1]), hypot(b[0] - p[i][0], b[1] - p[i][1])
            ux, uy = (p[i][0] - a[0]) / la, (p[i][1] - a[1]) / la
            vx, vy = (b[0] - p[i][0]) / lb, (b[1] - p[i][1]) / lb
            d = 1 + ux * vx + uy * vy
            if d < 0.0625:
                out.append(p[i])
                continue
            # the corner moves along the middle of both normals, never further than the shorter side allows
            q = -sign * (vx * uy - vy * ux)
            m = half / d if half * q <= min(la, lb) * d else min(la, lb) / q
            out.append((round(p[i][0] - sign * (uy + vy) * m), round(p[i][1] + sign * (ux + vx) * m)))
        return out

    for name in f.getGlyphOrder():
        g = glyf[name]
        if name in plain or g.numberOfContours <= 0:
            continue
        pts = [tuple(c) for c in g.coordinates]
        starts = [0] + [e + 1 for e in g.endPtsOfContours[:-1]]
        rings = [pts[a : b + 1] for a, b in zip(starts, g.endPtsOfContours)]
        area = sum(r[i - 1][0] * r[i][1] - r[i][0] * r[i - 1][1] for r in rings for i in range(len(r)))
        # clockwise (TrueType): the ink lies to the right of the outline
        sign = 1.0 if area < 0 else -1.0
        around = PerimeterPen(shapes)
        shapes[name].draw(around)
        half = by * min(1, FULL_LENGTH * upm / max(1, around.value)) * upm / 2
        for i, (x, y) in enumerate(p for r in rings for p in contour(r, sign, half)):
            g.coordinates[i] = (x, y)
        g.recalcBounds(glyf)
        w, _ = f["hmtx"][name]
        f["hmtx"][name] = (w, g.xMin)
    f.save(str(path))


LATIN_FONT = CLIENT / "assets/resources/font/game_latin.ttf"


def merge_latin(path: Path, letters: bool = True) -> None:
    """Digits, signs and (letters) the Latin letters of game_latin.ttf take the place of the font's own, so that a number looks the
    same in every language. Both fonts are normalized: height and middle are those of the English page"""
    from fontTools.pens.recordingPen import DecomposingRecordingPen
    from fontTools.pens.transformPen import TransformPen
    from fontTools.pens.ttGlyphPen import TTGlyphPen
    from fontTools.ttLib import TTFont

    s, t = TTFont(str(LATIN_FONT)), TTFont(str(path))
    k = t["head"].unitsPerEm / s["head"].unitsPerEm
    sgs, scmap, tcmap, glyf = s.getGlyphSet(), s.getBestCmap(), t.getBestCmap(), t["glyf"]
    chars = [chr(c) for c in range(0x21, 0x7F)] + ["×", "−"]
    if not letters:
        chars = [c for c in chars if not c.isalpha()]
    order, taken = t.getGlyphOrder(), []
    for c in chars:
        sn = scmap.get(ord(c))
        if not sn:
            continue
        rec = DecomposingRecordingPen(sgs)
        sgs[sn].draw(rec)
        pen = TTGlyphPen(None)
        rec.replay(TransformPen(pen, (k, 0, 0, k, 0, 0)))
        g = pen.glyph()
        g.recalcBounds(glyf)
        # A glyph of its own, not the old one overwritten: kerning and alternates of the old font hang on its glyph names
        name = f"latin{ord(c):04X}"
        glyf.glyphs[name] = g
        order.append(name)
        t["hmtx"][name] = (round(s["hmtx"][sn][0] * k), g.xMin if g.numberOfContours else 0)
        for table in t["cmap"].tables:
            if table.isUnicode():
                table.cmap[ord(c)] = name
        taken.append(c)
    t.setGlyphOrder(order)
    glyf.glyphOrder = order
    # The new glyphs have no measures for text from top to bottom. A browser refuses a font whose table is too short for its glyphs
    # and takes a system font without a word (Korean, 2026-12-28); no text of ours runs that way
    for tag in ("vhea", "vmtx"):
        if tag in t:
            del t[tag]
    t.save(str(path))
    print(f"{path.name}: {len(taken)} letters and signs from {LATIN_FONT.name}")


def rename(path: Path, family: str = FAMILY) -> None:
    from fontTools.ttLib import TTFont

    f = TTFont(str(path))
    for rec in f["name"].names:
        if rec.nameID in (1, 4, 16):
            rec.string = family
        elif rec.nameID in (3, 6):
            rec.string = f"{family}-Regular"
        elif rec.nameID in (2, 17):
            rec.string = "Regular"
    f.save(str(path))


def subset(src: str, out: str, text: str) -> None:
    ascii_chars = "".join(chr(c) for c in range(0x20, 0x7F))
    tmp = ROOT / ".font_subset_chars.txt"
    tmp.write_text(ascii_chars + PUNCT + text, encoding="utf-8")
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    try:
        subprocess.run(
            [
                sys.executable, "-m", "fontTools.subset", src,
                f"--text-file={tmp}", f"--output-file={out}",
                "--layout-features=*", "--no-hinting", "--desubroutinize",
                "--notdef-outline", "--name-IDs=*", "--glyph-names",
            ],
            check=True,
        )
    finally:
        tmp.unlink(missing_ok=True)


def drop_scraps(path: Path) -> None:
    """Contours of one or two points hold no ink, but Chrome on a Mac leaves out the whole letter because of them (a lost わ,
    docs/12 §8). tools/font_shape.mjs looks for them"""
    from fontTools.ttLib import TTFont
    from fontTools.ttLib.tables._g_l_y_f import GlyphCoordinates

    f = TTFont(str(path))
    glyf, cleaned = f["glyf"], 0
    for name in f.getGlyphOrder():
        g = glyf[name]
        if g.numberOfContours <= 0:
            continue
        ends = list(g.endPtsOfContours)
        parts = [(a, b + 1) for a, b in zip([0] + [e + 1 for e in ends], ends) if b + 1 - a > 2]
        if not parts or len(parts) == len(ends):
            continue
        points = [p for a, b in parts for p in g.coordinates[a:b]]
        flags = [p for a, b in parts for p in g.flags[a:b]]
        g.coordinates, g.flags = GlyphCoordinates(points), type(g.flags)(flags)
        g.endPtsOfContours, at = [], -1
        for a, b in parts:
            at += b - a
            g.endPtsOfContours.append(at)
        g.numberOfContours = len(parts)
        g.recalcBounds(glyf)
        cleaned += 1
    if cleaned:
        f.save(str(path))
        print(f"{path.name}: broken contours taken out of {cleaned} letters")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", default="")
    ap.add_argument("--out", default=str(FONT))
    ap.add_argument("--lang", default="", help="只裁这一种语言的专用字体（LANG_FONTS 里的，如 th）；游戏字体不动")
    args = ap.parse_args()
    if args.lang:
        return lang_font(args.lang)
    if not args.src:
        if not FULL_FONT.exists():
            print(f"缺原字体 {FULL_FONT}：从 {FULL_FONT_URL} 下载 {FULL_FONT.name} 放到这个位置", file=sys.stderr)
            return 1
        args.src = str(FULL_FONT)
    text = used_chars()
    subset(args.src, args.out, text)
    add_composites(Path(args.out))
    drop_scraps(Path(args.out))
    heavier(Path(args.out), CJK_HEAVIER)
    normalize(Path(args.out))
    rename(Path(args.out))
    print(f"游戏用字 {len(text)}，输出 {Path(args.out).stat().st_size} 字节")
    status = lang_font("latin")
    merge_latin(Path(args.out))
    for lang in LANG_FONTS:
        if lang != "latin":
            status |= lang_font(lang)
    return status


def symbols() -> str:
    """代码、配置里写死的符号（›、×、− 之类）：另带的字体也要有，不然这几个字由系统字体补、样子不一样"""
    import unicodedata

    return "".join(c for c in used_chars() if unicodedata.category(c)[0] in "PSN")


def parts(chars: set[str]) -> set[str]:
    """What text engines take these characters apart into: Thai SARA AM U+0E33 (U+0E4D + U+0E32), split vowels and dotted letters of
    Bengali and Hindi, Arabic letters with a sign. A part the font lacks is a box inside the word"""
    import unicodedata

    out: set[str] = set()
    for c in chars:
        if "\u0600" <= c <= "\u0eff":
            out.update(unicodedata.normalize("NFKD" if c == "\u0e33" else "NFD", c))
    return out


def lang_font(lang: str) -> int:
    """裁一种语言（或共用一个文件的一组语言）的专用字体（LANG_FONTS）：可变字体先定成要的粗细，再只留这几列用到的字；
    连写、附标的字形靠 --layout-features=* 一起留下"""
    cfg = LANG_FONTS[lang]
    cols = csv_columns()
    text = "".join(cols.get(l, "") for l in cfg.get("langs", [lang]))
    if not text:
        return 0
    src = ROOT / "art/raw/fonts" / cfg["src"]
    out = CLIENT / f"assets/resources/font/game_{lang}.ttf"
    if not src.exists():
        print(f"缺 {lang} 的原字体 {src}（下载地址见 font_subset.py 的 LANG_FONTS）", file=sys.stderr)
        return 1
    from fontTools.ttLib import TTFont
    from fontTools.varLib import instancer

    tmp = ROOT / f".font_{lang}_static.ttf"
    f = TTFont(str(src))
    if "fvar" in f:
        axes = cfg.get("axes", {})
        f = instancer.instantiateVariableFont(f, {a.axisTag: axes.get(a.axisTag, a.defaultValue) for a in f["fvar"].axes})
    f.save(str(tmp))
    try:
        # Retain code points introduced by shaping or generation, even if not present in the CSV. client/tools/font_shape.mjs checks it
        used = set(NON_ASCII.findall(text)) | set(symbols()) | set(cfg.get("extra", ""))
        chars = "".join(sorted(used | parts(used)))
        subset(str(tmp), str(out), chars)
    finally:
        tmp.unlink(missing_ok=True)
    if cfg.get("heavier"):
        heavier(out, cfg["heavier"])
    normalize(out, cfg["sample"], cfg["height"])
    if lang != "latin":
        merge_latin(out, letters=lang != "ru")
    rename(out, f"GameFont{lang.upper()}")
    print(f"{lang} 用字 {len(chars)}，输出 {out.stat().st_size} 字节")
    return 0


if __name__ == "__main__":
    sys.exit(main())
