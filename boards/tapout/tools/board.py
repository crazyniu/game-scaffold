#!/usr/bin/env python3
"""LittleJoy universal board tool (format littlejoy-board/1, see ../README.md).

  python3 tools/board.py check              validate every level (exit 1 on errors)
  python3 tools/board.py show 81            print one level as a text grid
  python3 tools/board.py mirror 381 x       add a new level: level 381 flipped (x | y | xy)
  python3 tools/board.py prune              take out every piece that can never matter (see README "Every piece
                                            matters"), then rebuild the mirrored copies from their sources

Standard library only. Run from anywhere; paths are relative to this file.
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LEVELS = os.path.join(ROOT, 'source')
FORMAT = 'littlejoy-board/1'

FACINGS = ('up', 'down', 'left', 'right', 'up-left', 'up-right', 'down-left', 'down-right')
STEP = {'up': (0, -1), 'down': (0, 1), 'left': (-1, 0), 'right': (1, 0),
        'up-left': (-1, -1), 'up-right': (1, -1), 'down-left': (-1, 1), 'down-right': (1, 1)}
FLIP_X = {'left': 'right', 'right': 'left', 'up-left': 'up-right', 'up-right': 'up-left',
          'down-left': 'down-right', 'down-right': 'down-left'}
FLIP_Y = {'up': 'down', 'down': 'up', 'up-left': 'down-left', 'down-left': 'up-left',
          'up-right': 'down-right', 'down-right': 'up-right'}
ROLES = {
    'small': ('plain', 'timer', 'bomb', 'patrol', 'clearer', 'sleeper', 'tethered', 'slow', 'turner'),
    'large': ('plain',),
    'tiny': ('leader', 'follower'),
}
SIZE_WH = {'small': (1, 2), 'large': (2, 3), 'tiny': (1, 1)}
OBSTACLES = ('block', 'popup')
OVERLAYS = ('hazard', 'cage')
UNIT_KEYS = {'role', 'size', 'x', 'y', 'w', 'h', 'facing', 'train', 'alt', 'seconds', 'path'}
OBSTACLE_KEYS = {'type', 'x', 'y', 'w', 'h', 'startsDown', 'facing'}
OVERLAY_KEYS = {'type', 'x', 'y', 'w', 'h', 'durability'}
LEVEL_KEYS = {'format', 'level', 'cols', 'rows', 'mirrorOf', 'units', 'obstacles', 'overlays'}


def path_of(n):
    return os.path.join(LEVELS, 'level_%04d.json' % n)


def level_numbers():
    out = []
    for f in os.listdir(LEVELS):
        if f.startswith('level_') and f.endswith('.json'):
            out.append(int(f[6:-5]))
    return sorted(out)


def load(n):
    with open(path_of(n), encoding='utf-8') as fh:
        return json.load(fh)


def dump(L):
    """One item per line, keys in a fixed order: easy to diff and to read."""
    head = {k: L[k] for k in ('format', 'level', 'cols', 'rows', 'mirrorOf') if k in L}
    lines = ['{']
    for k, v in head.items():
        lines.append('  %s: %s,' % (json.dumps(k), json.dumps(v, ensure_ascii=False)))
    lists = ('units', 'obstacles', 'overlays')
    for li, k in enumerate(lists):
        items = L.get(k, [])
        end = ',' if li < len(lists) - 1 else ''
        if not items:
            lines.append('  %s: []%s' % (json.dumps(k), end))
            continue
        lines.append('  %s: [' % json.dumps(k))
        for ii, it in enumerate(items):
            lines.append('    ' + json.dumps(it, ensure_ascii=False) + (',' if ii < len(items) - 1 else ''))
        lines.append('  ]' + end)
    lines.append('}')
    return '\n'.join(lines) + '\n'


def save(L):
    with open(path_of(L['level']), 'w', encoding='utf-8') as fh:
        fh.write(dump(L))


def cells(it):
    return [(x, y) for y in range(it['y'], it['y'] + it['h']) for x in range(it['x'], it['x'] + it['w'])]


def check_level(L, n):
    errs = []
    e = errs.append
    if L.get('format') != FORMAT:
        e('format must be %s' % FORMAT)
    if L.get('level') != n:
        e('level field %r does not match file number %d' % (L.get('level'), n))
    for k in set(L) - LEVEL_KEYS:
        e('unknown field %r' % k)
    W, H = L.get('cols'), L.get('rows')
    if not isinstance(W, int) or not isinstance(H, int) or W <= 0 or H <= 0:
        return errs + ['cols / rows missing']
    occ = {}

    def place(it, what, main):
        for k in ('x', 'y', 'w', 'h'):
            if not isinstance(it.get(k), int):
                e('%s: %s missing' % (what, k))
                return
        for (x, y) in cells(it):
            if not (0 <= x < W and 0 <= y < H):
                e('%s: cell (%d,%d) outside the board' % (what, x, y))
            elif main:
                if (x, y) in occ:
                    e('%s overlaps %s at (%d,%d)' % (what, occ[(x, y)], x, y))
                occ[(x, y)] = what

    tiny = {}
    for i, u in enumerate(L.get('units', [])):
        what = 'units[%d]' % i
        for k in set(u) - UNIT_KEYS:
            e('%s: unknown field %r' % (what, k))
        size, role = u.get('size'), u.get('role')
        if size not in ROLES or role not in ROLES[size]:
            e('%s: bad size/role %r/%r' % (what, size, role))
            continue
        if u.get('facing') not in FACINGS:
            e('%s: bad facing %r' % (what, u.get('facing')))
            continue
        if '-' in u['facing']:
            if role != 'patrol':
                e('%s: diagonal facing only for patrol' % what)
        else:
            a, b = SIZE_WH[size]
            want = (a, b) if u['facing'] in ('up', 'down') else (b, a)
            if (u.get('w'), u.get('h')) != want:
                e('%s: w×h should be %d×%d for %s %s' % (what, want[0], want[1], size, u['facing']))
        place(u, what, True)
        if size == 'tiny' and not isinstance(u.get('train'), int):
            e('%s: leader / follower needs train' % what)
        if role == 'timer' and not (isinstance(u.get('seconds'), (int, float)) and u['seconds'] > 0):
            e('%s: timer needs seconds' % what)
        if role == 'patrol':
            p = u.get('path')
            if not isinstance(p, list) or len(p) < 2:
                e('%s: patrol needs a path of 2+ points' % what)
            else:
                for pt in p:
                    if not (isinstance(pt, list) and len(pt) == 2 and 0 <= pt[0] < W and 0 <= pt[1] < H):
                        e('%s: path point %r outside the board' % (what, pt))
        if size == 'tiny':
            tiny[(u['x'], u['y'])] = (i, u)
    # trains: every follower faces the unit it follows; following the arrows must end at a leader of the same train
    for (x, y), (i, u) in tiny.items():
        if u['role'] != 'follower':
            continue
        cur, seen = (x, y), set()
        while True:
            if cur in seen:
                e('units[%d]: follower chain loops' % i)
                break
            seen.add(cur)
            got = tiny.get(cur)
            if not got:
                e('units[%d]: follower chain breaks at (%d,%d)' % (i, cur[0], cur[1]))
                break
            j, v = got
            if v.get('train') != u.get('train'):
                e('units[%d]: chain runs into another train (units[%d])' % (i, j))
                break
            if v['role'] == 'leader':
                break
            dx, dy = STEP[v['facing']]
            cur = (cur[0] + dx, cur[1] + dy)
    for i, o in enumerate(L.get('obstacles', [])):
        what = 'obstacles[%d]' % i
        for k in set(o) - OBSTACLE_KEYS:
            e('%s: unknown field %r' % (what, k))
        if o.get('type') == 'popup' and not isinstance(o.get('startsDown'), bool):
            e('%s: popup needs startsDown true/false' % what)
        if o.get('type') == 'block' and o.get('facing') not in ('up', 'down', 'left', 'right'):
            e('%s: block needs facing up/down/left/right' % what)
        if o.get('type') != 'block' and 'facing' in o:
            e('%s: only a block has a facing' % what)
        if o.get('type') not in OBSTACLES:
            e('%s: bad type %r' % (what, o.get('type')))
        if (o.get('w'), o.get('h')) != (1, 1):
            e('%s: obstacles are 1×1' % what)
        place(o, what, True)
    for i, o in enumerate(L.get('overlays', [])):
        what = 'overlays[%d]' % i
        for k in set(o) - OVERLAY_KEYS:
            e('%s: unknown field %r' % (what, k))
        if o.get('type') not in OVERLAYS:
            e('%s: bad type %r' % (what, o.get('type')))
        if o.get('type') == 'cage' and not isinstance(o.get('durability'), (int, float)):
            e('%s: cage needs durability' % what)
        place(o, what, False)
    m = L.get('mirrorOf')
    if m is not None and not (isinstance(m, dict) and isinstance(m.get('level'), int) and m.get('flip') in ('x', 'y', 'xy')):
        e('mirrorOf must be {"level": n, "flip": "x"|"y"|"xy"}')
    return errs


STRAIGHT = ('up', 'down', 'left', 'right')
BACK = {'up': 'down', 'down': 'up', 'left': 'right', 'right': 'left'}


def ray(it, facing, W, H):
    """The cells from a unit's front to the board's edge, every lane it covers."""
    dx, dy = STEP[facing]
    x, y, w, h = it['x'], it['y'], it['w'], it['h']
    if dx:
        cols = range(x + w, W) if dx > 0 else range(x - 1, -1, -1)
        return [(cx, cy) for cx in cols for cy in range(y, y + h)]
    rows = range(y + h, H) if dy > 0 else range(y - 1, -1, -1)
    return [(cx, cy) for cy in rows for cx in range(x, x + w)]


def lanes(L):
    """{unit index: set of cells it can ever drive through}. Units move only along their own facing (a turner also the
    other way), so these sets never change during a level. Patrols have routes, not lanes."""
    W, H = L['cols'], L['rows']
    out = {}
    for i, u in enumerate(L.get('units', [])):
        if u.get('role') == 'patrol' or u.get('facing') not in STRAIGHT:
            continue
        cs = set(ray(u, u['facing'], W, H))
        if u['role'] == 'turner':
            cs |= set(ray(u, BACK[u['facing']], W, H))
        out[i] = cs
    return out


def route(u):
    """Every cell a patrol can stand on."""
    pts = [tuple(p) for p in u.get('path', [])]
    out = set(cells(u))
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        n = max(abs(x1 - x0), abs(y1 - y0), 1)
        for k in range(n + 1):
            out.add((x0 + (x1 - x0) * k // n, y0 + (y1 - y0) * k // n))
    return out


def way_out(x, y, taken, W, H):
    """True if free cells (up, down, left, right) lead from (x, y) to the board's edge: a block there drifts out."""
    todo, seen = [(x, y)], {(x, y)}
    while todo:
        cx, cy = todo.pop()
        if cx in (0, W - 1) or cy in (0, H - 1):
            return True
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            c = (cx + dx, cy + dy)
            if c not in seen and c not in taken:
                seen.add(c)
                todo.append(c)
    return False


