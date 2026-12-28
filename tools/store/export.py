"""上架图导出：带标题的上架图 → 各商店、各语言要的尺寸（docs/10 第 6 节）。

A language with its headline sheets in store/headlines/ is put together from scene and headline (tools/store/poster.py, docs/13 section 2.1);
any other takes store/captioned/<language>/<position>.jpg (store/caption.sh); without that the scene without words stands in.

用法：python3 tools/store/export.py [--image-langs=en]（只给这几种语言出图，文案照样每种语言都出；Linux 上用 Pillow；Mac 上没装 Pillow 时自动改用系统自带的 /usr/bin/python3（带 Pillow），不用 sips（它不认 --cropOffset、只会居中裁，会裁掉标题））
导出的 store/images/<商店>/ 不进仓库，要传商店时在本机跑一遍。
字都是 AI 画的，不用字体排。
每种语言一套带标题的图（Animal Out 2026-12-09 定下的做法：字也让 AI 画，不要自己拼），顺序照 store/captions.csv；
某种语言还没出带字的图，就先用不带字的场景图（store/scenes/），照样按语言放好。
Codex 画出来的竖图比商店的比例瘦长：带字的图标题在最上面，多出来的高度全从下面裁；不带字的上面裁 TOP_SHARE、其余从下面裁。
输出 store/images/<商店>/<语言>/<序号>.jpg（JPEG 质量 92），和那种语言的文案放在同一个文件夹：
  app_store_6.3  1206×2622（2026 起 App Store Connect 必填的是这一档：6.1/6.3 英寸带灵动岛）、app_store_6.9  1320×2868、google_play  1080×1920；
  google_play/feature.jpg  1024×500（置顶大图，不带字，所有语言共用，只传默认语言）。
同时把 store/listing.md 的文案按字段拆成文本文件，每种语言一个文件夹：
  google_play/<语言>/（另有 es_419、zh_HK 两份副本；app_store_* 另有 es_MX）  locale.txt（Play 后台的语言码）、title.txt、short_description.txt、full_description.txt
  app_store_6.9/<语言>/  locale.txt（App Store Connect 的语言）、name.txt、subtitle.txt、keywords.txt、promotional_text.txt、description.txt
  release_notes.txt (Google Play release notes, from listing.md "## Release notes"; App Store "What's New" too from the second version)
  app_store_6.9/review_notes.txt (App Review notes, English, the fenced block under listing.md "### Review notes")
"""
import csv
import os
import re
import subprocess
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

try:
    from PIL import Image
except ImportError:
    Image = None
    # Never fall back to sips: it ignores --cropOffset and crops from the centre, which cut the headlines off the
    # Google Play screenshots (Slide Out, Fruit Sort 2026-12-20). The Mac's system Python ships Pillow: re-run there.
    import sys as _sys
    _py = '/usr/bin/python3'
    if (os.path.exists(_py) and os.path.realpath(_sys.executable) != os.path.realpath(_py)
            and subprocess.run([_py, '-c', 'import PIL'], capture_output=True).returncode == 0):
        os.execv(_py, [_py, *_sys.argv])
    raise SystemExit('tools/store/export.py needs Pillow (python3 -m pip install pillow); sips cannot crop correctly')

REPO = Path(__file__).resolve().parents[2]
SRC = REPO / 'store/scenes'
CAPTIONED = REPO / 'store/captioned'
OUT = REPO / 'store/images'
# 竖图比商店的比例高：多出来的高度上面裁这么多（上面多是背景、天空），其余从下面裁（下面多是前景）
TOP_SHARE = 0.25
SIZES = {
    'app_store_6.3': (1206, 2622),
    'app_store_6.9': (1320, 2868),
    'google_play': (1080, 1920),
}
# App 的语言（docs/10 第 8 节）；文案每种语言一份，图共用一套
LANGS = ['en', 'zh_CN', 'zh_TW', 'ja', 'ko', 'de', 'fr', 'es', 'pt', 'it', 'ru', 'tr', 'id', 'bn', 'vi', 'th', 'hi', 'ar']
# 后台的语言码（store/listing.md 写了同一份 Play 的对照）
PLAY_LOCALE = {'en': 'en-US', 'zh_CN': 'zh-CN', 'zh_TW': 'zh-TW', 'ja': 'ja-JP', 'ko': 'ko-KR', 'de': 'de-DE', 'fr': 'fr-FR',
               'es': 'es-ES', 'pt': 'pt-BR', 'it': 'it-IT', 'ru': 'ru-RU', 'tr': 'tr-TR', 'id': 'id', 'bn': 'bn-BD',
               'vi': 'vi', 'th': 'th', 'hi': 'hi-IN', 'ar': 'ar'}
