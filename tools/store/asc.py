"""App Store Connect API client: the listing, purchases, prices and regions by script instead of clicks.

The key is a team key with the App Manager role. It never goes into a repository; a JSON file names it:
  ~/.config/littlejoy/app-store-connect.json (else ~/.appstoreconnect/config.json, or $ASC_CONFIG)
      {"keyId", "issuerId", "keyFile"}, keyFile = path of the .p8 file
Bundle id, copyright line and review contact come from the untracked game.local.json (tools/store/game.py).
Tokens are ES256 JWTs signed with node's crypto (no pip installs), valid 19 minutes, made fresh per run.

Usage (Python 3.9+, node on PATH):
  python3 tools/store/asc.py get '/v1/apps?fields[apps]=name,bundleId'   GET one path and print the JSON
  python3 tools/store/asc.py apps                                         list the account's apps
  python3 tools/store/asc.py state [bundleId]                             compact summary of one app (default: this game)
  python3 tools/store/asc.py export <bundleId> [file]                     IAP texts, prices, regions of an app as JSON
                                                                          (no file: gzip + base64 lines for a terminal)
  python3 tools/store/asc.py setup [--apply] [--contact-from=<bundleId>]
      bring this game's app (ios.bundleId) in line with the repo, dry run unless --apply:
      store/listing.md App Store texts (name, subtitle, description, keywords, promo text, review notes),
      category Games with game.json store.appleCategories, age rating, copyright, version string (game.json version), price free,
      every territory but mainland China, IAP products from economy.json with store/iap.json texts and USD prices.
      After the first release: when no version is open, a new one is made at game.json's version (the previous one
      must be out of review: App Store Connect allows one version in progress), and each locale's "What's New" comes
      from listing.md "## Release notes" (es-MX uses es; a locale without notes gets the English).
      The review contact is copied from another app of the account (store.reviewContactFrom), never printed.
      Stops while store/listing.md still has a TODO in a field it would send.
      Not covered by the API, done in the web console: App Privacy labels. Store screenshots: shots below.
  python3 tools/store/asc.py shots [--apply] [--langs=en,de,...]
      store screenshots (6.9" and 6.3" sets) of the editable version from store/images/app_store_6.9|6.3/<lang>/
      (python3 tools/store/export.py first); default English only: other locales then show the English ones.
      A regional locale without its own folder (es_MX, en_GB) takes the base language's pictures.
      Dry run unless --apply.
  python3 tools/store/asc.py bundle-id [--apply] [name]
      register ios.bundleId as an explicit iOS App ID (default name: game.json name.en before the colon) so that
      App Store Connect's New App can pick it; dry run unless --apply. Capabilities (iCloud) are added by Xcode's
      automatic signing at the first ./package.sh IPA.
  python3 tools/store/asc.py iap-shots [--apply] <png> [remove_ads=<png> ...]
      IAP review screenshots (the purchase screen, an iPhone screenshot size such as 1242x2208; other sizes FAIL with
      IMAGE_INCORRECT_DIMENSIONS): one picture for every product, per-product
      overrides by id; products that already have one are skipped. Dry run unless --apply.
"""
import base64
import hashlib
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
import check_listing  # noqa: E402
import game as this  # noqa: E402

ROOT = this.ROOT
API = 'https://api.appstoreconnect.apple.com'

_token = {'value': '', 'until': 0.0}


def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b'=').decode()


def token() -> str:
    if _token['value'] and time.time() < _token['until']:
        return _token['value']
    config = this.key_file('ASC_CONFIG', 'app-store-connect.json', 'the App Store Connect key description',
                           Path.home() / '.appstoreconnect' / 'config.json')
    cfg = json.loads(config.read_text())
    lacks = [k for k in ('keyId', 'issuerId', 'keyFile') if not cfg.get(k)]
    if lacks:
        sys.exit(f'the App Store Connect key description lacks {", ".join(lacks)}')
    key_file = os.path.expanduser(cfg['keyFile'])
    if not os.path.isfile(key_file):
        sys.exit('the .p8 file named by "keyFile" in the App Store Connect key description does not exist')
    now = int(time.time())
    head = b64url(json.dumps({'alg': 'ES256', 'kid': cfg['keyId'], 'typ': 'JWT'}).encode())
    body = b64url(json.dumps({'iss': cfg['issuerId'], 'iat': now, 'exp': now + 19 * 60,
                              'aud': 'appstoreconnect-v1'}).encode())
    signing = f'{head}.{body}'
    sig = subprocess.run(
        ['node', '-e', "const c=require('crypto'),f=require('fs');process.stdout.write(c.sign('sha256',"
         "Buffer.from(process.argv[1]),{key:f.readFileSync(process.argv[2]),dsaEncoding:'ieee-p1363'})"
         ".toString('base64url'))", signing, key_file],
        check=True, capture_output=True, text=True).stdout
    _token.update(value=f'{signing}.{sig}', until=now + 15 * 60)
    return _token['value']


class ApiError(Exception):
    def __init__(self, status: int, body: str, method: str, path: str):
        super().__init__(f'{method} {path} -> {status}: {body[:1500]}')
        self.status, self.body = status, body


