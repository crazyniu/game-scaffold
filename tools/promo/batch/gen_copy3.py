# copy (发布文案_2.md next to each second video) + schedule_2026-12-10b.json: second video per game per day, 12-10 .. 12-23
import json, sys, random, itertools
from datetime import datetime
from pathlib import Path
HERE = Path(__file__).parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent / 'week'))
from plan import GAMES
from plan3 import DATES
import plan2 as P2
# links: littlejoy.dev short links (/yt/<video>, /fb/<video>; profiles /tk /ig /yt /fb), since 2026-12-10
L = 'https://littlejoy.dev/{code}/{camp}'
CH = dict(tiktok='6b1807d05ead0a865d592f87', instagram='6b0e2dd18541f09ecb01696b', youtube='6b0dac3a8541f09ecbf8cb20')
STYLE_CN = dict(N='原生字幕快切', K='卡片画中画', P='道具特效', T='先看结局', L='关卡对比', C='治愈慢镜', H='限时挑战', S='皮肤农场展示')
# a different closing line per style so the post texts don't repeat word for word
OUTRO = dict(N='Play {store} free!', K='Try {store} free!', P='Power up in {store}, free to play!', T='Play {store} free!',
             L='How far can you get? {store} is free!', C='Unwind with {store}, free!', H='Think you can? {store} is free!',
             S='Pick your look in {store}, free!')
meta = json.loads((HERE / 'meta3.json').read_text())
OUTRO = dict(OUTRO, V='Easy or hard, {store} is free!', R='Find your favorite moment in {store}, free!')
STYLE_CN = dict(STYLE_CN, V='上下分屏对比', R='Top 3 倒数')
# when each game's first video of the day goes out (TikTok time), from the two schedules already running
first = {}
for f in [HERE.parent / 'week' / 'schedule.json', HERE / 'schedule_2026-12-17.json']:
    for p in json.loads(f.read_text()):
        camp, plat = p['key'].split('/')
        if plat == 'tiktok': first[camp] = datetime.fromisoformat(p['dueAt'])
CAND = ['06:55', '09:35', '12:25', '17:10', '21:35']
rnd = random.Random(20261210 + 2)
slug2g = {GAMES[g]['slug']: g for g in P2.ORDER}
posts = []
for d in DATES:
    mmdd = d[5:7] + d[8:]
    f1 = {g: first[f"{GAMES[g]['slug']}_{mmdd}"] for g in P2.ORDER}
    mins = lambda t: int(t[:2]) * 60 + int(t[3:])
    best = max(itertools.permutations(CAND), key=lambda perm: min(abs(mins(t) - (f1[g].hour * 60 + f1[g].minute)) for g, t in zip(P2.ORDER, perm)))
    for g, slot in zip(P2.ORDER, best):
        G = GAMES[g]; m = meta[f'{g}_{mmdd}b']; hook, st = m['hook'], m['style']
        camp = f"{G['slug']}_{mmdd}b"; fn = f"{G['file']}_{mmdd}b.mp4"
        text = f"{hook} {G['emoji']} {G['about']} {OUTRO[st].format(store=G['store'])}\n👉 Link in profile! 🎮\n{G['tags']}"
        title = f"{G['kw']}: {hook} {G['emoji']} {G['brand']} #Shorts"
        if len(title) > 100: title = f"{hook} {G['emoji']} {G['brand']} #Shorts"
        assert len(title) <= 100, title
        desc = (f"{hook} {G['emoji']} {G['about']}\n\n▶️ Play free 👉 https://littlejoy.dev/yt/{camp}\n\n"
                f"{G['store']} is a free puzzle game for phones.\n{G['tags']} #shorts")
        hh, mm = map(int, slot.split(':')); mm += rnd.randint(-8, 8); hh, mm = hh + mm // 60, mm % 60
        md = f"""# {G['cn']} · {d} 第二条推广视频文案

- 视频：`{fn}`（9:16，三个平台同一个文件）　TikTok 发布时间约 {hh:02d}:{mm:02d}（香港时间）
- 风格：{STYLE_CN[st]}　开头字幕：{hook}　片尾：Link in profile! + littlejoy.dev
- 链接来源标记：utm_campaign=`{camp}`

## TikTok

{text}

## Instagram（Reels）

{text}

## YouTube（Shorts）

标题：{title}

描述：

{desc}
"""
        p = HERE / 'copy3' / g / d; p.mkdir(parents=True, exist_ok=True); (p / '发布文案_2.md').write_text(md)
        url = f"https://media.littlejoy.dev/social/{G['slug']}_{mmdd}b.mp4"
        for plat, extra in [('tiktok', 0), ('instagram', rnd.randint(4, 8)), ('youtube', rnd.randint(10, 15))]:
            m2 = mm + extra; t = f"{d}T{hh + m2 // 60:02d}:{m2 % 60:02d}:00+08:00"
            inp = dict(channelId=CH[plat], text=desc if plat == 'youtube' else text,
                       assets=[dict(video=dict(url=url))], schedulingType='automatic', needsApproval=False, source='api')
            if plat == 'instagram': inp['metadata'] = dict(instagram=dict(type='reel', shouldShareToFeed=True))
            if plat == 'youtube': inp['metadata'] = dict(youtube=dict(type='short', title=title, categoryId='20', madeForKids=False, privacy='public'))
            posts.append(dict(key=f"{camp}/{plat}", dueAt=t, video=url, input=inp))
posts.sort(key=lambda p: p['dueAt'])
(HERE / 'schedule_2026-12-10b.json').write_text(json.dumps(posts, ensure_ascii=False, indent=1))
for p in posts[:15:3]: print(p['dueAt'][:16], p['key'])
print(len(posts), 'posts')
