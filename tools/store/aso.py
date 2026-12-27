"""ASO research in both stores (docs/17): who ranks, what people search, whether our words are searched, where we rank.

Python 3.9+, no installs, no account, runs anywhere. Only genre words leave this machine, never our game's name.

  python3 tools/store/aso.py peers   [lang...]          who ranks for store/aso.json "terms" in each market, with names, subtitles
                                                        and sizes, plus the words most of those names share
  python3 tools/store/aso.py suggest <lang> <term...>   what both stores suggest for a term
  python3 tools/store/aso.py demand  <lang> <term...>   letters typed before the store offers the term (fewer = searched more)
                                                        and how big the first results are (smaller = easier to reach page one)
  python3 tools/store/aso.py check   [lang...]          every keyword of store/listing.md, and the name, against the suggestions;
                                                        exit 1 when a word is suggested by neither store
  python3 tools/store/aso.py rank    [lang...] [--save] our place for each term; --save writes store/aso-ranks/<date>.json, and
                                                        every run prints the change against the last saved file

Options: --fresh ignores the week-old cache in store/.aso-cache/.
Apple refuses an address after a few hundred calls (HTTP 403 / 429). A word it did not answer is "?" (unknown), never "no":
run the command again later, answered calls come from the cache.
"""
import collections
import datetime
import hashlib
import html
import json
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_listing  # noqa: E402
import game as this  # noqa: E402

ROOT = this.ROOT
CACHE = ROOT / 'store/.aso-cache'
RANKS = ROOT / 'store/aso-ranks'
WEEK = 7 * 86400
UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
# listing language -> (country, Google Play hl, Apple storefront; None = no App Store there)
MARKETS = {
    'en': ('us', 'en', 143441), 'en_GB': ('gb', 'en-GB', 143444), 'es_MX': ('mx', 'es-419', 143468), 'es': ('es', 'es', 143454),
    'zh_CN': ('sg', 'zh-CN', 143464), 'zh_TW': ('tw', 'zh-TW', 143470), 'ja': ('jp', 'ja', 143462),
    'ko': ('kr', 'ko', 143466), 'de': ('de', 'de', 143443), 'fr': ('fr', 'fr', 143442), 'pt': ('br', 'pt-BR', 143503),
    'it': ('it', 'it', 143450), 'ru': ('ru', 'ru', 143469), 'tr': ('tr', 'tr', 143480), 'id': ('id', 'id', 143476),
    'vi': ('vn', 'vi', 143471), 'th': ('th', 'th', 143475), 'hi': ('in', 'hi', 143467), 'ar': ('sa', 'ar', 143479),
    'bn': ('bd', 'bn', None),
}
fresh = False


class NoAnswer(Exception):
    """The store refused or did not answer: unknown, not "no result"."""


def fetch(url: str, headers: dict, data: bytes = None) -> str:
    key = CACHE / hashlib.sha1(repr((url, sorted(headers.items()), data)).encode()).hexdigest()
    if not fresh and key.exists() and time.time() - key.stat().st_mtime < WEEK:
        return key.read_text(encoding='utf-8')
    err = ''
    for wait in (0, 2, 5):
        time.sleep(wait)
        try:
            req = urllib.request.Request(url, data=data, headers={'User-Agent': UA, **headers})
            with urllib.request.urlopen(req, timeout=15) as r:
                text = r.read().decode('utf-8', 'replace')
            CACHE.mkdir(parents=True, exist_ok=True)
            key.write_text(text, encoding='utf-8')
            return text
        except OSError as e:
            err = str(e)
    raise NoAnswer(err)


def play_suggest(lang: str, term: str) -> list:
    country, hl, _ = MARKETS[lang]
    inner = json.dumps([[None, [term], [10], [2], 4]], ensure_ascii=False)
    body = urllib.parse.urlencode({'f.req': json.dumps([[['IJ4APc', inner]]], ensure_ascii=False)}).encode()
    text = fetch(f'https://play.google.com/_/PlayStoreUi/data/batchexecute?rpcids=IJ4APc&hl={hl}&gl={country.upper()}',
                 {'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8'}, body)
    m = re.search(r'\["wrb\.fr","IJ4APc",(null|"(?:[^"\\]|\\.)*")', text)
    if not m:
        raise NoAnswer('unexpected Google Play answer')
    found = json.loads(json.loads(m.group(1)) or '[]')
    return [x[0] for x in ((found[0] or [[]])[0] or [])] if found else []


def apple_suggest(lang: str, term: str) -> list:
    front = MARKETS[lang][2]
    text = fetch('https://search.itunes.apple.com/WebObjects/MZSearchHints.woa/wa/hints?clientApplication=Software&term='
                 + urllib.parse.quote(term), {'X-Apple-Store-Front': f'{front},29'})
    if '<plist' not in text:
        raise NoAnswer('unexpected App Store answer')
    return [html.unescape(x) for x in re.findall(r'<key>term</key>\s*<string>(.*?)</string>', text)]