def call(method: str, path: str, body=None):
    url = path if path.startswith('http') else API + path
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers={
        'Authorization': 'Bearer ' + token(), 'Content-Type': 'application/json'})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                raw = r.read().decode()
                return json.loads(raw) if raw else {}
        except urllib.error.HTTPError as e:
            text = e.read().decode(errors='replace')
            if e.code in (429, 500, 502, 503) and attempt < 3:
                time.sleep(3 * (attempt + 1))
                continue
            raise ApiError(e.code, text, method, path) from None
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            # a dropped or slow connection: repeat reads and idempotent writes; a POST may have gone through, so not it
            if method == 'POST' or attempt == 3:
                raise
            print(f'  (network: {e}; retrying {method} {path[:60]})', file=sys.stderr)
            time.sleep(5 * (attempt + 1))
    raise RuntimeError('unreachable')


def get_all(path: str) -> list:
    """GET a collection and follow links.next."""
    out, nxt = [], path
    while nxt:
        page = call('GET', nxt)
        data = page.get('data', [])
        out.extend(data if isinstance(data, list) else [data])
        nxt = page.get('links', {}).get('next')
    return out


def q(path: str, **params) -> str:
    return path + ('?' + urllib.parse.urlencode(params, safe='[],') if params else '')


def app_by_bundle(bundle: str) -> dict:
    apps = call('GET', q('/v1/apps', **{'filter[bundleId]': bundle}))['data']
    if not apps:
        sys.exit(f'no app with bundle id {bundle}')
    return apps[0]


def state(bundle: str) -> None:
    app = app_by_bundle(bundle)
    aid = app['id']
    a = app['attributes']
    print('app', aid, a.get('name'), a.get('primaryLocale'), 'contentRights', a.get('contentRightsDeclaration'))
    for info in get_all(q(f'/v1/apps/{aid}/appInfos', include='primaryCategory,primarySubcategoryOne,'
                          'primarySubcategoryTwo,secondaryCategory')):
        rel = {k: (v.get('data') or {}).get('id') for k, v in info.get('relationships', {}).items()
               if k.endswith('ategory') or 'Subcategory' in k}
        print('appInfo', info['id'], info['attributes'].get('appStoreState') or info['attributes'].get('state'), rel)
        locs = get_all(f'/v1/appInfos/{info["id"]}/appInfoLocalizations')
        print('  appInfoLocalizations', len(locs), [(l['attributes']['locale'], l['attributes'].get('name'),
                                                    l['attributes'].get('subtitle')) for l in locs][:3],
              'privacy', locs[0]['attributes'].get('privacyPolicyUrl') if locs else None)
        try:
            ar = call('GET', f'/v1/appInfos/{info["id"]}/ageRatingDeclaration')['data']
            print('  ageRating', ar['id'], json.dumps(ar['attributes'], separators=(',', ':')))
        except ApiError as e:
            print('  ageRating', e.status)
    for v in get_all(q(f'/v1/apps/{aid}/appStoreVersions', limit='5')):
        va = v['attributes']
        print('version', v['id'], va.get('platform'), va.get('versionString'), va.get('appStoreState') or
              va.get('appVersionState'), 'copyright', va.get('copyright'), 'release', va.get('releaseType'))
        locs = get_all(f'/v1/appStoreVersions/{v["id"]}/appStoreVersionLocalizations')
        print('  versionLocalizations', len(locs), sorted(l['attributes']['locale'] for l in locs))
        if locs:
            la = locs[0]['attributes']
            print('  ', la['locale'], 'support', la.get('supportUrl'), 'marketing', la.get('marketingUrl'))
        try:
            rd = call('GET', f'/v1/appStoreVersions/{v["id"]}/appStoreReviewDetail')['data']
            ra = rd['attributes'] if rd else {}
            print('  reviewDetail', bool(rd), 'contact set' if ra.get('contactEmail') else 'no contact',
                  'demoAccountRequired', ra.get('demoAccountRequired'))
        except ApiError as e:
            print('  reviewDetail', e.status)
        break
    for path in (f'/v1/apps/{aid}/appPriceSchedule', f'/v1/apps/{aid}/appAvailabilityV2'):
        try:
            d = call('GET', path)['data']
            print(path.rsplit('/', 1)[1], d['id'], json.dumps(d.get('attributes', {}), separators=(',', ':')))
        except ApiError as e:
            print(path.rsplit('/', 1)[1], e.status)
    iaps = get_all(q(f'/v1/apps/{aid}/inAppPurchasesV2', limit='50'))
    print('iaps', len(iaps))
    for p in iaps:
        pa = p['attributes']
        locs = get_all(f'/v2/inAppPurchases/{p["id"]}/inAppPurchaseLocalizations')
        print('  ', p['id'], pa.get('productId'), pa.get('inAppPurchaseType'), pa.get('state'), repr(pa.get('name')),
              'family', pa.get('familySharable'), 'locs', len(locs),
              [(l['attributes']['locale'], l['attributes'].get('name'), l['attributes'].get('description'))
               for l in locs if l['attributes']['locale'] in ('en-US', 'de-DE')])