def pointless(L):
    """Pieces that can never change how the level plays (README "Every piece matters"). A list of
    (kind, list name, index, message); kind is how prune fixes it: 'drop' the item, 'plain' the unit, 'phase' the popups."""
    W, H = L['cols'], L['rows']
    units = L.get('units', [])
    lane = lanes(L)
    by_cell = {}
    for i, cs in lane.items():
        for c in cs:
            by_cell.setdefault(c, set()).add(i)
    clearers = {i for i in lane if units[i]['role'] == 'clearer'}
    out = []
    full = set()
    for it in units + L.get('obstacles', []) + L.get('overlays', []):
        full |= set(cells(it))
    for k, o in enumerate(L.get('obstacles', [])):
        if not by_cell.get((o['x'], o['y'])):
            out.append(('drop', 'obstacles', k, '%s at (%d,%d): no unit ever drives through it' % (o['type'], o['x'], o['y'])))
        elif o['type'] == 'block' and o.get('facing') in STRAIGHT and not set(ray(o, o['facing'], W, H)) & full:
            out.append(('drop', 'obstacles', k, 'block at (%d,%d): its line is free at the start, leaves after the first tap'
                        % (o['x'], o['y'])))
    for k, o in enumerate(L.get('overlays', [])):
        if o['type'] != 'hazard':
            continue
        who = by_cell.get((o['x'], o['y']), set())
        if not who & clearers:
            out.append(('drop', 'overlays', k, 'hazard at (%d,%d): no clearer drives through it' % (o['x'], o['y'])))
        elif not who - clearers:
            out.append(('drop', 'overlays', k, 'hazard at (%d,%d): only clearers drive through it' % (o['x'], o['y'])))
    # popups in one unit's lane must rise and fall together, or one of them is always up
    pops = {(o['x'], o['y']): k for k, o in enumerate(L.get('obstacles', [])) if o['type'] == 'popup'}
    for i, cs in lane.items():
        mine = sorted(pops[c] for c in cs if c in pops)
        if len({L['obstacles'][k]['startsDown'] for k in mine}) > 1:
            out.append(('phase', 'units', i, 'popups in its lane start up and down: one of them is always raised'))
    # what can ever stand in a unit's way: units, obstacles, overlays, patrol routes, and any cell of another lane
    # (a unit that bumps stops somewhere in its own lane)
    taken = set()
    for j, u in enumerate(units):
        if u.get('role') == 'patrol':
            taken |= route(u)
        else:
            taken |= set(cells(u))
    for o in L.get('obstacles', []) + L.get('overlays', []):
        taken |= set(cells(o))
    for i, cs in lane.items():
        u = units[i]
        r = u['role']
        own = set(cells(u))
        ahead = set(ray(u, u['facing'], W, H))
        blockable = bool(ahead & taken) or any(ahead & cs2 for j, cs2 in lane.items() if j != i)
        hit_by = any(j != i for c in own for j in by_cell.get(c, ()))
        if r == 'clearer':
            haz = {(o['x'], o['y']) for o in L.get('overlays', []) if o['type'] == 'hazard'}
            if not lane[i] & haz:
                out.append(('plain', 'units', i, 'clearer with no hazard in its lane'))
        elif r == 'slow':
            dist = {'up': u['y'], 'down': H - u['y'] - u['h'], 'left': u['x'], 'right': W - u['x'] - u['w']}[u['facing']]
            if dist <= 3:
                out.append(('plain', 'units', i, 'slow unit %d cells from the edge: leaves in one tap like plain' % dist))
        elif r == 'sleeper' and not hit_by:
            out.append(('plain', 'units', i, 'sleeper that no unit can ever run into'))
        elif r in ('tethered', 'turner') and not blockable:
            out.append(('plain', 'units', i, '%s that nothing can ever stop' % r))
        elif r == 'bomb' and not blockable and not hit_by:
            out.append(('plain', 'units', i, 'bomb that can never bump'))
    for j, u in enumerate(units):
        if u.get('role') == 'patrol' and not route(u) & set(by_cell):
            out.append(('report', 'units', j, 'patrol whose route crosses no lane'))
    for k, o in enumerate(L.get('obstacles', [])):
        if o['type'] == 'block' and o.get('facing') in STRAIGHT and block_cost(L, k, o['facing'])[0]:
            out.append(('report', 'obstacles', k, 'block at (%d,%d) faces a unit or block head-on: neither can ever leave'
                        % (o['x'], o['y'])))
    return out


