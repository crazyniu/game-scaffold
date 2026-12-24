"""Google Play Developer API client: in-app products and the data safety form by script instead of clicks.

The key belongs to a service account. Play Console -> Users and permissions gives that account, per app, "View app
information" and "Manage store presence" (which includes the policy declarations).
It never goes into a repository: ~/.config/littlejoy/play-api.json (or $PLAY_KEY).
The package name comes from the untracked game.local.json (tools/store/game.py).
Tokens: an RS256 JWT signed with node's crypto (no pip installs) traded for a one-hour OAuth token.

Usage (Python 3.9+, node on PATH; the package defaults to this game's android.packageName):
  python3 tools/store/play.py get <path>                 GET a path under applications/<package>/ and print the JSON
  python3 tools/store/play.py state [package]            one-time products (states, USD price, listing languages)
                                                         and the production track's countries
  python3 tools/store/play.py products [--apply]         create / update the one-time products from economy.json
                                                         iap.products (ids without prefix, USD prices converted by
                                                         Play to every region) with store/iap.json texts, then
                                                         activate them. Dry run unless --apply
  python3 tools/store/play.py data-safety [--apply] [csv]
                                                         send the data safety form (default store/data_safety.csv:
                                                         the CSV format of Play Console's own export)
Not covered by the API, done in the web console: production countries (the API can only read them), the
content rating questionnaire, ads / target audience declarations.
"""
import base64
import csv
import io
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import game as this  # noqa: E402

ROOT = this.ROOT
API = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/'
SCOPE = 'https://www.googleapis.com/auth/androidpublisher'

# Play listing language -> store/iap.json language (the same 20 languages as the Play store listing)
LANGS = {
    'en-US': 'en', 'zh-CN': 'zh_CN', 'zh-TW': 'zh_TW', 'zh-HK': 'zh_TW', 'ja-JP': 'ja', 'ko-KR': 'ko',
    'de-DE': 'de', 'fr-FR': 'fr', 'es-ES': 'es', 'es-419': 'es', 'pt-BR': 'pt', 'it-IT': 'it', 'ru-RU': 'ru',
    'tr-TR': 'tr', 'id': 'id', 'bn-BD': 'bn', 'vi': 'vi', 'th': 'th', 'hi-IN': 'hi', 'ar': 'ar',
}
OPTION = 'buy'  # the one purchase option of every product; legacy compatible, so getOneTimePurchaseOfferDetails() sees it

_token = {'value': '', 'until': 0.0}


def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b'=').decode()


def token() -> str:
    if os.environ.get('PLAY_TOKEN'):  # a ready OAuth token with the androidpublisher scope
        return os.environ['PLAY_TOKEN']
    if _token['value'] and time.time() < _token['until']:
        return _token['value']
    key = this.key_file('PLAY_KEY', 'play-api.json', 'the key of the Google Play service account')
    email = json.loads(key.read_text()).get('client_email')
    if not email:
        sys.exit('the key of the Google Play service account has no "client_email": is it another kind of key?')
    now = int(time.time())
    head = b64url(json.dumps({'alg': 'RS256', 'typ': 'JWT'}).encode())
    body = b64url(json.dumps({'iss': email, 'scope': SCOPE, 'aud': 'https://oauth2.googleapis.com/token',
                              'iat': now, 'exp': now + 3600}).encode())
    signing = f'{head}.{body}'
    sig = subprocess.run(
        ['node', '-e', "const c=require('crypto'),f=require('fs');const k=JSON.parse(f.readFileSync(process.argv[2]))"
         ".private_key;process.stdout.write(c.sign('sha256',Buffer.from(process.argv[1]),k).toString('base64url'))",
         signing, str(key)], check=True, capture_output=True, text=True).stdout
    form = urllib.parse.urlencode({'grant_type': 'urn:ietf:params:oauth:grant-type:jwt-bearer',
                                   'assertion': f'{signing}.{sig}'}).encode()
    with urllib.request.urlopen(urllib.request.Request('https://oauth2.googleapis.com/token', data=form),
                                timeout=60) as r:
        got = json.loads(r.read().decode())
    _token.update(value=got['access_token'], until=now + int(got.get('expires_in', 3600)) - 300)
    return _token['value']


class ApiError(Exception):
    def __init__(self, status: int, body: str, method: str, path: str):
        super().__init__(f'{method} {path} -> {status}: {body[:1500]}')
        self.status, self.body = status, body