def export(bundle: str) -> dict:
    """What another app has set (IAP texts, prices, regions, age rating) as plain data, to mirror it."""
    app = app_by_bundle(bundle)
    aid = app['id']
    out: dict = {'app': {'id': aid, **{k: app['attributes'].get(k) for k in ('name', 'contentRightsDeclaration')}}}
    try:
        sched = call('GET', f'/v1/apps/{aid}/appPriceSchedule')['data']['id']
        prices = call('GET', q(f'/v1/appPriceSchedules/{sched}/manualPrices', include='appPricePoint,territory',
                               limit='5'))
        out['appPrices'] = [{'attributes': p.get('attributes'), 'rel': {k: (v.get('data') or {}).get('id')
                             for k, v in p.get('relationships', {}).items()}} for p in prices.get('data', [])]
        out['appPricesIncluded'] = [{'type': i['type'], 'id': i['id'], 'attributes': i.get('attributes')}
                                    for i in prices.get('included', [])]
    except ApiError as e:
        out['appPrices'] = e.status
    try:
        av = call('GET', f'/v1/apps/{aid}/appAvailabilityV2')['data']['id']
        tas = get_all(q(f'/v2/appAvailabilities/{av}/territoryAvailabilities', limit='200',
                        include='territory'))
        out['territories'] = sorted((t['relationships']['territory']['data']['id'], t['attributes'].get('available'),
                                     t['attributes'].get('contentStatuses')) for t in tas)
    except ApiError as e:
        out['territories'] = e.status
    out['iaps'] = []
    for p in get_all(q(f'/v1/apps/{aid}/inAppPurchasesV2', limit='50')):
        item = {'id': p['id'], 'attributes': p['attributes'], 'locs': [
            l['attributes'] for l in get_all(f'/v2/inAppPurchases/{p["id"]}/inAppPurchaseLocalizations')]}
        try:
            sched = call('GET', f'/v2/inAppPurchases/{p["id"]}/iapPriceSchedule')['data']
            base = call('GET', f'/v1/inAppPurchasePriceSchedules/{sched["id"]}/baseTerritory')['data']['id']
            mp = call('GET', q(f'/v1/inAppPurchasePriceSchedules/{sched["id"]}/manualPrices',
                               include='inAppPurchasePricePoint,territory', limit='5'))
            item['base'] = base
            item['prices'] = [{'type': i['type'], 'id': i['id'], 'attributes': i.get('attributes')}
                              for i in mp.get('included', [])]
        except ApiError as e:
            item['prices'] = e.status
        try:
            ia = call('GET', f'/v2/inAppPurchases/{p["id"]}/inAppPurchaseAvailability')['data']
            terr = get_all(q(f'/v1/inAppPurchaseAvailabilities/{ia["id"]}/availableTerritories', limit='200'))
            item['availability'] = {**ia.get('attributes', {}), 'count': len(terr)}
            item['territoryIds'] = sorted(t['id'] for t in terr)
        except ApiError as e:
            item['availability'] = e.status
        out['iaps'].append(item)
    return out


# app language (game.json languages.app, store/listing.md) → App Store Connect locale
LOCALE = {'en': 'en-US', 'en_GB': 'en-GB', 'zh_CN': 'zh-Hans', 'zh_TW': 'zh-Hant', 'ja': 'ja', 'ko': 'ko', 'de': 'de-DE', 'fr': 'fr-FR',
          'es': 'es-ES', 'es_MX': 'es-MX', 'pt': 'pt-BR', 'it': 'it', 'ru': 'ru', 'tr': 'tr', 'id': 'id', 'bn': 'bn-BD',
          'vi': 'vi', 'th': 'th', 'hi': 'hi', 'ar': 'ar-SA'}
# Age rating answers (docs/06 §3: ads yes; no loot boxes or other paid random rewards; nothing else applies).
# A game that spends coins on random rewards must answer lootBox True.
AGE_RATING = {
    'advertising': True, 'gambling': False, 'lootBox': False, 'messagingAndChat': False, 'parentalControls': False,
    'ageAssurance': False, 'unrestrictedWebAccess': False, 'userGeneratedContent': False, 'healthOrWellnessTopics': False,
    'datingAndRelationships': False, 'sharedLocation': False, 'socialMedia': False, 'socialMediaAgeRestricted': False,
    **{k: 'NONE' for k in (
        'alcoholTobaccoOrDrugUseOrReferences', 'contests', 'gamblingSimulated', 'gunsOrOtherWeapons',
        'medicalOrTreatmentInformation', 'profanityOrCrudeHumor', 'sexualContentGraphicAndNudity',
        'sexualContentOrNudity', 'horrorOrFearThemes', 'matureOrSuggestiveThemes', 'violenceCartoonOrFantasy',
        'violenceRealisticProlongedGraphicOrSadistic', 'violenceRealistic')},
}


def rel(kind: str, rid: str) -> dict:
    return {'data': {'type': kind, 'id': rid}}


EDITABLE = ('PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED')
# a version Apple has approved at least once: from then on "What's New" exists and a new version can follow
RELEASED = ('ACCEPTED', 'PENDING_APPLE_RELEASE', 'PENDING_DEVELOPER_RELEASE', 'PROCESSING_FOR_DISTRIBUTION',
            'READY_FOR_DISTRIBUTION', 'READY_FOR_SALE', 'REPLACED_WITH_NEW_VERSION', 'DEVELOPER_REMOVED_FROM_SALE',
            'REMOVED_FROM_SALE')


def version_state(v: dict) -> str:
    return v['attributes'].get('appVersionState') or v['attributes'].get('appStoreState') or ''


