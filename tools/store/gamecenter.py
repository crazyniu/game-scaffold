"""Game Center leaderboards through the App Store Connect API, without the web console.

Creates the app's Game Center detail when missing, then the two boards of store/game-services.md:
  level  <iapPrefix>rank.level  classic, best score, high to low, integer
  week   <iapPrefix>rank.week   recurring every 7 days from the next Sunday at config/home.json rank.weekStartUtcHour UTC
with one name per language from store/leaderboards.csv (rows store "both" or "ios"; Apple caps names at 30 characters).
Boards that already exist (same vendor id) are not created again; missing languages are added, wrong names fixed.
Needs the key of tools/store/asc.py. Prints the ids for ios.gameCenter; they go into the untracked game.local.json.

Usage: python3 tools/store/gamecenter.py [--apply]     dry run unless --apply
"""
import csv
import datetime
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import asc  # noqa: E402
import game as this  # noqa: E402

ROOT = this.ROOT
LOCALES = {'zh_CN': 'zh-Hans', 'en': 'en-US', 'zh_TW': 'zh-Hant', 'ja': 'ja', 'ko': 'ko', 'de': 'de-DE', 'fr': 'fr-FR',
           'es': 'es-ES', 'pt': 'pt-BR', 'it': 'it', 'ru': 'ru', 'tr': 'tr', 'bn': 'bn-BD', 'id': 'id', 'vi': 'vi',
           'th': 'th', 'hi': 'hi', 'ar': 'ar-SA'}


def names() -> dict:
    out = {}
    # read by position: the language column "id" (Indonesian) has the same header as the board id column
    with open(ROOT / 'store/leaderboards.csv', newline='', encoding='utf-8') as f:
        rows = list(csv.reader(f))
    head = rows[0]
    for row in rows[1:]:
        if row[1] in ('both', 'ios'):
            out[row[0]] = {LOCALES[k]: row[i].strip() for i, k in enumerate(head) if i >= 2}
    for board, by in out.items():
        for loc, name in by.items():
            if not name or len(name) > 30:
                sys.exit(f'{board} {loc}: name must be 1-30 characters: {name!r}')
    return out


def next_sunday() -> str:
    hour = int(this.read('client/assets/resources/config/home.json')['rank']['weekStartUtcHour'])
    now = datetime.datetime.now(datetime.timezone.utc)
    day = now.date() + datetime.timedelta(days=(6 - now.weekday()) % 7 or 7)
    return f'{day.isoformat()}T{hour:02d}:00:00Z'


def boards() -> dict:
    prefix = this.game()['ios']['iapPrefix']
    common = {'defaultFormatter': 'INTEGER', 'submissionType': 'BEST_SCORE', 'scoreSortType': 'DESC'}
    return {
        'level': {**common, 'referenceName': 'Levels cleared', 'vendorIdentifier': prefix + 'rank.level'},
        'week': {**common, 'referenceName': 'Cleared this week', 'vendorIdentifier': prefix + 'rank.week',
                 'recurrenceStartDate': next_sunday(), 'recurrenceDuration': 'PT168H',
                 'recurrenceRule': 'FREQ=DAILY;INTERVAL=7'},
    }


def main() -> None:
    apply = '--apply' in sys.argv
    tag = '' if apply else '(dry run) '
    app = asc.app_by_bundle(this.bundle_id())
    aid = app['id']
    try:
        detail = asc.call('GET', f'/v1/apps/{aid}/gameCenterDetail').get('data')
    except asc.ApiError as e:
        if e.status != 404:
            raise
        detail = None
    if not detail:
        print(tag + 'create Game Center detail')
        if not apply:
            print('(dry run stops here: the boards need the detail)')
            return
        detail = asc.call('POST', '/v1/gameCenterDetails', {'data': {
            'type': 'gameCenterDetails', 'relationships': {'app': asc.rel('apps', aid)}}})['data']
    did = detail['id']
    existing = {b['attributes']['vendorIdentifier']: b
                for b in asc.get_all(f'/v1/gameCenterDetails/{did}/gameCenterLeaderboardsV2?limit=200')}
    text = names()
    ids = {}
    for key, attrs in boards().items():
        vendor = attrs['vendorIdentifier']
        board = existing.get(vendor)
        if not board:
            print(f'{tag}create {key}: {json.dumps(attrs)}')
            if not apply:
                ids[key] = vendor
                continue
            board = asc.call('POST', '/v2/gameCenterLeaderboards', {
                'data': {'type': 'gameCenterLeaderboards', 'attributes': attrs, 'relationships': {
                    'gameCenterDetail': asc.rel('gameCenterDetails', did),
                    'versions': {'data': [{'type': 'gameCenterLeaderboardVersions', 'id': '${v1}'}]}}},
                'included': [{'type': 'gameCenterLeaderboardVersions', 'id': '${v1}'}]})['data']
        else:
            print(f'{key}: exists ({board["id"]})')
        ids[key] = vendor
        versions = asc.get_all(f'/v2/gameCenterLeaderboards/{board["id"]}/versions')
        live = [v for v in versions if v['attributes'].get('state') != 'LIVE'] or versions
        vid = live[-1]['id']
        have = {loc['attributes']['locale']: loc
                for loc in asc.get_all(f'/v2/gameCenterLeaderboardVersions/{vid}/localizations?limit=200')}
        for locale, name in text[key].items():
            cur = have.get(locale)
            if cur and cur['attributes'].get('name') == name:
                continue
            if cur:
                print(f'  {tag}rename {locale}: {cur["attributes"].get("name")!r} -> {name!r}')
                if apply:
                    asc.call('PATCH', f'/v2/gameCenterLeaderboardLocalizations/{cur["id"]}', {'data': {
                        'type': 'gameCenterLeaderboardLocalizations', 'id': cur['id'], 'attributes': {'name': name}}})
            else:
                print(f'  {tag}add {locale}: {name!r}')
                if apply:
                    asc.call('POST', '/v2/gameCenterLeaderboardLocalizations', {'data': {
                        'type': 'gameCenterLeaderboardLocalizations', 'attributes': {'locale': locale, 'name': name},
                        'relationships': {'version': asc.rel('gameCenterLeaderboardVersions', vid)}}})
    print('game.local.json ios.gameCenter.leaderboards =', json.dumps(ids))


if __name__ == '__main__':
    try:
        main()
    except asc.ApiError as e:
        sys.exit(str(e))