def play_search(lang: str, term: str) -> list:
    """[{id, name}] in the store's order (about 30)"""
    country, hl, _ = MARKETS[lang]
    text = fetch(f'https://play.google.com/store/search?q={urllib.parse.quote(term)}&c=apps&hl={hl}&gl={country.upper()}', {})
    out = {}
    for m in re.finditer(r'href="/store/apps/details\?id=([\w.]+)"(.*?)(?=href="/store/apps/details\?id=|$)', text, re.S):
        name = re.search(r'<span class="DdYX5">(.*?)</span>', m.group(2)) or re.search(r'class="[^"]*vWM94c[^"]*">(.*?)<', m.group(2))
        if m.group(1) not in out or name:
            out.setdefault(m.group(1), html.unescape(name.group(1)) if name else '')
    if not out and 'store/apps' not in text:
        raise NoAnswer('unexpected Google Play page')
    return [{'id': k, 'name': v} for k, v in out.items()]


def play_app(lang: str, app: str) -> dict:
    """Installs and short description of one app page"""
    country, hl, _ = MARKETS[lang]
    text = fetch(f'https://play.google.com/store/apps/details?id={app}&hl={hl}&gl={country.upper()}', {})
    name = re.search(r'<h1[^>]*>(.*?)</h1>', text, re.S)
    size = re.search(r'>([\d.,]+\s?[^\d<>]{0,12}\+)</div>', text)
    short = re.search(r'<meta (?:name="description" content="([^"]*)"|content="([^"]*)" name="description"|itemprop="description" content="([^"]*)")', text)
    return {'name': html.unescape(re.sub('<[^>]+>', '', name.group(1))) if name else '',
            'size': size.group(1) if size else '?', 'sub': html.unescape(next(filter(None, short.groups()), '')) if short else ''}


def apple_search(lang: str, term: str) -> list:
    """[{id, name, sub, ratings}] in the store's order: the store's own search, else the public Search API (no subtitles)"""
    country, _, front = MARKETS[lang]
    try:
        d = json.loads(fetch('https://search.itunes.apple.com/WebObjects/MZStore.woa/wa/search?clientApplication=Software&term='
                             + urllib.parse.quote(term),
                             {'X-Apple-Store-Front': f'{front},29', 'User-Agent': 'AppStore/3.0 iOS/17.0 model/iPhone14,2 (6; dt:300)'}))
        ids = [str(x['id']) for b in d.get('pageData', {}).get('bubbles') or [] for x in b['results'] if x.get('entity') == 'software']
        info = d.get('storePlatformData', {}).get('native-search-lockup', {}).get('results', {})
        if ids:
            return [{'id': i, 'name': info.get(i, {}).get('name', ''), 'sub': info.get(i, {}).get('subtitle', ''),
                     'ratings': info.get(i, {}).get('userRating', {}).get('ratingCount', 0) if i in info else None} for i in ids]
    except (NoAnswer, ValueError):
        pass
    try:
        d = json.loads(fetch('https://itunes.apple.com/search?' + urllib.parse.urlencode(
            {'term': term, 'country': country, 'entity': 'software', 'genreId': 6014, 'limit': 100}), {}))
    except ValueError:
        raise NoAnswer('unexpected App Store answer') from None
    return [{'id': str(a['trackId']), 'name': a['trackName'], 'sub': '', 'ratings': a.get('userRatingCount', 0)} for a in d['results']]


def ask(jobs: list, workers: int) -> list:
    """Runs (function, *args) jobs; an unanswered one gives None"""
    def one(job):
        try:
            return job[0](*job[1:])
        except NoAnswer:
            return None
    with ThreadPoolExecutor(workers) as ex:
        return list(ex.map(one, jobs))


def norm(s: str) -> str:
    """Case, accents of Latin letters, spaces and punctuation don't count; marks of other scripts do"""
    out = []
    for c in unicodedata.normalize('NFKD', s.lower()):
        if unicodedata.combining(c) and 0x300 <= ord(c) <= 0x36f:
            continue
        if c.isalnum() or unicodedata.category(c).startswith('M'):
            out.append(c)
    return unicodedata.normalize('NFKC', ''.join(out))


def suggested(term: str, found) -> str:
    return '?' if found is None else 'yes' if any(norm(term) in norm(x) for x in found) else 'no'