def block_cost(L, k, d):
    """How good facing d is for the k-th obstacle (a block): (head-on locks, line free at the start, cells to the
    edge), lower is better. A lock is a unit in the block's line facing back at it (not a turner, which turns round
    after the bump) or a block already facing back at it: the two stop each other for good."""
    W, H = L['cols'], L['rows']
    o = L['obstacles'][k]
    line = ray(o, d, W, H)
    there = set(line)
    locks = 0
    taken = set()
    for u in L.get('units', []):
        cs = set(route(u)) if u.get('role') == 'patrol' else set(cells(u))
        taken |= cs
        if u.get('facing') == BACK[d] and u.get('role') not in ('turner', 'patrol') and cs & there:
            locks += 1
    for j, b in enumerate(L.get('obstacles', [])):
        taken |= set(cells(b)) if j != k else set()
        if j != k and b['type'] == 'block' and b.get('facing') == BACK[d] and (b['x'], b['y']) in there:
            locks += 1
    for v in L.get('overlays', []):
        taken |= set(cells(v))
    return locks, not (there & taken), len(line)


def face_blocks(L):
    """Give every block without a facing the best one (block_cost; ties: up, right, down, left). Returns how many
    blocks got one and how many of those could not avoid a head-on lock."""
    got = locked = 0
    for k, o in enumerate(L.get('obstacles', [])):
        if o['type'] != 'block' or o.get('facing') in STRAIGHT:
            continue
        costs = [(block_cost(L, k, d), n, d) for n, d in enumerate(('up', 'right', 'down', 'left'))]
        best = min(costs)
        o['facing'] = best[2]
        got += 1
        locked += best[0][0] > 0
    return got, locked


