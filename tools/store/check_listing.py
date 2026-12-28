"""Store listing check: reads store/listing.md and reports every field that breaks a store limit or an ASO rule (docs/17 §4).

Usage: python3 tools/store/check_listing.py
Limits: App Store name 30, subtitle 30, keywords 100 (characters, not bytes), promotional text 170, description 4000;
Google Play title 30, short description 80, full description 4000. Also:
  - no space after a comma in the keywords;
  - no word twice across an App Store name, subtitle and keywords (the store joins the three), and no keyword shared by English
    and Spanish (Mexico): the U.S. store reads both;
  - no price word in the App Store name, subtitle, keywords or promotional text (App Review 2.3.7), or in the Google Play title and
    short description (its metadata policy);
  - no emoji; the count in each Google Play full description heading matches its body.
Store rules change: check again in the consoles before submitting. Whether people search the words: tools/store/aso.py check.
"""
import json
import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
LIMITS = {'Name': 30, 'Subtitle': 30, 'Keywords': 100, 'Promotional Text': 170}
# The app's languages; each needs its texts in both stores
LANGS = json.loads((REPO / 'game.json').read_text(encoding='utf-8'))['languages']['app']
APPSTORE = LANGS
# Google Play pages that may have a text of their own in listing.md; without one export.py gives them the text of es and zh_TW
PLAY_ONLY = ['es-419', 'zh-HK']
# Colour emoji, misc symbols, variation selectors; arrows, • and ● are accepted by the App Store
EMOJI = re.compile('[\U0001F000-\U0001FAFF\u2600-\u27BF\u2B00-\u2BFF\u231A-\u23FF\uFE0F\u20E3\u200D]')
# "Free" in the shipped languages; words with spaces around them match whole, the others anywhere
PRICE = re.compile(r'\b(?:free|gratis|gratuit\w*|kostenlos\w*|umsonst|grátis|ücretsiz\w*|bedava|percuma)\b'
                   r'|免费|免費|不用錢|無料|무료|бесплатн\w*|miễn phí|ฟรี|मुफ़्त|मुफ्त|फ्री|फ़्री|مجان\w*|ফ্রি|বিনামূল্যে', re.I)
# Small words that may stand twice
STOP = set('a an and the of to in for with de da do das dos del della di la le les el los las un une en et y e i o und mit der die das '
           'и в на ve ile dan và का की के और ও من و في'.split())
# Written without spaces: a keyword is a repeat when it stands inside the name or subtitle
UNSPACED = ('zh_CN', 'zh_TW', 'ja', 'th')


def emojis(text: str) -> str:
    return ''.join(dict.fromkeys(EMOJI.findall(text)))


def words(text: str) -> list:
    """Lower-case words without the small ones; Chinese, Japanese and Thai runs stay whole"""
    return [w for w in re.findall(r"[^\W_][\w\u0300-\u036f\u0900-\u0dff\u0e00-\u0e7f]*", text.lower()) if w not in STOP]


def repeats(lang: str, fields: dict) -> list:
    """Words the App Store already has from an earlier field (name, then subtitle, then keywords)"""
    name, subtitle = fields.get('Name', ''), fields.get('Subtitle', '')
    used = set(words(name))
    out = [w for w in words(subtitle) if w in used]
    used |= set(words(subtitle))
    for k in filter(None, fields.get('Keywords', '').lower().split(',')):
        ws = words(k)
        if (ws and all(w in used for w in ws)) or (lang in UNSPACED and k in f'{name}\n{subtitle}'.lower()):
            out.append(k)
        used |= set(ws)
    return list(dict.fromkeys(out))


def mx_fields(body: str) -> dict:
    """Rows of the Spanish section marked （西班牙语（墨西哥）…） for the App Store's Spanish (Mexico); {} when there are none.
    A game may write a whole section of its own instead (· `es_MX`)."""
    return dict(re.findall(r'^\| (Subtitle|Keywords)（西班牙语（墨西哥）[^|]*\| (.*?) \|(?: \d+ \|)?$', body, re.M))