def ios_versions(aid: str) -> list:
    return get_all(q(f'/v1/apps/{aid}/appStoreVersions', **{'filter[platform]': 'IOS'}))


def editable_version(aid: str) -> dict:
    open_ = [v for v in ios_versions(aid) if version_state(v) in EDITABLE]
    if not open_:
        sys.exit('no editable App Store version (asc.py setup makes one once the last version is approved)')
    return open_[0]


class Setup:
    """Bring one app in App Store Connect in line with the repo: listing texts, categories, age rating, price (free),
    regions (everywhere but mainland China), IAP products, review notes. Only writes what differs; dry run by default."""

    def __init__(self, apply: bool, contact_from: str):
        self.apply, self.contact_from = apply, contact_from
        bundle = this.bundle_id()
        self.copyright = this.need('store.copyright', 'the copyright line, year and owner')
        self.website = this.website()
        self.game = this.game()
        self.economy = this.economy()
        self.iap_text = this.read('store/iap.json')
        listing = (ROOT / 'store/listing.md').read_text(encoding='utf-8')
        self.listing = check_listing.parse(listing)['app_store']
        notes = listing.split('### Review notes', 1)[1].split('```\n', 1)[1].split('\n```', 1)[0]
        self.notes = notes.strip()
        todo = [f'{lang} {k}' for lang, f in self.listing.items() for k, v in f.items() if 'TODO' in v]
        todo += ['review notes'] if not self.notes or 'TODO' in self.notes else []
        if todo:
            sys.exit(f'store/listing.md is not written yet: {", ".join(todo[:6])}{" ..." if len(todo) > 6 else ""}')
        self.app = app_by_bundle(bundle)
        self.aid = self.app['id']
        self.changes = 0

    def write(self, what: str, method: str, path: str, body: dict):
        self.changes += 1
        print(('  ' if self.apply else '  [dry] ') + what)
        if self.apply:
            return call(method, path, body)
        return None

    def territories(self) -> list:
        return sorted(t['id'] for t in get_all(q('/v1/territories', limit='200')))

    def run(self) -> None:
        print('app', self.aid, self.app['attributes']['name'])
        self.app_fields()
        info = self.app_info()
        self.age_rating(info)
        self.info_localizations(info)
        version = self.version()
        if version:
            self.version_localizations(version)
            self.review_detail(version)
        else:
            print('  [dry] (texts, What\'s New and review notes of the new version follow with --apply)')
        self.price()
        self.availability()
        self.iaps()
        print(('applied ' if self.apply else 'dry run: would make ') + f'{self.changes} change(s)')

    def app_fields(self) -> None:
        if self.app['attributes'].get('contentRightsDeclaration') != 'USES_THIRD_PARTY_CONTENT':
            # licensed fonts and sounds count as third-party content
            self.write('content rights: uses third-party content', 'PATCH', f'/v1/apps/{self.aid}', {'data': {
                'type': 'apps', 'id': self.aid, 'attributes': {'contentRightsDeclaration': 'USES_THIRD_PARTY_CONTENT'}}})

    def app_info(self) -> dict:
        infos = get_all(q(f'/v1/apps/{self.aid}/appInfos', include='primaryCategory,primarySubcategoryOne,'
                          'primarySubcategoryTwo'))
        editable = [i for i in infos if (i['attributes'].get('state') or i['attributes'].get('appStoreState'))
                    not in ('READY_FOR_DISTRIBUTION', 'READY_FOR_SALE')]
        info = (editable or infos)[0]
        first, second = (self.game['store']['appleCategories'] + [None])[:2]
        want = {'primaryCategory': 'GAMES', 'primarySubcategoryOne': first, 'primarySubcategoryTwo': second}
        have = {k: ((info.get('relationships', {}).get(k) or {}).get('data') or {}).get('id') for k in want}
        if have != want:
            self.write(f'category Games → {first}, {second}', 'PATCH', f'/v1/appInfos/{info["id"]}', {'data': {
                'type': 'appInfos', 'id': info['id'],
                'relationships': {k: rel('appCategories', v) for k, v in want.items()}}})
        return info

    def age_rating(self, info: dict) -> None:
        ar = call('GET', f'/v1/appInfos/{info["id"]}/ageRatingDeclaration')['data']
        diff = {k: v for k, v in AGE_RATING.items() if ar['attributes'].get(k) != v}
        if diff:
            self.write(f'age rating: {len(diff)} answer(s)', 'PATCH', f'/v1/ageRatingDeclarations/{ar["id"]}', {
                'data': {'type': 'ageRatingDeclarations', 'id': ar['id'], 'attributes': diff}})

    def info_localizations(self, info: dict) -> None:
        have = {l['attributes']['locale']: l for l in get_all(f'/v1/appInfos/{info["id"]}/appInfoLocalizations')}
        privacy = self.game['privacyPolicy']
        for lang, f in self.listing.items():
            loc = LOCALE[lang]
            want = {'name': f['Name'], 'subtitle': f['Subtitle'], 'privacyPolicyUrl': privacy}
            if loc not in have:
                self.write(f'{loc} name/subtitle (new)', 'POST', '/v1/appInfoLocalizations', {'data': {
                    'type': 'appInfoLocalizations', 'attributes': {'locale': loc, **want},
                    'relationships': {'appInfo': rel('appInfos', info['id'])}}})
                continue
            diff = {k: v for k, v in want.items() if have[loc]['attributes'].get(k) != v}
            if diff:
                self.write(f'{loc} {", ".join(diff)}', 'PATCH', f'/v1/appInfoLocalizations/{have[loc]["id"]}', {
                    'data': {'type': 'appInfoLocalizations', 'id': have[loc]['id'], 'attributes': diff}})

    def version(self):
        versions = ios_versions(self.aid)
        self.released = any(version_state(v) in RELEASED for v in versions)
        open_ = [v for v in versions if version_state(v) in EDITABLE]
        if not open_:
            busy = [f'{v["attributes"]["versionString"]} {version_state(v)}' for v in versions
                    if version_state(v) not in RELEASED]
            if busy:
                sys.exit(f'no editable version and {", ".join(busy)} is still in progress: wait for Apple')
            made = self.write(f'new version {self.game["version"]}', 'POST', '/v1/appStoreVersions', {'data': {
                'type': 'appStoreVersions',
                'attributes': {'platform': 'IOS', 'versionString': self.game['version'], 'copyright': self.copyright},
                'relationships': {'app': rel('apps', self.aid)}}})
            return made['data'] if made else None
        v = open_[0]
        want = {'versionString': self.game['version'], 'copyright': self.copyright}
        diff = {k: val for k, val in want.items() if v['attributes'].get(k) != val}
        if diff:
            self.write(f'version {", ".join(f"{k}={val}" for k, val in diff.items())}', 'PATCH',
                       f'/v1/appStoreVersions/{v["id"]}', {'data': {'type': 'appStoreVersions', 'id': v['id'],
                                                                     'attributes': diff}})
        return v

    def version_localizations(self, v: dict) -> None:
        have = {l['attributes']['locale']: l for l in
                get_all(f'/v1/appStoreVersions/{v["id"]}/appStoreVersionLocalizations')}
        notes = {}
        if self.released:  # Apple refuses "What's New" on an app's first version
            import export  # tools/store/export.py: the one parser of listing.md "## Release notes"
            notes = export.release_notes((ROOT / 'store/listing.md').read_text())
        for lang, f in self.listing.items():
            loc = LOCALE[lang]
            want = {'description': f['Description'], 'keywords': f['Keywords'],
                    'promotionalText': f['Promotional Text'], 'supportUrl': self.website, 'marketingUrl': self.website}
            if notes:
                want['whatsNew'] = notes.get(lang) or notes.get(lang.split('_')[0]) or notes['en']
            if loc not in have:
                self.write(f'{loc} description/keywords/promo (new)', 'POST', '/v1/appStoreVersionLocalizations', {
                    'data': {'type': 'appStoreVersionLocalizations', 'attributes': {'locale': loc, **want},
                             'relationships': {'appStoreVersion': rel('appStoreVersions', v['id'])}}})
                continue
            diff = {k: val for k, val in want.items() if (have[loc]['attributes'].get(k) or '') != val}
            if diff:
                self.write(f'{loc} {", ".join(diff)}', 'PATCH', f'/v1/appStoreVersionLocalizations/{have[loc]["id"]}',
                           {'data': {'type': 'appStoreVersionLocalizations', 'id': have[loc]['id'],
                                     'attributes': diff}})

    def review_detail(self, v: dict) -> None:
        cur = call('GET', f'/v1/appStoreVersions/{v["id"]}/appStoreReviewDetail').get('data')
        want = {'notes': self.notes, 'demoAccountRequired': False}
        contact = ('contactFirstName', 'contactLastName', 'contactPhone', 'contactEmail')
        if not cur or not cur['attributes'].get('contactEmail'):
            # the review contact, copied from another app of the account (never printed or stored)
            source = self.contact_from or this.need('store.reviewContactFrom',
                                                    'bundle id of the app whose App Review contact is copied')
            other = app_by_bundle(source)['id']
            for ov in get_all(q(f'/v1/apps/{other}/appStoreVersions', limit='10')):
                od = call('GET', f'/v1/appStoreVersions/{ov["id"]}/appStoreReviewDetail').get('data')
                if od and od['attributes'].get('contactEmail'):
                    want.update({k: od['attributes'][k] for k in contact})
                    break
            else:
                print('  ! that app has no review contact: write it in the web console')
        if not cur:
            self.write('review notes and contact (new)', 'POST', '/v1/appStoreReviewDetails', {'data': {
                'type': 'appStoreReviewDetails', 'attributes': want,
                'relationships': {'appStoreVersion': rel('appStoreVersions', v['id'])}}})
            return
        diff = {k: val for k, val in want.items() if cur['attributes'].get(k) != val}
        if diff:
            self.write(f'review detail: {", ".join(diff)}', 'PATCH', f'/v1/appStoreReviewDetails/{cur["id"]}', {
                'data': {'type': 'appStoreReviewDetails', 'id': cur['id'], 'attributes': diff}})

    def price(self) -> None:
        try:
            sched = call('GET', f'/v1/apps/{self.aid}/appPriceSchedule')['data']['id']
            manual = call('GET', q(f'/v1/appPriceSchedules/{sched}/manualPrices', include='appPricePoint',
                                   limit='5'))
            if any(i['type'] == 'appPricePoints' and float(i['attributes']['customerPrice']) == 0
                   for i in manual.get('included', [])):
                return
        except ApiError as e:
            if e.status != 404:
                raise
        free = [p for p in get_all(q(f'/v1/apps/{self.aid}/appPricePoints', **{'filter[territory]': 'USA'},
                                     limit='200')) if float(p['attributes']['customerPrice']) == 0][0]
        self.write('price: free (base territory USA)', 'POST', '/v1/appPriceSchedules', {
            'data': {'type': 'appPriceSchedules', 'relationships': {
                'app': rel('apps', self.aid), 'baseTerritory': rel('territories', 'USA'),
                'manualPrices': {'data': [{'type': 'appPrices', 'id': '${free}'}]}}},
            'included': [{'type': 'appPrices', 'id': '${free}', 'attributes': {'startDate': None},
                          'relationships': {'appPricePoint': rel('appPricePoints', free['id'])}}]})

    def availability(self) -> None:
        try:
            av = call('GET', f'/v1/apps/{self.aid}/appAvailabilityV2')['data']
            tas = get_all(q(f'/v2/appAvailabilities/{av["id"]}/territoryAvailabilities', limit='200',
                            include='territory'))
            off = sorted(t['relationships']['territory']['data']['id'] for t in tas if not t['attributes']['available'])
            if off == ['CHN'] and av['attributes'].get('availableInNewTerritories'):
                return
            print('  ! availability already set, not available in', off, '- change it in App Store Connect')
            return
        except ApiError as e:
            if e.status != 404:
                raise
        terr = self.territories()
        self.write(f'availability: {len(terr) - 1} territories, all but mainland China, new territories on', 'POST',
                   '/v2/appAvailabilities', {
                       'data': {'type': 'appAvailabilities', 'attributes': {'availableInNewTerritories': True},
                                'relationships': {'app': rel('apps', self.aid), 'territoryAvailabilities': {'data': [
                                    {'type': 'territoryAvailabilities', 'id': '${' + t + '}'} for t in terr]}}},
                       'included': [{'type': 'territoryAvailabilities', 'id': '${' + t + '}',
                                     'attributes': {'available': t != 'CHN', 'releaseDate': None,
                                                    'preOrderEnabled': False},
                                     'relationships': {'territory': rel('territories', t)}} for t in terr]})

    def iaps(self) -> None:
        prefix = self.game['ios']['iapPrefix']
        have = {p['attributes']['productId']: p for p in
                get_all(q(f'/v1/apps/{self.aid}/inAppPurchasesV2', limit='50'))}
        terr = None
        for prod in self.economy['iap']['products']:
            pid = prefix + prod['id']
            texts = self.iap_text[prod['id']]
            kind = 'NON_CONSUMABLE' if prod.get('noAds') else 'CONSUMABLE'
            price = prod['price'].lstrip('$')
            print(' ', pid, kind, price)
            p = have.get(pid)
            if not p:
                p = self.write(f'{pid}: create', 'POST', '/v2/inAppPurchases', {'data': {
                    'type': 'inAppPurchases', 'attributes': {
                        'name': texts['en']['name'], 'productId': pid, 'inAppPurchaseType': kind,
                        'familySharable': False},
                    'relationships': {'app': rel('apps', self.aid)}}})
                if not p:
                    continue  # dry run: nothing more to compare
                p = p['data']
            iid = p['id']
            locs = {l['attributes']['locale']: l for l in
                    get_all(f'/v2/inAppPurchases/{iid}/inAppPurchaseLocalizations')}
            for lang, t in texts.items():
                loc = LOCALE[lang]
                if loc not in locs:
                    self.write(f'{pid} {loc} text (new)', 'POST', '/v1/inAppPurchaseLocalizations', {'data': {
                        'type': 'inAppPurchaseLocalizations', 'attributes': {'locale': loc, **t},
                        'relationships': {'inAppPurchaseV2': rel('inAppPurchases', iid)}}})
                elif any(locs[loc]['attributes'].get(k) != v for k, v in t.items()):
                    self.write(f'{pid} {loc} text', 'PATCH', f'/v1/inAppPurchaseLocalizations/{locs[loc]["id"]}', {
                        'data': {'type': 'inAppPurchaseLocalizations', 'id': locs[loc]['id'], 'attributes': t}})
            self.iap_price(pid, iid, price)
            try:
                call('GET', f'/v2/inAppPurchases/{iid}/inAppPurchaseAvailability')
            except ApiError as e:
                if e.status != 404:
                    raise
                terr = terr or self.territories()
                self.write(f'{pid} availability: all but mainland China', 'POST', '/v1/inAppPurchaseAvailabilities', {
                    'data': {'type': 'inAppPurchaseAvailabilities', 'attributes': {'availableInNewTerritories': True},
                             'relationships': {'inAppPurchase': rel('inAppPurchases', iid), 'availableTerritories': {
                                 'data': [{'type': 'territories', 'id': t} for t in terr if t != 'CHN']}}}})

    def iap_price(self, pid: str, iid: str, price: str) -> None:
        try:
            sched = call('GET', f'/v2/inAppPurchases/{iid}/iapPriceSchedule')['data']['id']
            mp = call('GET', q(f'/v1/inAppPurchasePriceSchedules/{sched}/manualPrices',
                               include='inAppPurchasePricePoint,territory', limit='5'))
            cur = [i['attributes']['customerPrice'] for i in mp.get('included', [])
                   if i['type'] == 'inAppPurchasePricePoints']
            if cur and float(cur[0]) == float(price):
                return
        except ApiError as e:
            if e.status != 404:
                raise
        point = None
        for pp in get_all(q(f'/v2/inAppPurchases/{iid}/pricePoints', **{'filter[territory]': 'USA'}, limit='200')):
            if float(pp['attributes']['customerPrice']) == float(price):
                point = pp['id']
                break
        if not point:
            sys.exit(f'{pid}: no USA price point at {price}')
        self.write(f'{pid} price USD {price} (other territories follow Apple\'s equalization)', 'POST',
                   '/v1/inAppPurchasePriceSchedules', {
                       'data': {'type': 'inAppPurchasePriceSchedules', 'relationships': {
                           'inAppPurchase': rel('inAppPurchases', iid), 'baseTerritory': rel('territories', 'USA'),
                           'manualPrices': {'data': [{'type': 'inAppPurchasePrices', 'id': '${p}'}]}}},
                       'included': [{'type': 'inAppPurchasePrices', 'id': '${p}', 'attributes': {'startDate': None},
                                     'relationships': {
                                         'inAppPurchasePricePoint': rel('inAppPurchasePricePoints', point),
                                         'inAppPurchaseV2': rel('inAppPurchases', iid)}}]})