def prune_level(L):
    """Face the blocks, then fix what pointless() finds until nothing is left; returns the messages of what changed."""
    got, locked = face_blocks(L)
    log = ['block given a facing'] * got + ['block facing a unit head-on (no better facing)'] * locked
    for _ in range(10):
        found = [p for p in pointless(L) if p[0] != 'report']
        if not found:
            break
        drop = {('obstacles', k) for kind, li, k, _ in found if kind == 'drop' and li == 'obstacles'}
        drop |= {('overlays', k) for kind, li, k, _ in found if kind == 'drop' and li == 'overlays'}
        for kind, li, k, msg in found:
            log.append(msg)
            if kind == 'plain':
                u = L['units'][k]
                u['role'] = 'plain'
                for f in ('seconds',):
                    u.pop(f, None)
        if any(kind == 'phase' for kind, _, _, _ in found):
            align_popups(L)
        for li in ('obstacles', 'overlays'):
            L[li] = [o for k, o in enumerate(L.get(li, [])) if (li, k) not in drop]
    return log


def align_popups(L):
    """Popups that share a unit's lane get one phase: the majority's (a tie keeps the first one's)."""
    pops = {(o['x'], o['y']): o for o in L.get('obstacles', []) if o['type'] == 'popup'}
    parent = {c: c for c in pops}

    def top(c):
        while parent[c] != c:
            parent[c] = parent[parent[c]]
            c = parent[c]
        return c
    for cs in lanes(L).values():
        mine = [c for c in sorted(cs) if c in pops]
        for c in mine[1:]:
            parent[top(c)] = top(mine[0])
    groups = {}
    for c in sorted(pops, key=lambda c: L['obstacles'].index(pops[c])):
        groups.setdefault(top(c), []).append(pops[c])
    for g in groups.values():
        down = sum(1 for o in g if o['startsDown'])
        phase = g[0]['startsDown'] if down * 2 == len(g) else down * 2 > len(g)
        for o in g:
            o['startsDown'] = phase