def parse(text: str) -> dict:
    """listing.md split per store and language (export.py, asc.py and aso.py use it):
    {'app_store': {lang: {Name, Subtitle, Keywords, Promotional Text, Description}},
     'google_play': {lang: {title, short_description, full_description}}}"""
    app = {}
    for m in re.finditer(r'^### [^\n]*· `(\w+)`\n(.*?)(?=^### |^---$)', text, re.S | re.M):
        fields = dict(re.findall(r'^\| (Name|Subtitle|Keywords|Promotional Text) \| (.*?) \|(?: \d+ \|)?$', m.group(2), re.M))
        d = re.search(r'\*\*Description\*\*[^\n]*\n\n```\n(.*?)```', m.group(2), re.S)
        if d:
            fields['Description'] = d.group(1).rstrip('\n')
        app[m.group(1)] = fields
        mx = mx_fields(m.group(2))
        if mx:
            app[m.group(1) + '_MX'] = {**fields, **mx}
    play = text.split('\n## Google Play', 1)[1].split('\n---\n', 1)[0]
    gp = {m[0]: (m[1], m[2]) for m in re.findall(r'^\| ([\w-]+) \| (.*?) \| (.*) \|$', play, re.M)}
    full = {m[0]: m[1] for m in re.findall(r'^\*\*([\w-]+)\*\*（\d+ / 4000）\n\n```\n(.*?)\n```$', play, re.S | re.M)}
    gplay = {k: {'title': v[0], 'short_description': v[1], 'full_description': full.get(k, '')} for k, v in gp.items() if k in LANGS + PLAY_ONLY}
    return {'app_store': app, 'google_play': gplay}


def app_store_problems(app: dict) -> list:
    out = [f'no App Store text for {lang}' for lang in APPSTORE if lang not in app]
    for lang, f in app.items():
        for k, lim in {**LIMITS, 'Description': 4000}.items():
            v = f.get(k)
            if v is None:
                out.append(f'{lang} {k} is missing')
                continue
            if len(v) > lim:
                out.append(f'{lang} {k} is {len(v)} characters, limit {lim}')
            if emojis(v):
                out.append(f'{lang} {k} has emoji: {emojis(v)}')
            if k != 'Description' and (m := PRICE.search(v)):
                out.append(f'{lang} {k} has a price word (App Review 2.3.7): {m.group()}')
        if re.search(r',\s|\s,', f.get('Keywords', '')):
            out.append(f'{lang} keywords have a space beside a comma')
        if dup := repeats(lang, f):
            out.append(f'{lang} words used twice across name, subtitle and keywords: {", ".join(dup)}')
    us, mx = (set(app.get(x, {}).get('Keywords', '').lower().split(',')) - {''} for x in ('en', 'es_MX'))
    if us & mx:
        out.append(f'en and es_MX share keywords (the U.S. store reads both): {", ".join(sorted(us & mx))}')
    return out


def play_problems(text: str) -> list:
    out = []
    play = text.split('\n## Google Play', 1)[1].split('\n---\n', 1)[0]
    gp = {m[0]: (m[1], m[2]) for m in re.findall(r'^\| ([\w-]+) \| (.*?) \| (.*) \|$', play, re.M)}
    full = {m[0]: (int(m[1]), m[2]) for m in re.findall(r'^\*\*([\w-]+)\*\*（(\d+) / 4000）\n\n```\n(.*?)\n```$', play, re.S | re.M)}
    for lang in LANGS + [x for x in PLAY_ONLY if x in gp or x in full]:
        if lang not in gp:
            out.append(f'no Google Play title and short description for {lang}')
            continue
        for k, v, lim in (('title', gp[lang][0], 30), ('short description', gp[lang][1], 80)):
            if len(v) > lim:
                out.append(f'{lang} Google Play {k} is {len(v)} characters, limit {lim}')
            if emojis(v):
                out.append(f'{lang} Google Play {k} has emoji: {emojis(v)}')
            if m := PRICE.search(v):
                out.append(f'{lang} Google Play {k} has a price word (metadata policy): {m.group()}')
        if lang not in full:
            out.append(f'no Google Play full description for {lang}')
            continue
        said, body = full[lang]
        if len(body) > 4000:
            out.append(f'{lang} Google Play full description is {len(body)} characters, limit 4000')
        elif len(body) != said:
            out.append(f'{lang} Google Play full description heading says {said}, the text has {len(body)}')
    return out


def main() -> int:
    text = (REPO / 'store/listing.md').read_text(encoding='utf-8')
    data = parse(text)
    bad = app_store_problems(data['app_store']) + play_problems(text)
    if none := [x for x in PLAY_ONLY if x not in data['google_play']]:
        print(f'· {", ".join(none)}: no text of their own on Google Play, players there get the one of es / zh_TW')
    for b in bad:
        print('✗ ' + b)
    print(f'✗ {len(bad)} to fix' if bad else '✓ every store text fits its limits and the ASO rules')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
