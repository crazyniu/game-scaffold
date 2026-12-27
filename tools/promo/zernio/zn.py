#!/usr/bin/env python3
"""Zernio (https://zernio.com) publishing for the social promo videos (two free Zernio accounts, two platforms each).
Copied into the scaffold from the promo kit on the Mac drive (_shared/tools/promo/buffer/zn.py); docs/14 §6.

  account 1 : Instagram Reels + Facebook Reels (FB 3 min after IG, link in text)
  account 2 : TikTok + YouTube Shorts

Account settings are NOT in this repo (it is public). They live next to the API keys on the Mac drive, in
$ZERNIO_CONF (default: 游戏素材/_shared/密钥/zernio.json on the external drive):
  {"key1_file": "zernio_key_ig_fb.txt", "key2_file": "zernio_key_tt_yt.txt",      # key files, same folder
   "instagram": "<account id>", "facebook": "<account id>", "tiktok": "<account id>", "youtube": "<account id>",
   "timezone": "Asia/Hong_Kong", "site": "https://littlejoy.dev"}
Account ids: Zernio dashboard, or GET https://api.zernio.com/v2/accounts with the key.

  python3 zn.py push <schedule.json>   create every not-yet-created, still-future post of a schedule (safe to re-run)
  python3 zn.py push <schedule.json> --dry   only count what would be created
  python3 zn.py status                 per account: posts by status + the last scheduled time (when the queue runs dry)
  python3 zn.py failed [hours=26]      failed / partially failed posts in the last N hours, with the platform error
  python3 zn.py now <schedule.json> <video>   publish one video right now to all four platforms (tests)
  python3 zn.py relink <schedule.json> [--dry]   rewrite long littlejoy.dev/apps/?utm_… links in the schedule to the short
        links (littlejoy.dev/yt/<video> …) and re-create the not-yet-due posts whose text changed (delete + create; if a create fails, `push` makes it again)
  python3 zn.py replace <schedule.json> <video> <new mp4 url>   swap the file of an already scheduled video:
        deletes its two Zernio posts, points the schedule entries at the new url, re-creates them at the same times
        (use a NEW file name for the new url, e.g. <name>_v2.mp4, so no cached copy of the old file is served)

Schedule JSON = list of {key: '<video>/<platform>', dueAt: ISO+08:00, video: public mp4 url, input: {text, metadata.youtube.title}},
platform in instagram / tiktok / youtube (facebook is derived from instagram). Made by gen_copy*.py.
State: zernio_state.json next to this file (schedule key -> zernio post id). Log: zernio.log.
"""
import json, os, re, sys, time, uuid, urllib.request, urllib.error, datetime as dt
from pathlib import Path

HERE = Path(os.environ.get('ZERNIO_STATE_DIR', Path(__file__).resolve().parent))
CONF = Path(os.environ.get('ZERNIO_CONF') or next(Path('/Volumes').glob('*/游戏素材/_shared/密钥/zernio.json'), 'zernio.json'))
if not CONF.exists(): raise SystemExit(f'no Zernio config at {CONF} (see the top of this file)')
C = json.loads(CONF.read_text())
KEY1 = (CONF.parent / C['key1_file']).read_text().strip()
KEY2 = (CONF.parent / C['key2_file']).read_text().strip()
API = 'https://api.zernio.com/v2'
IG, FB, TT, YT = C['instagram'], C['facebook'], C['tiktok'], C['youtube']
TZ = C.get('timezone', 'Asia/Hong_Kong')
SITE = C.get('site', 'https://littlejoy.dev').rstrip('/')
STATE = HERE / 'zernio_state.json'
LOG = HERE / 'zernio.log'
CTA = '👉 Link in profile! 🎮'
# Short links on the site (littlejoy.dev worker): /<code> = profile link (campaign bio), /<code>/<video> = link in a post.
SHORT = dict(tiktok='tk', instagram='ig', youtube='yt', facebook='fb')
def short(platform, camp=None): return f"{SITE}/{SHORT[platform]}" + (f"/{camp}" if camp else '')
LONG = re.compile(re.escape(SITE) + r'/apps/\?utm_source=(\w+)&utm_medium=social&utm_campaign=([\w-]+)')
def shorten(text): return LONG.sub(lambda m: short(m.group(1), m.group(2)) if m.group(1) in SHORT else m.group(0), text)


def log(m):
    line = f"{dt.datetime.now().strftime('%m-%d %H:%M:%S')} {m}"; print(line, flush=True)
    with open(LOG, 'a') as f: f.write(line + '\n')


def call(method, path, body=None, idem=None, key=KEY1):
    for _ in range(6):
        req = urllib.request.Request(API + path, method=method, data=json.dumps(body).encode() if body is not None else None)
        req.add_header('Authorization', 'Bearer ' + key); req.add_header('Content-Type', 'application/json')
        if idem: req.add_header('Idempotency-Key', idem)
        try:
            with urllib.request.urlopen(req, timeout=60) as r: return r.status, json.loads(r.read() or b'{}')
        except urllib.error.HTTPError as e:
            txt = e.read().decode(errors='replace')
            if e.code == 429: time.sleep(int(e.headers.get('Retry-After') or 10)); continue
            try: return e.code, json.loads(txt)
            except Exception: return e.code, {'raw': txt[:400]}
        except urllib.error.URLError as e:
            time.sleep(10); last = str(e)
    return 599, {'error': 'gave up after retries'}