def shared(lang: str, texts: list) -> list:
    """[(word, in how many texts)], most common first. Languages without spaces: the longest runs of 2-8 characters instead"""
    count = collections.Counter()
    for t in texts:
        runs = set(check_listing.words(t))
        if lang in check_listing.UNSPACED:
            runs = {r[i:j] for r in runs for i in range(len(r)) for j in ([len(r)] if r.isascii() else range(i + 2, min(len(r), i + 8) + 1))
                    if not r.isascii() or i == 0}
        count.update(runs)
    top = [(w, n) for w, n in count.items() if n > 1]
    if lang in check_listing.UNSPACED:
        top = [(w, n) for w, n in top if not any(w != x and w in x and n <= m for x, m in top)]
    return sorted(top, key=lambda x: (-x[1], -len(x[0])))[:24]


def terms() -> dict:
    f = ROOT / 'store/aso.json'
    got = {k: v for k, v in json.loads(f.read_text(encoding='utf-8'))['terms'].items() if v}
    if not got:
        sys.exit('store/aso.json: write the genre searches of each market into "terms" first (docs/17 §2)')
    return got


def pick(langs: list, have) -> list:
    bad = [x for x in langs if x not in MARKETS]
    if bad:
        sys.exit(f'unknown language {bad}; one of {", ".join(MARKETS)}')
    return [x for x in (langs or MARKETS) if x in have]


def peers(langs: list) -> int:
    todo = terms()
    for lang in pick(langs, todo):
        both = [('Google Play', play_search)] + ([('App Store', apple_search)] if MARKETS[lang][2] else [])
        print(f'\n===== {lang} ({MARKETS[lang][0]}): {" | ".join(todo[lang])}')
        texts = []
        for store, search in both:
            results = ask([(search, lang, t) for t in todo[lang]], 4 if search is play_search else 2)
            score, info = collections.Counter(), {}
            for t, r in zip(todo[lang], results):
                if r is None:
                    print(f'  ! {store} did not answer for "{t}": run again later')
                for i, a in enumerate((r or [])[:12]):
                    score[a['id']] += 12 - i
                    info.setdefault(a['id'], a)
            top = [i for i, _ in score.most_common(12)]
            if search is play_search:
                for i, page in zip(top, ask([(play_app, lang, i) for i in top], 5)):
                    info[i] = {**info[i], **{k: v for k, v in (page or {}).items() if v}}
            print(f'  {store}')
            for i in top:
                a = info[i]
                size = a.get('size') or (f"{a['ratings']:,} ratings" if a.get('ratings') is not None else '?')
                print(f"    {a['name']}  [{size}]  {a.get('sub', '')[:90]}  ({i})")
                texts.append(a['name'] + ' | ' + (a.get('sub', '') if store == 'App Store' else ''))
        print('  shared words: ' + ', '.join(f'{w} {n}' for w, n in shared(lang, texts)))
    return 0


def suggest(lang: str, words: list) -> int:
    for t in words:
        print(t)
        print('  Google Play: ' + (' | '.join(p) if (p := ask([(play_suggest, lang, t)], 1)[0]) else '?' if p is None else '-'))
        if MARKETS[lang][2]:
            print('  App Store:   ' + (' | '.join(a) if (a := ask([(apple_suggest, lang, t)], 1)[0]) else '?' if a is None else '-'))
    return 0


def demand(lang: str, words: list) -> int:
    def letters(fn, t):
        for n in range(1 if ord(t[0]) > 0x2e80 else 2, len(t) + 1):
            if n < len(t) and t[n - 1] == ' ':
                continue
            found = ask([(fn, lang, t[:n])], 1)[0]
            if found is None:
                return '?'
            if any(norm(x) == norm(t) for x in found):
                return str(n)
        return 'not offered'
    print('| Term | Letters, Google Play | Letters, App Store | First 5 on Google Play | First 5 on the App Store (ratings) |\n|---|---|---|---|---|')
    for t in words:
        gp = (ask([(play_search, lang, t)], 1)[0] or [])[:5]
        sizes = ' · '.join((p or {}).get('size', '?') for p in ask([(play_app, lang, a['id']) for a in gp], 5))
        ios = (ask([(apple_search, lang, t)], 1)[0] or [])[:5] if MARKETS[lang][2] else []
        rated = ' · '.join('?' if a['ratings'] is None else f"{a['ratings']:,}" for a in ios)
        print(f"| {t} | {letters(play_suggest, t)} | {letters(apple_suggest, t) if MARKETS[lang][2] else '-'} | {sizes or '?'} | {rated or '?'} |", flush=True)
    return 0


def brand() -> set:
    return {norm(v) for v in this.game()['name'].values()}


def name_parts(phrases: list) -> list:
    """Each genre phrase of a name and its shorter runs of two or more words, longest first. Chinese and Japanese write a phrase
    without spaces, so there every run between two spaces is a phrase of its own"""
    out = []
    for p in phrases:
        ws = p.split()
        least = 1 if re.search('[\u3040-\u30ff\u4e00-\u9fff]', p) else min(len(ws), 2)
        out += [' '.join(ws[i:i + n]) for n in range(len(ws), least - 1, -1) for i in range(len(ws) - n + 1)]
    return list(dict.fromkeys(out))