def flipped(L, flip, new_level):
    W, H = L['cols'], L['rows']

    def fx(it):
        it = dict(it)
        if 'x' in flip:
            it['x'] = W - it['w'] - it['x']
            if 'facing' in it:
                it['facing'] = FLIP_X.get(it['facing'], it['facing'])
            if 'path' in it:
                it['path'] = [[W - 1 - px, py] for px, py in it['path']]
        if 'y' in flip:
            it['y'] = H - it['h'] - it['y']
            if 'facing' in it:
                it['facing'] = FLIP_Y.get(it['facing'], it['facing'])
            if 'path' in it:
                it['path'] = [[px, H - 1 - py] for px, py in it['path']]
        return it

    out = {'format': FORMAT, 'level': new_level, 'cols': W, 'rows': H,
           'mirrorOf': {'level': L['level'], 'flip': flip}}
    for k in ('units', 'obstacles', 'overlays'):
        out[k] = [fx(it) for it in L.get(k, [])]
    return out


def layout_key(L):
    parts = []
    for k in ('units', 'obstacles', 'overlays'):
        for it in L.get(k, []):
            parts.append(k + json.dumps(it, sort_keys=True))
    return (L['cols'], L['rows'], tuple(sorted(parts)))


GLYPH = {'timer': 'T', 'bomb': 'B', 'patrol': 'P', 'clearer': 'C', 'leader': 'L', 'follower': 'f',
         'sleeper': 'Z', 'tethered': 'H', 'slow': 'S', 'turner': 'R'}
