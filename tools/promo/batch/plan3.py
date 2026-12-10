# Second video per game per day, 2026-12-10 .. 12-23 (user 2026-12-09 night: 「每天一个，你改为每天两个」).
# Same seven styles as plan2 plus two more, so the day's two videos of a game never share a style:
#   V versus  split screen, an early level above a late one, "EASY vs HARD"
#   R top 3   three best moments counted down #3 #2 #1
# Footage leans on the fresh recordings in raw/r3/ (new levels, Animal Out in other skins / farms).
import json, sys
from pathlib import Path
HERE = Path(__file__).parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent / 'week'))
import plan2 as P2
from plan import GAMES
DATES = [f'2026-12-{d}' for d in range(10, 24)]
STY9 = ['N', 'K', 'T', 'L', 'C', 'H', 'V', 'R']   # no P: the few working power-up clips are already used by the first videos
POOLS = json.loads((HERE / 'pools3.json').read_text())


def first_style(day, gi, g):
    if day < 7: return 'W'                     # week 1: the classic hook / play / mid / finish cut
    s = P2.STY[(day - 7 + 3 * gi) % 7]
    return 'S' if (g == 'animalout' and s == 'H') else s


def second_style(day, gi, g):
    k = (day + 3 * gi + 5) % 8
    s = STY9[k]
    if g == 'animalout' and s == 'H': s = 'S'
    if s == first_style(day, gi, g):
        s = STY9[(k + 1) % 8]
        if g == 'animalout' and s == 'H': s = 'S'
    return s


def build_extra(g, style, day):
    c = P2.CFG[g]; cy = c['cy']; pk = P2.PICK[g]
    clip, with_cap, hold, cap, cw = P2.clip, P2.with_cap, P2.hold, P2.cap, P2.cw
    segs = []
    if style == 'V':
        pairs = pk['versus']
        for j in range(2):
            ek, es, hk, hs, le, lh = pairs[(day + j) % len(pairs)]
            s = clip(g, f'vs{j}', ek, es, 4.0 if j == 0 else 3.6, 1.4, split=dict(src=P2.src(g, hk), start=hs, fy=[0.45, 0.45]),
                     overlays=[dict(src=cap(g, f'lv{le}'), y=80, w=int(cw(g, f'lv{le}') * 0.8), x=250, at=0.2, pop=True),
                               dict(src=cap(g, f'lv{lh}'), y=1040, w=int(cw(g, f'lv{lh}') * 0.8), x=250, at=0.35, pop=True)])
            if j == 0: P2.with_cap(s, g, 'v0', 960)
            else: s['overlays'].insert(0, hold(g, 'v0', 960)); s['into'] = ['slideleft', 0.3]
            segs.append(s)
        f = pk['fin'][(day + 3) % len(pk['fin'])]
        segs.append(clip(g, 'fin', *f, into=['fade', 0.25]))
    elif style == 'R':
        mom = pk['moments']
        for j, n in enumerate((3, 2, 1)):
            k_, st, ln, sp = mom[(day * 3 + j) % len(mom)]
            s = clip(g, f'top{n}', k_, st, ln, sp, overlays=[dict(src=cap(g, f'r{n}'), y=cy + 230, w=cw(g, f'r{n}'), x=170, at=0.1, pop=True)])
            if j == 0: P2.with_cap(s, g, 'r0', cy)
            else: s['overlays'].insert(0, hold(g, 'r0', cy)); s['into'] = ['smoothleft', 0.3]
            segs.append(s)
    else:
        return None
    pkn = 'pr_' + style.lower()
    ov = [dict(src=P2.G + '_shared/overlays/site_pill.png', y=c['py'] - max(135, P2.ch(g, pkn) // 2 + 75), w=514, at=0.6)]
    if g == 'flowersort':
        ov.insert(0, dict(src='overlays/play01/logo_800.png', y=360, w=760, at=0.1))
    segs.append(dict(id='end', kind='end', src=c['end'], len=3.4, into=['fade', 0.35], caption=cap(g, pkn), caption_at=0.35,
                     caption_y=c['py'], caption_w=cw(g, pkn), bgm_at=5, overlays=ov))
    return segs


def hook3(g, style):
    t = lambda k: P2.CAPS[g][k][1].replace('|', ' ')
    if style == 'V': return 'Easy vs hard: can you beat both?'
    if style == 'R': return 'Top 3 ' + t('r0').split(' ', 2)[-1] + '!'
    return P2.hook_line(g, style)


if __name__ == '__main__':
    # swap in the second-video footage pools (fresh recordings first)
    # pools3.json: <key>_alts = one choice per repeat of that style, so a style used twice in the two weeks gets other footage
    ALTS = {}
    for g, pool in POOLS.items():
        P2.SRC[g].update(pool.pop('_src', {}))
        ALTS[g] = {k[:-5]: v for k, v in pool.items() if k.endswith('_alts')}
        P2.PICK[g].update({k: v for k, v in pool.items() if not k.endswith('_alts')})
    KEY = dict(H='chal', T='teaser', C='chill', L='ladder', S='looks')
    seen = {}
    out = HERE / 'cuts3'; out.mkdir(exist_ok=True)
    meta = {}
    for gi, g in enumerate(P2.ORDER):
        Gm = GAMES[g]
        for i, date in enumerate(DATES):
            st = second_style(i, gi, g); mmdd = date[5:7] + date[8:]
            n = seen.get((g, st), 0); seen[(g, st)] = n + 1
            alts = ALTS[g].get(KEY.get(st, ''))
            if alts: P2.PICK[g][KEY[st]] = alts[n % len(alts)]
            segs = build_extra(g, st, i) or P2.build(g, st, i + 3)   # +3: other windows than the first video of that day
            hook = hook3(g, st)
            if st == 'L':   # the ladder title names this ladder's first and last level (l0_<n>)
                lk = 'l0_%d' % min(n, sum(k.startswith('l0_') for k in P2.CAPS[g]) - 1)
                a, b, wb = P2.cap(g, 'l0'), P2.cap(g, lk), P2.cw(g, lk)
                for sg in segs:
                    if sg.get('caption') == a: sg['caption'], sg['caption_w'] = b, wb
                    for o in sg.get('overlays', []):
                        if o.get('src') == a: o['src'], o['w'] = b, wb
                hook = P2.CAPS[g][lk][1]
            cfg = dict(name=f'b3_{mmdd}', root=P2.G + g, caption_y=P2.CFG[g]['cy'], caption_w=940, pop='audio/pop_1.wav',
                       bgm='audio/bgm.mp3', date=date, file=f"{Gm['file']}_{mmdd}b", segments=segs)
            gr = dict(P2.GRADE, R='eq=saturation=1.1:contrast=1.03').get(st)
            if gr: cfg['grade'] = gr
            (out / f'{g}_{mmdd}b.json').write_text(json.dumps(cfg, ensure_ascii=False, indent=1))
            meta[f'{g}_{mmdd}b'] = dict(style=st, first=first_style(i, gi, g), hook=hook)
    (HERE / 'meta3.json').write_text(json.dumps(meta, ensure_ascii=False, indent=1))
    for d in DATES:
        mm = d[5:7] + d[8:]; print(d, [(meta[f'{g}_{mm}b']['first'], meta[f'{g}_{mm}b']['style']) for g in P2.ORDER])