def check(langs: list) -> int:
    app = check_listing.parse((ROOT / 'store/listing.md').read_text(encoding='utf-8'))['app_store']
    own, bad, unknown = brand(), 0, 0
    rows = []
    for lang in pick(langs, app):
        f = app[lang]
        genre = [p.strip() for p in re.split(r'[:：|–—]|\s-\s', f.get('Name', '')) if p.strip() and norm(p) not in own]
        rows += [(lang, 'name', p) for p in name_parts(genre)] + [(lang, 'keyword', k) for k in f.get('Keywords', '').split(',') if k]
    play = ask([(play_suggest, lang, t) for lang, _, t in rows], 6)
    ios = ask([(apple_suggest if MARKETS[lang][2] else (lambda *_: []), lang, t) for lang, _, t in rows], 3)
    by = collections.defaultdict(list)
    for (lang, kind, t), p, a in zip(rows, play, ios):
        by[lang].append((kind, t, suggested(t, p), suggested(t, a) if MARKETS[lang][2] else 'no'))
    print('| Market | Searched phrase in the name | Words | On Google Play | On the App Store | Unknown | Suggested nowhere |\n|---|---|---|---|---|---|---|')
    for lang, got in by.items():
        names = [x for x in got if x[0] == 'name']  # one searched run is enough for the name
        best = next((x for x in names if 'yes' in x[2:]), None) or next((x for x in names if '?' in x[2:]), None) or (names or [None])[0]
        got = ([best] if best else []) + [x for x in got if x[0] != 'name']
        none = [f'{t} ({kind})' for kind, t, p, a in got if p == a == 'no']
        maybe = [t for _, t, p, a in got if 'yes' not in (p, a) and '?' in (p, a)]
        bad, unknown = bad + len(none), unknown + len(maybe)
        print(f"| {lang} | {best[1] if best and 'yes' in best[2:] else '-'} | {len(got)} | {sum(p == 'yes' for _, _, p, _ in got)} | {sum(a == 'yes' for *_, a in got)} "
              f"| {', '.join(maybe) or '-'} | {', '.join(none) or '-'} |")
    print(f'{bad} words are suggested by neither store' + (f'; {unknown} unknown (a store did not answer: run again later)' if unknown else ''))
    return 1 if bad or unknown else 0


def rank(langs: list, save: bool) -> int:
    todo, package = terms(), this.package_name()
    ios_id = str(this.game()['ios'].get('appStoreId') or '')
    if not ios_id:
        print('! ios.appStoreId is empty (game.local.json): only Google Play is measured')
    saved = sorted(RANKS.glob('*.json')) if RANKS.exists() else []
    today = f'{datetime.date.today()}'
    last = json.loads(saved[-1].read_text(encoding='utf-8')) if saved else {}
    now = {}
    if saved:
        print(f'before: {saved[-1].stem}')

    def place(results, own):
        if results is None:
            return '?'
        return next((i + 1 for i, a in enumerate(results) if a['id'] == own), f'>{len(results)}')
    print('| Market | Term | Google Play | App Store |\n|---|---|---|---|')
    for lang in pick(langs, todo):
        ts = todo[lang]
        play = [place(r, package) for r in ask([(play_search, lang, t) for t in ts], 4)]
        ios = [place(r, ios_id) for r in ask([(apple_search, lang, t) for t in ts], 2)] if ios_id and MARKETS[lang][2] else ['-'] * len(ts)
        for t, p, a in zip(ts, play, ios):
            now.setdefault(lang, {})[t] = {'play': p, 'ios': a}
            old = last.get(lang, {}).get(t, {})
            cell = [f'{v} (was {old[k]})' if k in old and old[k] != v else str(v) for k, v in (('play', p), ('ios', a))]
            print(f'| {lang} | {t} | {cell[0]} | {cell[1]} |')
    if save:
        RANKS.mkdir(exist_ok=True)
        out = RANKS / f'{today}.json'
        prev = json.loads(out.read_text(encoding='utf-8')) if out.exists() else {}
        out.write_text(json.dumps({**prev, **now}, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
        print(f'saved {out.relative_to(ROOT)}')
    return 0


def main(argv: list) -> int:
    global fresh
    fresh = '--fresh' in argv
    args = [a for a in argv if not a.startswith('--')]
    cmd, rest = (args[0], args[1:]) if args else ('', [])
    if cmd in ('suggest', 'demand') and len(rest) > 1 and rest[0] in MARKETS:
        return (suggest if cmd == 'suggest' else demand)(rest[0], rest[1:])
    if cmd in ('peers', 'check'):
        return (peers if cmd == 'peers' else check)(rest)
    if cmd == 'rank':
        fresh = True
        return rank(rest, '--save' in argv)
    print(__doc__)
    return 2


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