APPSTORE_LOCALE = {'en': 'en-US', 'zh_CN': 'zh-Hans', 'zh_TW': 'zh-Hant', 'ja': 'ja', 'ko': 'ko', 'de': 'de-DE', 'fr': 'fr-FR',
                   'es': 'es-ES', 'pt': 'pt-BR', 'it': 'it', 'ru': 'ru', 'tr': 'tr', 'id': 'id', 'bn': 'bn-BD',
                   'vi': 'vi', 'th': 'th', 'hi': 'hi', 'ar': 'ar-SA'}
# 只在后台多填一份、文案照别的语言的：(文件夹名, 照哪种语言, 后台语言码)。
# Play 的 es-419、zh-HK：图照 es、zh_TW；文案用 listing.md 里自己那份，没有才照 es、zh_TW；
# App Store 的西班牙语（墨西哥）用 listing.md 里单独那行关键词，其余照 es（parse 给的 es_MX）
PLAY_EXTRA = [('es_419', 'es', 'es-419'), ('zh_HK', 'zh_TW', 'zh-HK')]
APPSTORE_EXTRA = [('es_MX', 'es_MX', 'es-MX')]
APPSTORE_FIELDS = {'Name': 'name', 'Subtitle': 'subtitle', 'Keywords': 'keywords', 'Promotional Text': 'promotional_text', 'Description': 'description'}