ARROW = {'up': '^', 'down': 'v', 'left': '<', 'right': '>'}


def show(L):
    W, H = L['cols'], L['rows']
    g = [['.'] * W for _ in range(H)]
    for o in L.get('overlays', []):
        for (x, y) in cells(o):
            g[y][x] = '~' if o['type'] == 'hazard' else '#'
    for o in L.get('obstacles', []):
        g[o['y']][o['x']] = 'X' if o['type'] == 'block' else 'U'
    for u in L.get('units', []):
        ch = GLYPH.get(u['role']) or ('G' if u['size'] == 'large' else ARROW.get(u['facing'], '*'))
        for (x, y) in cells(u):
            g[y][x] = ch
    head = 'level %d  %d×%d' % (L['level'], W, H)
    if L.get('mirrorOf'):
        head += '  (level %d flipped %s)' % (L['mirrorOf']['level'], L['mirrorOf']['flip'])
    print(head)
    print('\n'.join(''.join(r) for r in g))
    print('arrows = plain small units by facing, G large, T timer, B bomb, P patrol, C clearer, '
          'L leader, f follower, Z sleeper, H tethered, S slow, R turner, X block, U popup, ~ hazard, # cage')


def prune():
    """Take pointless pieces out of every source level, then rebuild every mirrored level from its source."""
    nums = level_numbers()
    edited, notes = [], {}
    for n in nums:
        L = load(n)
        m = L.get('mirrorOf')
        if m:
            new = flipped(load(m['level']), m['flip'], n)
            if dump(new) != dump(L):
                save(new)
                edited.append(n)
            continue
        before = dump(L)
        log = prune_level(L)
        if dump(L) != before:
            save(L)
            edited.append(n)
            for msg in log:
                kind = msg.split(' at ')[0].split(':')[0]
                notes[kind] = notes.get(kind, 0) + 1
    for k in sorted(notes):
        print('%5d  %s' % (notes[k], k))
    print('%d levels changed' % len(edited))
    return 0


def main(argv):
    if len(argv) < 2 or argv[1] not in ('check', 'show', 'mirror', 'prune'):
        print(__doc__)
        return 2
    cmd = argv[1]
    if cmd == 'show':
        show(load(int(argv[2])))
        return 0
    if cmd == 'mirror':
        src, flip = int(argv[2]), argv[3]
        if flip not in ('x', 'y', 'xy'):
            print('flip must be x, y or xy')
            return 2
        nums = level_numbers()
        keys = {layout_key(load(n)): n for n in nums}
        new = flipped(load(src), flip, nums[-1] + 1)
        if layout_key(new) in keys:
            print('level %d flipped %s is the same layout as level %d: pick another flip or source'
                  % (src, flip, keys[layout_key(new)]))
            return 1
        errs = check_level(new, new['level'])
        if errs:
            print('\n'.join(errs))
            return 1
        save(new)
        print('wrote', os.path.relpath(path_of(new['level']), ROOT))
        return 0
    if cmd == 'prune':
        return prune()
    bad = 0
    seen = {}
    nums = level_numbers()
    for n in nums:
        L = load(n)
        errs = check_level(L, n)
        if not errs:
            errs = ['%s %s' % (('units' if li == 'units' else li) + '[%d]' % k, msg)
                    for kind, li, k, msg in pointless(L)]
        m = L.get('mirrorOf')
        if not errs and m and m['level'] in nums and dump(flipped(load(m['level']), m['flip'], n)) != dump(L):
            errs.append('not level %d flipped %s any more: run prune to rebuild it' % (m['level'], m['flip']))
        for msg in errs:
            print('level %d: %s' % (n, msg))
        bad += bool(errs)
        k = layout_key(L)
        if k in seen:
            print('level %d: same layout as level %d' % (n, seen[k]))
            bad += 1
        seen[k] = n
    if nums != list(range(1, len(nums) + 1)):
        print('level numbers are not 1..%d without gaps' % len(nums))
        bad += 1
    print('%d levels checked, %d with problems' % (len(nums), bad))
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