def upload(kind: str, owner_rel: str, owner: tuple, path: Path) -> str:
    """App Store Connect asset upload: reserve, PUT the parts, commit with the MD5. Returns the asset id."""
    import hashlib
    raw = path.read_bytes()
    res = call('POST', f'/v1/{kind}', {'data': {'type': kind, 'attributes': {
        'fileName': path.name, 'fileSize': len(raw)}, 'relationships': {owner_rel: rel(*owner)}}})['data']
    for op in res['attributes']['uploadOperations']:
        part = raw[op['offset']:op['offset'] + op['length']]
        req = urllib.request.Request(op['url'], data=part, method=op['method'],
                                     headers={h['name']: h['value'] for h in op.get('requestHeaders', [])})
        with urllib.request.urlopen(req, timeout=120) as r:
            r.read()
    call('PATCH', f'/v1/{kind}/{res["id"]}', {'data': {'type': kind, 'id': res['id'], 'attributes': {
        'uploaded': True, 'sourceFileChecksum': hashlib.md5(raw).hexdigest()}}})
    return res['id']


def iap_shots(shots: dict, apply: bool) -> None:
    """IAP review screenshots: {product id or '*': png}. Products that already have one are left alone."""
    aid = app_by_bundle(this.bundle_id())['id']
    prefix = this.game()['ios']['iapPrefix']
    for p in get_all(q(f'/v1/apps/{aid}/inAppPurchasesV2', limit='50')):
        pid = p['attributes']['productId']
        short = pid[len(prefix):] if pid.startswith(prefix) else pid
        shot = shots.get(short) or shots.get('*')
        if not shot:
            continue
        cur = call('GET', f'/v2/inAppPurchases/{p["id"]}/appStoreReviewScreenshot').get('data')
        state_ = (cur or {}).get('attributes', {}).get('assetDeliveryState', {}).get('state')
        if cur and state_ != 'FAILED':
            print(' ', pid, 'has one', state_)
            continue
        print(' ', pid, '<-', shot, '' if apply else '[dry]')
        if apply:
            if cur:
                call('DELETE', f'/v1/inAppPurchaseAppStoreReviewScreenshots/{cur["id"]}')
            upload('inAppPurchaseAppStoreReviewScreenshots', 'inAppPurchaseV2', ('inAppPurchases', p['id']),
                   Path(shot))


