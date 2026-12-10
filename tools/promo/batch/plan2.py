# Batch 2 (2026-12-17 .. 12-23): 5 games x 7 days, seven different edit styles so no two videos look alike
# (user 2026-12-09: avoid duplicate detection, keep styles different; show power-ups in action, not the taps).
#   N native    hard cuts, heavy white/black captions, punchy grade
#   K card      gameplay framed as a card on a blurred copy, sticker captions, smooth slides
#   P power     power-up effects with punch-in zooms and white flashes
#   T teaser    the ending first, then "how did we get here?"
#   L ladder    level 12 vs 60 vs 150 vs 250 with level badges
#   C chill     two long calm shots, soft caption, warm grade, slow dissolves
#   H challenge one shot with a draining timer bar ending on a clear (Animal Out: S looks = skins + farms)
# Day i, game g -> style STY[(i + 3*g) % 7]: every game gets every style once, and each day the five games differ.
import json, os, sys
from pathlib import Path
from PIL import Image
HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent / 'week'))
from plan import GAMES
G = '/Volumes/Lexar/游戏素材/'
DATES = ['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23']
ORDER = ['fishsort', 'flowersort', 'animalout', 'birdsort', 'hungrybirds']
STY = ['N', 'K', 'P', 'T', 'L', 'C', 'H']
CFG = {
 'fishsort':   dict(cy=735, end='overlays/play01/endcard_play_en.png', prof='overlays/social01/c_prof.png', py=1330),
 'flowersort': dict(cy=268, end='overlays/play01/endcard_play_en.png', prof='overlays/social01/c_prof.png', py=1330),
 'animalout':  dict(cy=330, end='overlays/social01/endcard_en.png', prof='overlays/social01/c_prof.png', py=1375),
 'birdsort':   dict(cy=330, end='overlays/social02/endcard_en.png', prof='overlays/social02/c_prof.png', py=1410),
 'hungrybirds': dict(cy=300, end='overlays/social02/endcard_en.png', prof='overlays/social02/c_prof.png', py=1470),
}
CAPS = json.loads((HERE / 'caps2.json').read_text())
R = lambda n: f'raw/{n}.mp4'
SRC = {
 'fishsort': dict(N60=R('L60_20261209-194717'), N120=R('L120_20261209-194815'), N200=R('L200_20261209-194912'),
                  N150=R('L150_20261209-200317'), N250=R('L250_20261209-200414'), O3=R('social_L3_20261209'),
                  O12=R('social_L12_20261209'), O25=R('social_L25_20261209'), O45=R('social_L45_20261209'), O80=R('social_L80_20261209')),
 'flowersort': dict(F20=R('L20_20261209-195013'), F90=R('L90_20261209-195108'), F150=R('L150_20261209-195204'),
                    F50=R('L50_20261209-200515'), F110=R('L110_20261209-200610'), O127=R('social_L127_20261209'),
                    S25=R('social_L25_20261209'), S60=R('social_L60_20261209')),
 'animalout': dict(A100=R('L100_20261209-195303'), A180=R('L180_20261209-195400'), A75=R('L75_20261209-200803'),
                   A130=R('L130_20261209-200901'), O30=R('social_L30_20261209'), O55=R('social_L55_20261209'),
                   SUM=R('farm_L15_summer_20261209'),
                   K120='raw/skin/L120_20261209-210003_skin_8.mp4', K150='raw/skin/L150_20261209-210103_skin_2_farm_winter.mp4',
                   K60='raw/skin/L60_20261209-205802_skin_4.mp4', K75='raw/skin/L75_20261209-210205_skin_7_farm_spring.mp4',
                   K90='raw/skin/L90_20261209-205902_skin_6_farm_autumn.mp4'),
 'birdsort': dict(B10=R('L10_20261209-193913'), B45=R('L45_20261209-194010'), B100=R('L100_20261209-194107'),
                  B170=R('L170_20261209-194204'), B25=R('L25_20261209-195713'), B70=R('L70_20261209-195810'),
                  B135=R('L135_20261209-195906'), BB60='raw/boost/L60_20261209-205306.mp4', BB100='raw/boost/L100_20261209-205352.mp4'),
 'hungrybirds': dict(H8=R('L8_20261209-194304'), H30=R('L30_20261209-194406'), H75=R('L75_20261209-194509'),
                     H150=R('L150_20261209-194612'), H15=R('L15_20261209-200006'), H50=R('L50_20261209-200109'),
                     H110=R('L110_20261209-200211'), HB30='raw/boost/L30_20261209-205442.mp4'),
}
# footage picks per game: (source key, start s[, len, speed])
PICK = {
 'fishsort': dict(
   play=[('N60', 26), ('N120', 14), ('N200', 20), ('N150', 12), ('N250', 32), ('O80', 20), ('O45', 14), ('O25', 18), ('O12', 30)],
   fin=[('O45', 38.6, 2.8, 1), ('O3', 14.6, 2.8, 1), ('O25', 30.6, 2.8, 1), ('O12', 41.0, 2.8, 1)],
   ladder=[('lv12', 'O12', 4), ('lv60', 'N60', 8), ('lv150', 'N150', 6), ('lv250', 'N250', 6)],
   chill=[('N150', 22), ('N60', 30)],
   chal=('O45', 23.4, 2.0),                      # clear lands 8.3 s in
   teaser=[('O45', 38.4, 3.0, 1), ('O45', 0.8, 2.4, 1), ('O45', 12, 3.0, 2.2)]),
 'flowersort': dict(
   play=[('S25', 8), ('S60', 10), ('F90', 20), ('F150', 15), ('F50', 25), ('F110', 25), ('O127', 25), ('S25', 30), ('S60', 50)],
   fin=[('lv02_clear_stars', 0, 2.7, 1), ('lv01_clear_stars', 0, 2.8, 1)],
   ladder=[('lv20', 'F20', 6), ('lv90', 'F90', 8), ('lv150', 'F150', 6)],
   chill=[('S60', 14), ('S25', 40)],
   chal=('S60', 28.7, 1.6),                      # a pot fills at 42 s
   teaser=[('lv02_clear_stars', 0, 2.7, 1), ('lv02_garland_drag', 0, 2.6, 1), ('lv02_rose_x3', 0, 3.0, 1)]),
 'animalout': dict(
   play=[('K60', 10), ('K150', 8), ('K75', 12), ('K90', 14), ('K120', 6), ('K60', 24), ('K150', 22), ('K90', 30), ('K75', 26)],
   fin=[('K120', 30.3, 2.0, 1.6), ('K150', 35.8, 2.0, 1.6), ('K60', 35.3, 2.0, 1.6), ('K75', 36.3, 2.0, 1.6)],
   ladder=[('lv15', 'SUM', 8), ('lv75', 'K75', 8), ('lv130', 'A130', 8), ('lv180', 'A180', 8)],
   chill=[('K75', 4), ('K150', 16)],
   looks=[('K60', 6), ('K120', 8), ('K150', 6), ('K75', 6), ('K90', 6), ('K90', 20)],
   teaser=[('K60', 35.3, 2.4, 1.4), ('K60', 1.0, 2.4, 1), ('K60', 14, 3.0, 2.0)]),
 'birdsort': dict(
   play=[('B10', 15), ('B45', 20), ('B100', 25), ('B170', 8), ('B25', 20), ('B70', 12), ('B135', 25), ('B45', 30), ('B170', 30)],
   fin=[('B10', 27.6, 2.8, 1), ('B45', 41.6, 2.8, 1), ('B100', 45.8, 2.6, 1), ('B25', 33.6, 2.8, 1), ('B135', 45.6, 2.8, 1)],
   ladder=[('lv10', 'B10', 6), ('lv45', 'B45', 6), ('lv100', 'B100', 6), ('lv170', 'B170', 8)],
   chill=[('B70', 15), ('B25', 8)],
   chal=('B45', 28.3, 1.6),
   teaser=[('B100', 45.6, 2.8, 1), ('B100', 3.2, 2.4, 1), ('B100', 20, 3.0, 2.0)]),
 'hungrybirds': dict(
   play=[('H30', 20), ('H150', 25), ('H50', 25), ('H110', 8), ('H15', 25), ('H8', 15), ('H150', 40), ('H50', 35), ('H75', 20)],
   fin=[('H8', 33.5, 2.6, 1.4), ('H15', 47, 2.6, 1.6), ('HB30', 34.0, 3.0, 1.2)],
   ladder=[('lv8', 'H8', 5), ('lv30', 'H30', 5), ('lv75', 'H75', 5), ('lv150', 'H150', 5)],
   chill=[('H50', 10), ('H110', 20)],
   chal=('H8', 20.2, 1.6),
   teaser=[('H15', 46.8, 3.0, 1.3), ('H15', 0.8, 2.4, 1), ('H15', 20, 3.0, 2.0)]),
}
# power-up effects (source key, start, len, focus x, focus y) - filled from the robot-off recordings (boost.json)
BOOST = json.loads((HERE / 'boost.json').read_text()) if (HERE / 'boost.json').exists() else {}
for _g, _m in BOOST.get('_src', {}).items(): SRC[_g].update(_m)
GRADE = dict(N='eq=contrast=1.06:saturation=1.1', P='eq=saturation=1.14:contrast=1.03', T='vignette=PI/5',
             C='eq=saturation=0.96:gamma=1.03,colorbalance=rs=0.05:gs=0.01:bs=-0.04', H='eq=contrast=1.05', S='eq=saturation=1.08')