def camp(p): return p['video'].rsplit('/', 1)[1][:-4]


def fb_text(p):
    link = f'▶️ Play free 👉 {short("facebook", camp(p))}'
    t = p['input']['text']
    return t.replace(CTA, link) if CTA in t else t + '\n\n' + link


def body_ig_fb(p, now=False):
    b = dict(content=p['input']['text'], mediaItems=[dict(type='video', url=p['video'])], timezone=TZ,
             externalId=p['key'].split('/')[0],
             platforms=[dict(platform='instagram', accountId=IG, platformOptions=dict(shareToFeed=True)),
                        dict(platform='facebook', accountId=FB, customContent=fb_text(p), platformOptions=dict(contentType='reel'))])
    if now: b['publishNow'] = True
    else:
        b['scheduledFor'] = p['dueAt']; b['platforms'][0]['scheduledFor'] = p['dueAt']
        b['platforms'][1]['scheduledFor'] = (dt.datetime.fromisoformat(p['dueAt']) + dt.timedelta(minutes=3)).isoformat()
    return b


def body_tt_yt(tt, yt, now=False):
    ym = yt['input']['metadata']['youtube']
    b = dict(content=tt['input']['text'], mediaItems=[dict(type='video', url=tt['video'])], timezone=TZ,
             externalId=tt['key'].split('/')[0],
             platforms=[dict(platform='tiktok', accountId=TT, platformOptions=dict(privacyLevel='PUBLIC_TO_EVERYONE', contentPreviewConfirmed=True,
                             expressConsentGiven=True, allowComment=True, allowDuet=True, allowStitch=True, commercialContentType='brand_organic')),
                        dict(platform='youtube', accountId=YT, customContent=yt['input']['text'],
                             platformOptions=dict(title=ym['title'][:100], visibility='public', madeForKids=False, categoryId='20'))])
    if now: b['publishNow'] = True
    else:
        b['scheduledFor'] = tt['dueAt']; b['platforms'][0]['scheduledFor'] = tt['dueAt']; b['platforms'][1]['scheduledFor'] = yt['dueAt']
    return b


def jobs(sched):
    """Yield (state keys, api key, body builder) per Zernio post: one IG+FB post and one TT+YT post per video."""
    by = {p['key']: p for p in sched}
    for p in sched:
        base, plat = p['key'].split('/')
        if plat == 'instagram':
            yield [p['key'], base + '/facebook'], KEY1, p['dueAt'], (lambda now=False, p=p: body_ig_fb(p, now))
        elif plat == 'tiktok' and base + '/youtube' in by:
            y = by[base + '/youtube']
            yield [p['key'], y['key']], KEY2, min(p['dueAt'], y['dueAt']), (lambda now=False, p=p, y=y: body_tt_yt(p, y, now))


def load_state(): return json.loads(STATE.read_text()) if STATE.exists() else {}
def save_state(st): STATE.write_text(json.dumps(st, indent=1))


def create(keys, key, body, st, due, tag='zn'):
    code, r = call('POST', '/posts', body, idem=str(uuid.uuid5(uuid.NAMESPACE_URL, f'{tag}-{keys[0]}')), key=key)
    pid = r.get('id') or (r.get('data') or {}).get('id') or (r.get('post') or {}).get('_id')
    if code in (200, 201, 202) and pid:
        for k in keys: st[k] = dict(id=pid, dueAt=due)
        save_state(st); log(f"OK {keys[0]} {due} {pid}")
        return pid
    log(f"FAIL {keys[0]} {code} {json.dumps(r, ensure_ascii=False)[:300]}")


def push(path, dry=False):
    sched = json.loads(Path(path).read_text()); st = load_state()
    soon = dt.datetime.now(dt.timezone.utc) + dt.timedelta(minutes=10)
    todo = sorted([j for j in jobs(sched) if j[0][0] not in st and dt.datetime.fromisoformat(j[2]) > soon], key=lambda j: j[2])
    late = [j for j in jobs(sched) if j[0][0] not in st and dt.datetime.fromisoformat(j[2]) <= soon]
    log(f"push {Path(path).name}: {len(todo)} posts to create, {len(late)} skipped (time already passed)")
    if dry: return
    fails = 0
    for keys, key, due, mk in todo:
        if not create(keys, key, mk(), st, due): fails += 1
        time.sleep(2.5)
    log(f"push done, {fails} failed")
    sys.exit(1 if fails else 0)


def all_posts(key):
    out, cur = [], None
    for _ in range(100):
        code, r = call('GET', '/posts?limit=100' + (f'&cursor={cur}' if cur else ''), key=key)
        if code != 200: raise SystemExit(f'list posts failed: {code} {json.dumps(r)[:300]}')
        out += r.get('data') or []
        cur = (r.get('pagination') or {}).get('nextCursor')
        if not cur or not (r.get('pagination') or {}).get('hasMore', True): break
    return out