# store/images/<folder> (tools/store/export.py) → App Store Connect screenshot display type
SHOT_SETS = {'app_store_6.9': 'APP_IPHONE_67', 'app_store_6.3': 'APP_IPHONE_61'}


def shots(apply: bool, langs: list) -> None:
    """Store screenshots of the editable version: store/images/app_store_6.9|6.3/<lang>/<n>.jpg, one set per size and
    locale. Matching names, checksums and completion states leave the set unchanged. A confirmed difference
    replaces the set in order. Locales without screenshots show the primary language's (en-US) in the store."""
    v = editable_version(app_by_bundle(this.bundle_id())['id'])
    locs = {l['attributes']['locale']: l['id']
            for l in get_all(f'/v1/appStoreVersions/{v["id"]}/appStoreVersionLocalizations')}
    for lang in langs:
        loc = LOCALE[lang]
        if loc not in locs:
            print(' ', loc, 'no version localization yet (run setup --apply first)')
            continue
        sets = {s['attributes']['screenshotDisplayType']: s['id']
                for s in get_all(f'/v1/appStoreVersionLocalizations/{locs[loc]}/appScreenshotSets')}
        for folder, display in SHOT_SETS.items():
            src = next((d for d in (lang, lang.split('_')[0]) if (ROOT / 'store/images' / folder / d).is_dir()), lang)
            files = sorted((ROOT / 'store/images' / folder / src).glob('*.jpg'), key=lambda f: int(f.stem))
            if not files:
                print(' ', loc, display, f'no store/images/{folder}/{lang}/*.jpg (run tools/store/export.py)')
                continue
            sid = sets.get(display)
            have = get_all(f'/v1/appScreenshotSets/{sid}/appScreenshots') if sid else []
            done = [h['attributes'] for h in have
                    if (h['attributes'].get('assetDeliveryState') or {}).get('state') == 'COMPLETE']
            if len(done) == len(have) and [h.get('fileName') for h in done] == [f.name for f in files]:
                local = [hashlib.md5(f.read_bytes()).hexdigest() for f in files]
                remote = [(h.get('sourceFileChecksum') or '').lower() for h in done]
                if remote == local:
                    print(' ', loc, display, len(files), 'already there')
                    continue
                if not any(r and r != l for r, l in zip(remote, local)):
                    raise RuntimeError(f'{loc} {display}: App Store Connect did not return all screenshot checksums; '
                                       'verify these screenshots before replacing the set')
            print(' ', loc, display, f'{len(have)} -> {len(files)}', '' if apply else '[dry]')
            if not apply:
                continue
            if not sid:
                sid = call('POST', '/v1/appScreenshotSets', {'data': {
                    'type': 'appScreenshotSets', 'attributes': {'screenshotDisplayType': display},
                    'relationships': {'appStoreVersionLocalization': rel('appStoreVersionLocalizations',
                                                                         locs[loc])}}})['data']['id']
            for h in have:
                call('DELETE', f'/v1/appScreenshots/{h["id"]}')
            for f in files:
                upload('appScreenshots', 'appScreenshotSet', ('appScreenshotSets', sid), f)
            for _ in range(20):  # processing takes a few seconds; report what failed
                got = get_all(f'/v1/appScreenshotSets/{sid}/appScreenshots')
                states = [(g['attributes'].get('assetDeliveryState') or {}).get('state') for g in got]
                if all(st in ('COMPLETE', 'FAILED') for st in states):
                    break
                time.sleep(3)
            print('   ', states)