def fit(im, w: int, h: int, keep=None):
    """Scale and crop a tall store poster to w x h without losing what matters (2026-12-20: Google Play's 9:16 shows
    only 82 % of a 2.17:1 poster; centre crops cut the headline, top crops cut the seal or the booster row).
    keep = (top, bottom): the rows of the poster that must stay in view, as fractions of its height
    (store/keep.json, per screenshot position). None keeps the top (headline) and cuts from the bottom.
    The window is centred on the band; when the band is taller than the slot, the poster is scaled down until it
    fits and the thin side margins are filled with a blurred, enlarged copy of the same poster."""
    from PIL import ImageFilter
    sw, sh = im.size
    a, b = keep if keep else (0.0, 0.0)
    cover = max(w / sw, h / sh)
    k = cover if (b - a) * sh * cover <= h else h / ((b - a) * sh)
    nw, nh = round(sw * k), round(sh * k)
    big = im.resize((nw, nh), Image.LANCZOS)
    if k > 1.2:
        big = big.filter(ImageFilter.UnsharpMask(radius=1.4, percent=60, threshold=2))
    y = max(0, min(nh - h, round((a + b) / 2 * nh - h / 2)))
    if nw >= w:
        x = (nw - w) // 2
        return big.crop((x, y, x + w, y + h))
    # Narrower than the slot: blurred backdrop at cover scale, aligned on the same rows, then the sharp poster with
    # feathered left and right edges.
    bw, bh = round(sw * cover), round(sh * cover)
    by = max(0, min(bh - h, round((y + h / 2) / nh * bh - h / 2)))
    back = im.resize((bw, bh), Image.LANCZOS).crop(((bw - w) // 2, by, (bw - w) // 2 + w, by + h))
    back = back.filter(ImageFilter.GaussianBlur(radius=max(6, w // 60)))
    front = big.crop((0, y, nw, y + h))
    x0 = (w - nw) // 2
    feather = max(1, min(28, x0))
    mask = Image.new('L', (nw, h), 255)
    px = mask.load()
    for i in range(feather):
        v = round(255 * (i + 1) / (feather + 1))
        for j in range(h):
            px[i, j] = v
            px[nw - 1 - i, j] = v
    back.paste(front, (x0, 0), mask)
    return back


def keep_bands(path) -> dict:
    """store/keep.json: {"<position>": [top, bottom]}, see fit()"""
    import json
    if not path.exists():
        return {}
    return {int(k): tuple(v) for k, v in json.loads(path.read_text(encoding='utf-8')).items() if not k.startswith('_')}


def export(src: Path, dst: Path, w: int, h: int, top: float = TOP_SHARE, keep=None) -> None:
    """等比缩放到盖满 w×h，裁掉多出来的，存 JPEG（质量 92）。
    宽了裁两边（居中）；高了上面裁多出来的 top（默认 TOP_SHARE），其余从下面裁。
    Codex 的原图比商店的尺寸小（竖图约 850 宽），放大超过 1.2 倍时轻轻锐化一下，免得发虚"""
    if Image is not None:
        from PIL import ImageFilter
        im = Image.open(src).convert('RGB')
        if top == 0:  # a poster with its headline: keep the headline and the band from store/keep.json
            fit(im, w, h, keep).save(dst, quality=92, optimize=True)
            return
        k = max(w / im.width, h / im.height)
        im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
        if k > 1.2:
            im = im.filter(ImageFilter.UnsharpMask(radius=1.4, percent=60, threshold=2))
        x = (im.width - w) // 2
        y = round((im.height - h) * top)
        im.crop((x, y, x + w, y + h)).save(dst, quality=92, optimize=True)
        return
    raise AssertionError('unreachable: Pillow is required')


def shots() -> list:
    """store/captions.csv 的每一行：(序号, 场景图名, {语言: 标题})"""
    with open(REPO / 'store/captions.csv', encoding='utf-8') as f:
        return [(int(r['pos']), r['scene'], r) for r in csv.DictReader(f)]


def make(job) -> str:
    """One picture; the file it lacks, or nothing. Runs in a process of its own"""
    how, src, dst, w, h, more = job
    if not src.exists():
        return str(src.relative_to(REPO))
    if how == 'poster':
        from poster import poster
        pos, lang = more
        poster(src.stem, pos, lang, w, h).save(dst, quality=92, optimize=True)
    elif how == 'captioned':
        export(src, dst, w, h, top=0, keep=more)
    else:
        export(src, dst, w, h)
    return ''


def main() -> None:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from headlines import ready
    rows = shots()
    keep = keep_bands(REPO / 'store/keep.json')
    langs = [(l, l) for l in LANGS] + [(name, src) for name, src, _ in PLAY_EXTRA + APPSTORE_EXTRA]
    # --image-langs=en: screenshots only for these languages; the stores show the default language's to the others
    # (ShipJam 2026-12-13: English images only for the first submission). The listing texts are still written for every language.
    only = next((a.split('=', 1)[1].split(',') for a in sys.argv[1:] if a.startswith('--image-langs=')), None)
    if only:
        langs = [(name, src) for name, src in langs if src.split('_MX')[0] in only]
    jobs = []
    for store, (w, h) in SIZES.items():
        plain = 0
        n = 0
        for folder_name, src_lang in langs:
            # Play 的副本（es_419、zh_HK）只放 google_play，App Store 的（es_MX）只放 app_store_*
            if folder_name in [x[0] for x in PLAY_EXTRA] and store != 'google_play':
                continue
            if folder_name in [x[0] for x in APPSTORE_EXTRA] and store == 'google_play':
                continue
            src_lang = src_lang.split('_MX')[0]
            folder = OUT / store / folder_name
            folder.mkdir(parents=True, exist_ok=True)
            n += 1
            for pos, scene, _ in rows:
                dst = folder / f'{pos}.jpg'
                cap = CAPTIONED / src_lang / f'{pos}.jpg'
                if ready(src_lang):
                    jobs.append(('poster', SRC / f'{scene}.jpg', dst, w, h, (pos, src_lang)))
                elif cap.exists():
                    jobs.append(('captioned', cap, dst, w, h, keep.get(pos)))
                else:
                    plain += 1
                    jobs.append(('plain', SRC / f'{scene}.jpg', dst, w, h, None))
        print(store, n, '个语言文件夹', f'（{plain} 张还没有带字的图，先用场景图）' if plain else '')
    jobs.append(('plain', SRC / 'feature.jpg', OUT / 'google_play' / 'feature.jpg', 1024, 500, None))
    # The texts first: they do not wait for a picture that is not drawn yet
    texts()
    (OUT / 'google_play').mkdir(parents=True, exist_ok=True)
    # Half the cores: the machine is shared
    with ProcessPoolExecutor(max(1, min(6, (os.cpu_count() or 2) // 2))) as pool:
        missing = sorted({m for m in pool.map(make, jobs, chunksize=4) if m})
    print(len(jobs) - 1, 'pictures and the feature graphic' if not missing else f'pictures asked for; not drawn yet: {", ".join(missing)}')
    if missing:
        raise SystemExit(1)


def texts() -> None:
    """listing.md → 各语言文件夹里的 *.txt（不带结尾换行，直接复制粘贴到后台）"""
    from check_listing import parse
    data = parse((REPO / 'store/listing.md').read_text(encoding='utf-8'))
    for lang in LANGS:
        play = data['google_play'].get(lang)
        app = data['app_store'].get(lang)
        if not play or not app:
            print('缺文案', lang)
            continue
        write_play(lang, play, PLAY_LOCALE[lang])
        write_app(lang, app, APPSTORE_LOCALE[lang])
    for name, src, locale in PLAY_EXTRA:
        own = data['google_play'].get(locale) or data['google_play'].get(src)  # listing.md may hold its own text for it
        if own:
            write_play(name, own, locale)
    for name, src, locale in APPSTORE_EXTRA:
        if src in data['app_store']:
            write_app(name, data['app_store'][src], locale)
    md = (REPO / 'store/listing.md').read_text(encoding='utf-8')
    notes = release_notes(md)
    if notes.get('en'):
        for name, src in [(l, l) for l in LANGS] + [(n, s) for n, s, _ in PLAY_EXTRA + APPSTORE_EXTRA]:
            text = notes.get(src.split('_MX')[0]) or notes['en']
            for store in ('google_play', 'app_store_6.9'):
                if (OUT / store / name).is_dir():
                    (OUT / store / name / 'release_notes.txt').write_text(text, encoding='utf-8')
    review = review_notes(md)
    if review and (OUT / 'app_store_6.9').is_dir():
        (OUT / 'app_store_6.9' / 'review_notes.txt').write_text(review, encoding='utf-8')
    print('文案', len(LANGS), '种语言，另加', ', '.join(x[2] for x in PLAY_EXTRA), '(Play)', ', '.join(x[2] for x in APPSTORE_EXTRA), '(App Store)',
          f'; release notes {len(notes)}' if notes else '; no release notes', '; review notes' if review else '; no review notes')


def release_notes(md: str) -> dict:
    """listing.md "## Release notes": **<lang>** followed by a fenced block; {} when the section is missing"""
    if '## Release notes' not in md:
        return {}
    part = md.split('## Release notes', 1)[1].split('\n## ', 1)[0]
    out = {}
    for chunk in part.split('\n**')[1:]:
        lang, rest = chunk.split('**', 1)
        if '```' in rest:
            out[lang.strip()] = rest.split('```', 1)[1].split('\n', 1)[1].split('```', 1)[0].strip()
    return out


def review_notes(md: str) -> str:
    """The fenced block under listing.md "### Review notes" (English); '' when there is none"""
    if '### Review notes' not in md:
        return ''
    part = re.split(r'\n#{2,3} ', md.split('### Review notes', 1)[1], maxsplit=1)[0]
    if '```\n' not in part:
        return ''
    return part.split('```\n', 1)[1].split('\n```', 1)[0]


def write_play(name: str, play: dict, locale: str) -> None:
    folder = OUT / 'google_play' / name
    folder.mkdir(parents=True, exist_ok=True)
    (folder / 'locale.txt').write_text(locale, encoding='utf-8')
    for k, v in play.items():
        (folder / f'{k}.txt').write_text(v, encoding='utf-8')


def write_app(name: str, app: dict, locale: str) -> None:
    folder = OUT / 'app_store_6.9' / name
    folder.mkdir(parents=True, exist_ok=True)
    (folder / 'locale.txt').write_text(locale, encoding='utf-8')
    for k, field in APPSTORE_FIELDS.items():
        (folder / f'{field}.txt').write_text(app.get(k, ''), encoding='utf-8')


if __name__ == '__main__':
    main()