CAPDIR = HERE / 'caps'


def cap(g, k):
    return f'overlays/social03/{k}.png'


def cw(g, k):
    return Image.open(CAPDIR / g / f'{k}.png').width


def ch(g, k):
    return Image.open(CAPDIR / g / f'{k}.png').height


def src(g, k):
    return SRC[g].get(k) or f'clips/{k}.mp4'


def clip(g, sid, k, st, ln, sp=1.0, **kw):
    s = dict(id=sid, src=src(g, k), start=st, len=ln)
    if sp != 1: s['speed'] = sp
    s.update(kw)
    return s


def with_cap(s, g, k, y, at=0.0):
    s['caption'] = cap(g, k); s['caption_w'] = cw(g, k); s['caption_y'] = y
    if at: s['caption_at'] = at
    return s


def hold(g, k, y):  # the same caption kept on screen across a cut, no pop
    return dict(src=cap(g, k), y=y, w=cw(g, k), fade=False)


def build(g, style, day):
    c, P = CFG[g], PICK[g]
    cy = c['cy']; play = P['play']; rot = lambda lst, n: [lst[(day * 2 + j) % len(lst)] for j in range(n)]
    segs, prof = [], 'pr_' + style.lower()
    if style == 'N':
        a, b, d = rot(play, 3); f = P['fin'][day % len(P['fin'])]
        segs = [with_cap(clip(g, 'a', a[0], a[1], 2.4, 1.3), g, 'n1', cy),
                clip(g, 'b', b[0], b[1], 2.2, 1.6, overlays=[hold(g, 'n1', cy)]),
                with_cap(clip(g, 'c', d[0], d[1], 2.2, 1.6), g, 'n2', cy),
                clip(g, 'fin', *f)]
    elif style == 'K':
        a, b = rot(play, 2); f = P['fin'][(day + 1) % len(P['fin'])]
        k = dict(layout='card')
        segs = [with_cap(clip(g, 'a', a[0], a[1], 3.2, 1.3, **k), g, 'k1', 230),
                with_cap(clip(g, 'b', b[0], b[1], 3.0, 1.5, into=['smoothup', 0.3], **k), g, 'k2', 230),
                clip(g, 'fin', f[0], f[1], f[2], f[3], into=['smoothup', 0.3], overlays=[hold(g, 'k2', 230)], **k)]
    elif style == 'P':
        bl = BOOST[g]; first = bl[0]
        hk = BOOST.get('_hook', {}).get(g) or [first[0], max(0, first[1] - 2.2)]
        segs = [with_cap(clip(g, 'hook', hk[0], hk[1], 1.8, 1, zoom=[1, 1.06]), g, 'p1', cy + 90)]
        for j, (k_, st, ln, fx, fy) in enumerate(bl[:3]):
            s = clip(g, f'fx{j}', k_, st, ln, 1, zoom=[1.0, 1.22, fx, fy, 0.35], into=['fadewhite', 0.15])
            if j == 0: with_cap(s, g, 'p2', cy + 90, 0.2)
            else: s['overlays'] = [hold(g, 'p2', cy + 90)]
            segs.append(s)
        f = P['fin'][(day + 2) % len(P['fin'])]
        segs.append(clip(g, 'fin', *f, into=['fadewhite', 0.15]))
    elif style == 'T':
        t0, t1, t2 = P['teaser']
        segs = [with_cap(clip(g, 'end1', t0[0], t0[1], t0[2], t0[3], zoom=[1.0, 1.12, 0.5, 0.5]), g, 't1', cy),
                with_cap(clip(g, 'start', t1[0], t1[1], t1[2], t1[3], into=['fadeblack', 0.4]), g, 't2', cy, 0.2),
                clip(g, 'play', t2[0], t2[1], t2[2], t2[3], into=['slideup', 0.25])]
    elif style == 'L':
        by = cy + 150
        for j, (badge, k_, st) in enumerate(P['ladder']):
            s = clip(g, badge, k_, st, 2.6, 1.4, overlays=[dict(src=cap(g, badge), y=by, w=cw(g, badge), at=0.15, pop=True)])
            if j == 0: with_cap(s, g, 'l0', cy)
            else: s['overlays'].insert(0, hold(g, 'l0', cy)); s['into'] = ['wipeup', 0.25]
            segs.append(s)
        prof = None
    elif style == 'C':
        a, b = P['chill']
        segs = [clip(g, 'calm1', a[0], a[1], 5.0, 1.0, overlays=[dict(src=cap(g, 'c1'), y=cy, w=cw(g, 'c1'), at=0.6)]),
                clip(g, 'calm2', b[0], b[1], 5.0, 1.0, into=['dissolve', 0.8])]
    elif style == 'H':
        k_, st, sp = P['chal']
        s = with_cap(clip(g, 'chal', k_, st, 10.0, sp, timer=dict(y=cy + ch(g, 'h1') // 2 + 45, at=0.0, d=8.3)), g, 'h1', cy)
        s['overlays'] = [dict(src=cap(g, 'h2'), y=1150, w=cw(g, 'h2'), at=8.5, pop=True)]
        segs = [s]
    elif style == 'S':
        lk = P['looks']
        for j, (k_, st) in enumerate(lk):
            last = j == len(lk) - 1
            s = clip(g, f'look{j}', k_, st, 2.4 if last else 1.6, 1.2 if last else 1.0)
            if j == 0: with_cap(s, g, 's1', cy)
            elif last: with_cap(s, g, 's2', cy, 0.1)
            else: s['overlays'] = [hold(g, 's1', cy)]
            if j: s['into'] = [['circleopen', 'radial'][j % 2], 0.25]
            segs.append(s)
    # end card: game art + call to action in this video's caption style + the site address just above it
    pk = prof or None
    pw = cw(g, pk) if pk else 900
    ph = ch(g, pk) if pk else 150
    ov = [dict(src=G + '_shared/overlays/site_pill.png', y=c['py'] - max(135, ph // 2 + 75), w=514, at=0.6)]
    if g == 'flowersort':
        ov.insert(0, dict(src='overlays/play01/logo_800.png', y=360, w=760, at=0.1))
    into = dict(N=['fade', 0.25], C=['dissolve', 0.7], H=['fadewhite', 0.3]).get(style, ['fade', 0.35])
    segs.append(dict(id='end', kind='end', src=c['end'], len=3.4, into=into, caption=cap(g, pk) if pk else c['prof'],
                     caption_at=0.35, caption_y=c['py'], caption_w=pw, bgm_at=5, overlays=ov))
    return segs


def hook_line(g, style):
    t = lambda k: CAPS[g][k][1].replace('|', ' ')
    f = dict(N=lambda: t('n1'), K=lambda: t('k1'), P=lambda: (t('p1').capitalize() + ' ' if g in ('flowersort', 'fishsort') else 'Power-ups! ') + t('p2'), T=lambda: 'Wait for the ending...',
             L=lambda: t('l0'), C=lambda: t('c1')[0].upper() + t('c1')[1:], H=lambda: t('h1'), S=lambda: t('s1'))
    return f[style]()


if __name__ == '__main__':
    out = HERE / 'cuts'; out.mkdir(exist_ok=True)
    meta = {}
    for gi, g in enumerate(ORDER):
        Gm = GAMES[g]
        for i, date in enumerate(DATES):
            style = STY[(i + 3 * gi) % 7]
            if g == 'animalout' and style == 'H': style = 'S'
            mmdd = date[5:7] + date[8:]
            cfg = dict(name=f'b2_{mmdd}', root=G + g, caption_y=CFG[g]['cy'], caption_w=940, pop='audio/pop_1.wav',
                       bgm='audio/bgm.mp3', date=date, file=f"{Gm['file']}_{mmdd}", segments=build(g, style, i))
            if style in GRADE: cfg['grade'] = GRADE[style]
            (out / f'{g}_{mmdd}.json').write_text(json.dumps(cfg, ensure_ascii=False, indent=1))
            meta[f'{g}_{mmdd}'] = dict(style=style, hook=hook_line(g, style))
    (HERE / 'meta.json').write_text(json.dumps(meta, ensure_ascii=False, indent=1))
    from collections import Counter
    for d in DATES:
        mm = d[5:7] + d[8:]; print(d, [meta[f'{g}_{mm}']['style'] for g in ORDER])