def bundle_id(apply: bool, name: str) -> None:
    """Register the game's bundle id (explicit App ID, iOS) if the team does not have it yet."""
    bundle = this.bundle_id()
    have = call('GET', q('/v1/bundleIds', **{'filter[identifier]': bundle}, limit='5'))['data']
    have = [b for b in have if b['attributes']['identifier'] == bundle]
    if have:
        a = have[0]['attributes']
        print('registered:', have[0]['id'], a['identifier'], a['name'], a['platform'])
        return
    print(('register ' if apply else '[dry] would register ') + f'{bundle} as "{name}" (iOS)')
    if apply:
        b = call('POST', '/v1/bundleIds', {'data': {'type': 'bundleIds', 'attributes': {
            'identifier': bundle, 'name': name, 'platform': 'IOS'}}})['data']
        print('registered:', b['id'], b['attributes']['identifier'], b['attributes']['name'])


def emit(data) -> None:
    """Print data as gzip + base64 in short lines, so it survives a terminal read."""
    import gzip
    blob = base64.b64encode(gzip.compress(json.dumps(data, ensure_ascii=False).encode())).decode()
    print('BEGIN', len(blob))
    for i in range(0, len(blob), 150):
        print(blob[i:i + 150])
    print('END')


def main() -> None:
    args = sys.argv[1:]
    if not args:
        sys.exit(__doc__)
    cmd = args[0]
    if cmd == 'setup':
        contact = next((a.split('=', 1)[1] for a in args if a.startswith('--contact-from=')), '')
        Setup('--apply' in args, contact).run()
    elif cmd == 'bundle-id':
        rest = [a for a in args[1:] if not a.startswith('--')]
        # App ID names take letters, digits and spaces only: the part of the English store name before the colon
        name = rest[0] if rest else this.game()['name']['en'].split(':')[0].strip()
        bundle_id('--apply' in args, name)
    elif cmd == 'iap-shots':
        # iap-shots [--apply] <png for every product> [<product id>=<png> ...]
        # not named `shots`: assigning that name anywhere in main() hides the shots() command below
        pics = {}
        for a in args[1:]:
            if a.startswith('--'):
                continue
            k, _, v = a.rpartition('=')
            pics[k or '*'] = v
        iap_shots(pics, '--apply' in args)
    elif cmd == 'shots':
        langs = next((a.split('=', 1)[1].split(',') for a in args if a.startswith('--langs=')), ['en'])
        shots('--apply' in args, langs)
    elif cmd == 'export':
        data = export(args[1])
        Path(args[2]).write_text(json.dumps(data, ensure_ascii=False, indent=1)) if len(args) > 2 else emit(data)
    elif cmd == 'emit':
        emit(json.loads(Path(args[1]).read_text()))
    elif cmd == 'get':
        print(json.dumps(call('GET', args[1]), ensure_ascii=False, indent=1))
    elif cmd == 'apps':
        for a in get_all(q('/v1/apps', limit='200')):
            print(a['id'], a['attributes']['bundleId'], a['attributes']['name'])
    elif cmd == 'state':
        bundle = args[1] if len(args) > 1 else this.bundle_id()
        state(bundle)
    else:
        sys.exit(__doc__)


if __name__ == '__main__':
    try:
        main()
    except ApiError as e:
        sys.exit(str(e))