def status():
    for name, key in (('IG+FB', KEY1), ('TikTok+YT', KEY2)):
        ps = all_posts(key); c = {}
        for x in ps: c[x.get('status')] = c.get(x.get('status'), 0) + 1
        last = max((x.get('scheduledFor') or '' for x in ps if x.get('status') == 'scheduled'), default='-')
        print(f"{name}: {c}  last scheduled: {last}")


def failed(hours=26):
    since = dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=hours); n = 0
    for name, key in (('IG+FB', KEY1), ('TikTok+YT', KEY2)):
        for x in all_posts(key):
            t = x.get('scheduledFor') or x.get('updatedAt') or x.get('createdAt') or ''
            try: when = dt.datetime.fromisoformat(t.replace('Z', '+00:00'))
            except ValueError: continue
            if when < since: continue
            bad = [p for p in x.get('platforms', []) if p.get('status') in ('failed', 'error')]
            if x.get('status') in ('failed', 'partial') or bad:
                n += 1
                print(f"{name} {x.get('externalId') or x.get('_id')} {t} post={x.get('_id') or x.get('id')} "
                      + '; '.join(f"{p.get('platform')}: {p.get('status')} {str(p.get('error') or p.get('errorMessage') or '')[:200]}" for p in x.get('platforms', [])))
    print(f"{n} failed in the last {hours} h")


def now_one(path, video):
    sched = json.loads(Path(path).read_text()); st = load_state()
    for keys, key, due, mk in jobs(sched):
        if keys[0].split('/')[0] == video:
            create(keys, key, mk(now=True), st, 'now', tag='now')


def replace(path, video, url):
    sched = json.loads(Path(path).read_text()); st = load_state()
    ents = [p for p in sched if p['key'].split('/')[0] == video]
    if not ents: raise SystemExit(f'{video} not in {path}')
    for keys, key, due, mk in jobs(ents):
        pid = (st.get(keys[0]) or {}).get('id')
        if pid:
            code, r = call('DELETE', f'/posts/{pid}', key=key)
            log(f"replace: delete {keys[0]} post {pid} -> {code}")
            if code not in (200, 204, 404): raise SystemExit(f'delete failed: {json.dumps(r)[:300]}')
        for k in keys: st.pop(k, None)
    save_state(st)
    for p in sched:
        if p['key'].split('/')[0] == video: p['video'] = url
    Path(path).write_text(json.dumps(sched, ensure_ascii=False, indent=1))
    soon = dt.datetime.now(dt.timezone.utc) + dt.timedelta(minutes=10)
    for keys, key, due, mk in jobs([p for p in sched if p['key'].split('/')[0] == video]):
        if dt.datetime.fromisoformat(due) <= soon: log(f"replace: {keys[0]} due {due} already passed, not re-created"); continue
        create(keys, key, mk(), st, due, tag='rep-' + url.rsplit('/', 1)[1])


def relink(path, dry=False):
    sched = json.loads(Path(path).read_text()); st = load_state()
    changed = set()
    for p in sched:
        t = shorten(p['input']['text'])
        if t != p['input']['text']: p['input']['text'] = t; changed.add(p['key'])
    soon = dt.datetime.now(dt.timezone.utc) + dt.timedelta(minutes=15)
    # only the posts whose text changed: every other scheduled post keeps its id and slot
    todo = sorted([j for j in jobs(sched) if changed.intersection(j[0]) and dt.datetime.fromisoformat(j[2]) > soon and (st.get(j[0][0]) or {}).get('id')], key=lambda j: j[2])
    log(f"relink {Path(path).name}: {len(changed)} texts had long links, {len(todo)} future posts to re-create")
    if dry:
        for keys, key, due, mk in todo: print(keys[0], due, st[keys[0]]['id'])
        for keys, key, due, mk in todo[:2]: print(json.dumps(mk(), ensure_ascii=False)[:700])
        return
    if not changed: return
    Path(path).write_text(json.dumps(sched, ensure_ascii=False, indent=1))
    fails = 0
    for keys, key, due, mk in todo:
        pid = st[keys[0]]['id']
        code, r = call('DELETE', f'/posts/{pid}', key=key)
        if code not in (200, 204, 404): log(f"relink: delete {keys[0]} {pid} failed {code} {json.dumps(r)[:200]}"); fails += 1; continue
        for k in keys: st.pop(k, None)
        save_state(st)
        if not create(keys, key, mk(), st, due, tag='relink'): fails += 1
        time.sleep(2.5)
    log(f"relink done, {fails} failed"); sys.exit(1 if fails else 0)


if __name__ == '__main__':
    a = sys.argv[1:]
    if not a: print(__doc__); sys.exit(0)
    if a[0] == 'push': push(a[1], dry='--dry' in a)
    elif a[0] == 'status': status()
    elif a[0] == 'failed': failed(int(a[1]) if len(a) > 1 else 26)
    elif a[0] == 'now': now_one(a[1], a[2])
    elif a[0] == 'replace': replace(a[1], a[2], a[3])
    elif a[0] == 'relink': relink(a[1], dry='--dry' in a)
    else: print(__doc__)