def call(method: str, path: str, body=None, **params):
    url = (path if path.startswith('http') else API + path)
    if params:
        url += '?' + urllib.parse.urlencode(params)
    data = json.dumps(body).encode() if body is not None else None
    for attempt in range(4):
        req = urllib.request.Request(url, data=data, method=method, headers={
            'Authorization': 'Bearer ' + token(), 'Content-Type': 'application/json'})
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                raw = r.read().decode()
                return json.loads(raw) if raw else {}
        except urllib.error.HTTPError as e:
            text = e.read().decode(errors='replace')
            if e.code in (429, 500, 502, 503) and attempt < 3:
                time.sleep(3 * (attempt + 1))
                continue
            raise ApiError(e.code, text, method, path) from None
    raise RuntimeError('unreachable')


def money(usd: str) -> dict:
    """'$0.99' -> Money (units as a string, nanos as an int)."""
    cents = round(float(usd.lstrip('$')) * 100)
    return {'currencyCode': 'USD', 'units': str(cents // 100), 'nanos': (cents % 100) * 10_000_000}


def usd_of(m: dict) -> str:
    return f"${int(m.get('units') or 0) + (m.get('nanos') or 0) / 1e9:.2f}"


def wanted() -> list:
    """The products this repo wants: economy.json order, store/iap.json texts."""
    eco, texts = this.economy(), this.read('store/iap.json')
    out = []
    for p in eco['iap']['products']:
        t = texts[p['id']]
        listings = [{'languageCode': lc, 'title': t[k]['name'], 'description': t[k]['description']}
                    for lc, k in LANGS.items()]
        for l in listings:
            if len(l['title']) > 55 or len(l['description']) > 200:
                sys.exit(f"{p['id']} {l['languageCode']}: title max 55, description max 200 characters")
        out.append({'id': p['id'], 'price': p['price'], 'noAds': bool(p.get('noAds')), 'listings': listings})
    return out


def get_product(pkg: str, pid: str):
    try:
        return call('GET', f'{pkg}/oneTimeProducts/{pid}')
    except ApiError as e:
        if e.status == 404:
            return None
        raise


def option_of(prod: dict) -> dict:
    opts = prod.get('purchaseOptions') or []
    return next((o for o in opts if o.get('purchaseOptionId') == OPTION), opts[0] if opts else {})


def state(pkg: str) -> None:
    got = call('GET', f'{pkg}/oneTimeProducts', pageSize=100)
    prods = got.get('oneTimeProducts', [])
    print('one-time products', len(prods))
    for p in prods:
        for o in p.get('purchaseOptions', []):
            us = next((c['price'] for c in o.get('regionalPricingAndAvailabilityConfigs', [])
                       if c.get('regionCode') == 'US'), None)
            print(f"  {p['productId']:<14} {o.get('purchaseOptionId'):<8} {o.get('state'):<10} "
                  f"US {usd_of(us) if us else '-'}  regions {len(o.get('regionalPricingAndAvailabilityConfigs', []))}"
                  f"  legacy {o.get('buyOption', {}).get('legacyCompatible')}")
        print('    listings', sorted(l['languageCode'] for l in p.get('listings', [])))
    edit = call('POST', f'{pkg}/edits', {})
    try:
        ca = call('GET', f"{pkg}/edits/{edit['id']}/countryAvailability/production")
        countries = ca.get('countries', [])
        print('production countries', len(countries), 'restOfWorld', ca.get('restOfWorld'),
              'CN in list' if any(c.get('countryCode') == 'CN' for c in countries) else 'no CN')
    except ApiError as e:
        print('production countries', e.status, e.body[:200])
    finally:
        call('DELETE', f"{pkg}/edits/{edit['id']}")


def products(pkg: str, apply: bool) -> None:
    want = wanted()
    conv_cache: dict = {}

    def converted(usd: str) -> dict:
        if usd not in conv_cache:
            conv_cache[usd] = call('POST', f'{pkg}/pricing:convertRegionPrices', {'price': money(usd)})
        return conv_cache[usd]

    changes, to_activate = 0, []
    for w in want:
        cur = get_product(pkg, w['id'])
        conv = converted(w['price'])
        regions = [{'regionCode': code, 'price': c['price'], 'availability': 'AVAILABLE'}
                   for code, c in sorted(conv.get('convertedRegionPrices', {}).items())]
        other = conv.get('convertedOtherRegionsPrice', {})
        option = {
            'purchaseOptionId': OPTION,
            'buyOption': {'legacyCompatible': True, 'multiQuantityEnabled': False},
            'regionalPricingAndAvailabilityConfigs': regions,
            'newRegionsConfig': {'usdPrice': other.get('usdPrice') or money(w['price']),
                                 'eurPrice': other.get('eurPrice'), 'availability': 'AVAILABLE'},
        }
        body = {'packageName': pkg, 'productId': w['id'], 'listings': w['listings'], 'purchaseOptions': [option]}
        mask = []
        if cur is None:
            what = f"create ({w['price']}, {len(regions)} regions, {len(w['listings'])} languages)"
            mask = ['listings', 'purchaseOptions']
        else:
            have = {l['languageCode']: (l.get('title'), l.get('description')) for l in cur.get('listings', [])}
            if have != {l['languageCode']: (l['title'], l['description']) for l in w['listings']}:
                mask.append('listings')
            o = option_of(cur)
            us = next((c['price'] for c in o.get('regionalPricingAndAvailabilityConfigs', [])
                       if c.get('regionCode') == 'US'), None)
            if not us or usd_of(us) != w['price'] or not o.get('buyOption', {}).get('legacyCompatible'):
                mask.append('purchaseOptions')
            what = ('update ' + ','.join(mask)) if mask else 'up to date'
            if o.get('state') != 'ACTIVE' and o.get('purchaseOptionId'):
                to_activate.append((w['id'], o['purchaseOptionId']))
        print(f"  {w['id']:<14} {'non-consumable' if w['noAds'] else 'consumable':<14} {what}")
        if not mask:
            continue
        changes += 1
        if apply:
            got = call('PATCH', f"{pkg}/oneTimeProducts/{w['id']}", body, updateMask=','.join(mask),
                       allowMissing='true', **{'regionsVersion.version': conv['regionVersion']['version']})
            o = option_of(got)
            if o.get('state') != 'ACTIVE' and (w['id'], OPTION) not in to_activate:
                to_activate.append((w['id'], o.get('purchaseOptionId') or OPTION))
        elif cur is None:
            to_activate.append((w['id'], OPTION))
    if to_activate:
        print('  activate', ', '.join(f'{p}/{o}' for p, o in to_activate))
        if apply:
            reqs = [{'activatePurchaseOptionRequest': {'packageName': pkg, 'productId': p, 'purchaseOptionId': o}}
                    for p, o in to_activate]
            call('POST', f'{pkg}/oneTimeProducts/-/purchaseOptions:batchUpdateStates', {'requests': reqs})
    n = changes + (1 if to_activate else 0)
    print(f"{'applied' if apply else 'dry run: would make'} {n} change(s)")


def data_safety(pkg: str, path: Path, apply: bool) -> None:
    text = path.read_text(encoding='utf-8')
    rows = list(csv.reader(io.StringIO(text)))
    answered = [r for r in rows[1:] if len(r) > 2 and r[2].strip()]
    types = sorted({r[1] for r in answered if r[0].startswith('PSL_DATA_TYPES_')})
    print(f'{path.name}: {len(rows) - 1} rows, {len(answered)} answered; data types {", ".join(types)}')
    if not apply:
        print('dry run: would send the form')
        return
    call('POST', f'{pkg}/dataSafety', {'safetyLabels': text})
    print('applied: data safety form sent')


def main() -> None:
    args = sys.argv[1:]
    apply = '--apply' in args
    args = [a for a in args if a != '--apply']
    if not args:
        sys.exit(__doc__)
    cmd, rest = args[0], args[1:]
    if cmd == 'get' and rest:
        print(json.dumps(call('GET', f'{this.package_name()}/{rest[0].lstrip("/")}'), ensure_ascii=False, indent=1))
    elif cmd == 'state':
        state(rest[0] if rest else this.package_name())
    elif cmd == 'products':
        products(this.package_name(), apply)
    elif cmd == 'data-safety':
        data_safety(this.package_name(), Path(rest[0]) if rest else ROOT / 'store' / 'data_safety.csv', apply)
    else:
        sys.exit(__doc__)


if __name__ == '__main__':
    try:
        main()
    except ApiError as e:
        sys.exit(str(e))
