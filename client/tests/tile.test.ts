import assert from 'node:assert/strict';
import { test } from 'node:test';
import { join } from 'node:path';
import {
  compile,
  copyLevel,
  copyPlan,
  faces,
  KEY,
  OPENING,
  kindOf,
  levelFileName,
  touches,
  type Board,
  type Plan,
  type TileConfig,
  type TileLevel,
} from '../assets/scripts/core/tile/level';
import {
  act,
  capacity,
  free,
  openIds,
  start,
  verify,
  wins,
  type Action,
  type State,
} from '../assets/scripts/core/tile/rules';
import { generate } from '../assets/scripts/core/tile/generate';
import { play } from '../assets/scripts/core/tile/bot';
import { peakOf, pressure, routeAt } from '../assets/scripts/core/tile/solve';
import { Rng } from '../assets/scripts/core/rng/rng';
import { ROOT, readJson } from './helpers';

// The tile board (boards/tile/README.md): the rules, the solver, and every level in boards/tile/levels.
const BOARD = join(ROOT, 'boards/tile');
const cfg = readJson<TileConfig>(join(BOARD, 'curriculum.json'));
// Levels 1-50 are designed with every obstacle; 51-500 mirror 21-50 (owner 2026-12-18: 「我们实际就做这 50 关。50 关之后，
// 就按照我们之前说的，做左右镜像这些」, and no easy level is copied), so the difficulty curve covers 1-50.
const DESIGNED = cfg.copies!.to;
const catalog = readJson<Plan[]>(join(BOARD, 'plans.json'));
const designs = catalog;
const levelFile = (id: number) => readJson<TileLevel>(join(BOARD, 'levels', levelFileName(id) + '.json'));
test('source catalog matches the complete runtime index', () => {
  assert.equal(cfg.total, 500);
  assert.equal(DESIGNED, 50);
  assert.equal(catalog.length, DESIGNED);
  assert.equal(cfg.fixed.length, DESIGNED);
  catalog.forEach((p, i) => assert.deepEqual({ ...cfg.fixed[i] }, { id: p.id, kind: p.kind, layout: p.layout, tier: p.tier }));
});
test('levels after 50 mirror a designed level, keep its kind and still win by its route', () => {
  const seen = new Set<string>();
  for (let id = DESIGNED + 1; id <= cfg.total; id++) {
    const plan = copyPlan(cfg, id)!;
    assert.ok(plan.source >= cfg.copies!.from && plan.source <= DESIGNED);
    assert.ok(designs[plan.source - 1].tier >= 2, 'no easy level is copied: ' + id);
    assert.ok(plan.flipX || plan.flipY);
    const source = levelFile(plan.source);
    const lv = levelFile(id);
    assert.deepEqual(lv, copyLevel(source, id, plan), 'Level file ' + id);
    assert.equal(kindOf(cfg, id), kindOf(cfg, plan.source));
    assert.notDeepEqual(lv.tiles, source.tiles);
    seen.add(plan.source + '/' + plan.flipX + plan.flipY + plan.turn);
    verify(lv);
  }
  assert.equal(seen.size, cfg.total - DESIGNED, 'no two copies alike');
});
function fixture(n = 6): TileLevel {
  return {
    id: 4,
    rules: 2,
    seed: 681,
    layout: 'Test',
    set: 'reef',
    kind: 'normal',
    tiles: Array.from({ length: n * 3 }, (_, id) => ({ id, face: faces[Math.floor(id / 3)], x: id * 2, y: 0, z: 0 })),
    ref: Array.from({ length: n * 3 }, (_, i) => i),
  };
}
function invariant(b: Board, s: State): void {
  const tiles = b.level.tiles;
  const ids = tiles
    .filter((t) => s.live[t.id] || t.face === KEY)
    .map((t) => t.id)
    .concat(s.tray, s.triples.flat());
  assert.deepEqual(
    ids.sort((a, c) => a - c),
    tiles.map((t) => t.id),
  );
  assert.deepEqual(s.pending.slice().sort(), s.tray.slice().sort());
  for (const t of tiles) {
    const count = tiles.filter((u) => s.live[u.id] && u.z > t.z && touches(t, u)).length;
    assert.equal(s.blockers[t.id], count);
    const chained = t.lock !== undefined && s.live[t.lock];
    assert.equal(free(b, s, t.id), s.live[t.id] && count === 0 && !s.ice[t.id] && !chained);
  }
  for (const face of faces) {
    assert.equal(s.faces.filter((f) => f === face).length, tiles.filter((t) => t.face === face).length);
    assert.ok(s.tray.filter((id) => s.faces[id] === face).length <= 2);
  }
  assert.ok(s.triples.every((group) => group.length === 3 && new Set(group.map((id) => s.faces[id])).size === 1));
}
function moves(b: Board, actions: Action[], initial = start(b)): State {
  return actions.reduce<State>((s, a) => {
    const out = act(b, s, a);
    assert.ok(out, String(a));
    invariant(b, out.state);
    return out.state;
  }, initial);
}
test('four corners, edge contact, blocked sliver, duplicate id and a nonconsecutive upper layer', () => {
  const level = fixture(2);
  [
    [0, 0, 0],
    [2, 0, 0],
    [0, 2, 0],
    [2, 2, 0],
    [1, 1, 3],
    [4, 0, 0],
  ].forEach(([x, y, z], i) => Object.assign(level.tiles[i], { x, y, z }));
  const b = compile(level);
  assert.deepEqual(openIds(b, start(b)), [5, 4]);
  assert.equal(act(b, start(b), 1), null);
  const s = moves(b, [4]);
  assert.equal(act(b, s, 4), null);
  assert.deepEqual(openIds(b, s), [0, 1, 5, 2, 3]);
  assert.deepEqual(moves(b, ['undo'], s), start(b));
  Object.assign(level.tiles[5], { x: 3, y: 1, z: 4 });
  const multi = compile(level);
  assert.equal(moves(multi, [4]).blockers[1], 1);
  assert.equal(moves(multi, [4, 5]).blockers[1], 0);
});
test('group by first appearance while preserving tap order and exact undo after a match', () => {
  const b = compile(fixture());
  const before = moves(b, [0, 3, 1]);
  assert.deepEqual(before.tray, [0, 1, 3]);
  assert.deepEqual(before.pending, [0, 3, 1]);
  const s = moves(b, [2], before);
  assert.deepEqual(s.tray, [3]);
  const back = moves(b, ['undo'], s);
  assert.deepEqual(back, { ...before, undo: null });
  assert.equal(act(b, back, 'undo'), null);
});
test('seventh pickup clears first, otherwise loss freezes play and disables tools', () => {
  const b = compile(fixture());
  const six = moves(b, [0, 3, 6, 1, 9, 4]);
  assert.ok(act(b, moves(b, [0, 3, 6, 1, 9]), 4)!.events.some((e) => e.kind === 'warn'));
  const safe = moves(b, [2], six);
  assert.equal(safe.status, 'playing');
  assert.deepEqual(safe.tray, [3, 4, 6, 9]);
  const full = moves(b, [12], six);
  assert.equal(full.status, 'tray_full');
  assert.deepEqual(full.tray, [0, 1, 3, 4, 6, 9, 12]);
  for (const a of [2, 'magnet', 'undo', 'shuffle'] as const) assert.equal(act(b, full, a), null);
  const r = moves(b, ['continue'], full);
  assert.deepEqual(r.pending, [0, 3, 6, 1]);
  assert.deepEqual(r.tray, [0, 1, 3, 6]);
  assert.equal(r.undo, null);
  const last = moves(b, [9, 4, 12], r);
  assert.equal(act(b, last, 'continue'), null);
});
test('a single rewarded seat survives undo, and changes the warning, match and loss boundaries', () => {
  const b = compile(fixture(8));
  const base = [0, 3, 6, 1, 9, 4];
  const r = { state: moves(b, [...base, 'expand']) };
  assert.equal(capacity(start(b)), 7);
  assert.equal(capacity(r.state), 8);
  assert.equal(act(b, r.state, 'expand'), null);
  assert.equal(capacity(moves(b, ['undo'], r.state)), 8);
  const next = act(b, r.state, 12)!;
  assert.ok(next.events.some((e) => e.kind === 'warn'));
  assert.equal(next.state.status, 'playing');
  const matched = moves(b, [2], next.state);
  assert.equal(matched.status, 'playing');
  assert.equal(matched.tray.length, 5);
  const full = moves(b, [15], next.state);
  assert.equal(full.status, 'tray_full');
  assert.equal(act(b, full, 'expand'), null);
  const revived = moves(b, ['continue'], full);
  assert.equal(capacity(revived), 8);
  assert.equal(revived.tray.length, 5);
  const singles = moves(b, ['expand', 0, 3, 6, 9, 12, 15, 18]);
  assert.equal(moves(b, ['magnet'], singles).tray.length, 6);
  assert.equal(act(b, singles, 'shuffle'), null);
});
test('magnet completes the oldest pair, then singles, including hidden pictures and an atomic seventh seat', () => {
  const level = fixture();
  Object.assign(level.tiles[6], { x: 4, z: 1 });
  const b = compile(level);
  assert.equal(act(b, start(b), 'magnet'), null);
  const r = moves(b, [0, 3, 4, 1, 'magnet', 'magnet']);
  assert.deepEqual(r.triples, [
    [0, 1, 2],
    [3, 4, 5],
  ]);
  assert.equal(r.undo, null);
  const six = moves(b, [0, 3, 6, 9, 12, 15, 'magnet']);
  assert.equal(six.status, 'playing');
  assert.equal(six.tray.length, 5);
});
test('shuffle is seeded, leaves carried faces alone and rejects unchanged or irrecoverable permutations', () => {
  const b = compile(fixture());
  const orig = moves(b, [0, 1, 3]);
  const s = moves(b, ['shuffle'], orig);
  assert.deepEqual(s, moves(b, ['shuffle'], orig));
  assert.deepEqual(s.tray, orig.tray);
  assert.deepEqual(s.live, orig.live);
  assert.ok(s.tray.every((id) => s.faces[id] === orig.faces[id]));
  assert.notDeepEqual(s.faces, orig.faces);
  assert.equal(s.undo, null);
  assert.equal(act(b, moves(b, [0, 3, 6, 9, 12, 15]), 'shuffle'), null);
  const tiny = compile(fixture(1)),
    t = start(tiny);
  assert.equal(act(tiny, t, 'shuffle'), null);
  assert.deepEqual(t, start(tiny));
});
test('shuffle then continue returns the correct ids and preserves the settled partition', () => {
  const b = compile(fixture());
  let s = moves(b, ['shuffle']);
  for (const face of faces.slice(0, 6)) s = moves(b, [s.faces.indexOf(face)], s);
  const id = s.faces.findIndex((_, i) => s.live[i]);
  const lost = moves(b, [id], s);
  const revived = moves(b, ['continue'], lost);
  assert.ok(lost.pending.slice(-3).every((i) => revived.live[i] && revived.faces[i] === lost.faces[i]));
});
test('reject invalid identifiers, geometry, counts, versions and broken references', () => {
  const level = fixture(2);
  for (const change of [{ rules: 1 }, { ref: [0, 1] }, { ref: [0, 0, 2, 3, 4, 5] }, { orders: [] }, { set: 'shelf' }])
    assert.throws(() => verify(Object.assign({}, level, change)));
  for (const change of [
    { id: 2 },
    { x: 1 },
    { x: -1 },
    { y: 0.5 },
    { face: 'bad' },
    { face: 'shell' },
    { ice: 4 },
    { ice: 0 },
    { lock: 1 },
    { back: false },
  ]) {
    const bad = fixture(2);
    Object.assign(bad.tiles[0], change);
    assert.throws(() => verify(bad));
  }
});
test('opening lessons offer their advertised choices', () => {
  const board = (n: number) => verify(generate(designs[n - 1]));
  const reef = board(2);
  assert.ok(
    openIds(reef, start(reef)).some((i) =>
      act(reef, start(reef), i)!.events.some((e) => e.kind === 'expose' && e.ids.length >= 2),
    ),
  );
  const b = board(6);
  function fork(s: State): boolean {
    const choices = openIds(b, s).map((i) => act(b, s, i)!.state);
    if (s.tray.length === 6) {
      return (
        choices.some((next) => next.status === 'tray_full') &&
        choices.some((next) => next.status === 'playing' && next.tray.length === 4)
      );
    }
    return choices.some((next) => !next.triples.length && fork(next));
  }
  assert.ok(fork(start(b)));
  const coral = board(7);
  const initial = start(coral);
  const faces = openIds(coral, initial).map((i) => initial.faces[i]);
  assert.ok(new Set(faces).size < faces.length);
});
test('difficulty is the narrow way the solver measures: every level sits in the band of its tier', () => {
  // boards/tile/README.md "Difficulty": tiers go up without a gap, easiest first.
  cfg.tiers.forEach((t, i) => {
    assert.ok(t.tight[0] <= t.tight[1]);
    if (i) assert.equal(t.tight[0], cfg.tiers[i - 1].tight[1] + 1);
  });
  const tight = (id: number) => designs[id - 1].got!.tight;
  for (const p of designs) {
    const [lo, hi] = p.tight ?? cfg.tiers[p.tier].tight;
    assert.ok(p.got, 'Level ' + p.id + ' has no measure: ./run.sh tile-build pick');
    assert.equal(p.got.hash, compile(levelFile(p.id)).hash, 'The measure of level ' + p.id + ' belongs to another deal');
    assert.ok(p.got.tight >= lo && p.got.tight <= hi, `Level ${p.id}: ${p.got.tight} tight decisions, band ${lo}-${hi}`);
    assert.ok(p.kinds <= OPENING || p.tier >= 2, 'the later pictures join with the medium levels: ' + p.id);
  }
  // Lessons cannot be lost; the first board that can is 6.
  assert.ok(designs.slice(0, 5).every((p) => p.tier === 0 && p.kinds <= 3));
  assert.ok(designs.slice(5).every((p) => p.tier >= 1));
  assert.equal(designs[7].kind, 'hard', 'the first hard level is 8');
  assert.ok(designs.slice(0, 7).every((p) => p.kind === 'normal'), 'no hard level before 8');
  // A lesson level (an obstacle's first board) is never above easy.
  for (const first of Object.values(cfg.intro!)) assert.ok(designs[first - 1].tier <= 1, 'lesson level ' + first);
  // Every hard or boss level is harder than the normal levels around it.
  const normal = designs.filter((p) => p.kind === 'normal').map((p) => p.id);
  for (const p of designs.filter((p) => p.kind !== 'normal')) {
    const before = normal.filter((id) => id < p.id).pop();
    const after = normal.find((id) => id > p.id);
    for (const id of [before, after])
      if (id !== undefined) assert.ok(tight(p.id) > tight(id), `Level ${p.id} should stand above ${id}`);
  }
  // Normal levels get harder from one stretch of ten to the next, and the last level is the hardest of all.
  const stretches = [6, 11, 21, 31, 41].map((lo, i, all) => {
    const ids = normal.filter((id) => id >= lo && id < (all[i + 1] ?? 51));
    return ids.reduce((a, id) => a + tight(id), 0) / ids.length;
  });
  stretches.reduce((last, m, i) => {
    assert.ok(m > last, 'Check the normal levels of stretch ' + (i + 1));
    return m;
  }, -1);
  assert.ok(designs.every((p) => p.id === DESIGNED || tight(p.id) < tight(DESIGNED)), 'the last level is the hardest');
});
test('the stored measures are what the solver gives, and it tells a narrow board from an open one', () => {
  for (const id of [6, 14]) {
    const lv = levelFile(id);
    const m = pressure(compile(lv), lv.ref);
    const { hash: _hash, ...got } = designs[id - 1].got!;
    assert.deepEqual({ picks: m.picks, tight: m.tight, forced: m.forced }, got, 'level ' + id);
  }
  // Any order clears a flat board of six pictures: nothing is tight, two seats are enough.
  const flat = compile(fixture());
  const route = routeAt(flat)!;
  assert.ok(wins(flat, start(flat), route));
  assert.deepEqual(pressure(flat, route), { picks: 12, edge: 0, tight: 0, forced: 0, open: 1, calm: 12 });
  assert.equal(peakOf(flat), 2);
  // Three stacks: a b c a b c a b c on one spot, three corals and three pearls on two others. With a b c a b in the
  // boat only the c still wins: one tight, forced decision.
  const pile = (x: number, list: string, from: number): TileLevel['tiles'] =>
    Array.from(list).map((c, i) => ({ id: from + i, x, y: 0, z: list.length - 1 - i, face: faces['abcdefghi'.indexOf(c)] }));
  const tiles = [...pile(0, 'abcabcabc', 0), ...pile(4, 'iii', 9), ...pile(8, 'hhh', 12)];
  const narrow = compile({ ...fixture(), tiles, ref: [] });
  const way = routeAt(narrow)!;
  assert.ok(wins(narrow, start(narrow), way));
  const m = pressure(narrow, way);
  assert.deepEqual([m.picks, m.tight, m.forced], [10, 1, 1]);
  assert.equal(peakOf(narrow), 6);
  // One stack of four pictures in turn fills the boat before any third copy: no route.
  assert.equal(routeAt(compile({ ...fixture(), tiles: pile(0, 'abcdabcdabcd', 0), ref: [] })), null);
});
test('each obstacle debuts on its lesson level and appears again after it', () => {
  const has: Record<string, (p: Plan) => boolean> = {
    back: (p) => !!p.back,
    pile: (p) => !!p.piles?.length,
    ice: (p) => !!p.ice,
    lock: (p) => !!p.keys || p.rows.some((r) => r[3].includes('k')),
  };
  assert.deepEqual(Object.keys(cfg.intro!).sort(), Object.keys(has).sort());
  for (const [name, first] of Object.entries(cfg.intro!)) {
    const ids = designs.filter(has[name]).map((p) => p.id);
    assert.equal(ids[0], first, name + ' debuts on ' + first);
    assert.ok(ids.length >= 8, name + ' comes back often');
    const lv = levelFile(first);
    const seen = {
      back: lv.tiles.some((t) => t.back && !t.pile),
      pile: lv.tiles.some((t) => t.pile),
      ice: lv.tiles.some((t) => t.ice),
      lock: lv.tiles.some((t) => t.lock !== undefined),
    }[name];
    assert.ok(seen, name + ' is on the board of level ' + first);
  }
  // A debut never shares the board with a newer obstacle.
  const order = Object.entries(cfg.intro!).sort((a, c) => a[1] - c[1]);
  for (const [k, [name, first]] of order.entries())
    for (const [later] of order.slice(k + 1)) assert.ok(!has[later](designs[first - 1]), name + ' lesson stays simple');
});
/** star 0-2 (0 frozen once), shell 3-5 (4 face-down under pearl 10), turtle 6-8 (6 chained to key 9), pearl 10-12. */
function obstacles(): TileLevel {
  const row = ['star', 'star', 'star', 'shell', 'shell', 'shell', 'turtle', 'turtle', 'turtle', KEY] as const;
  const tiles: TileLevel['tiles'] = row.map((face, id) => ({ id, x: id * 2, y: 0, z: 0, face }));
  tiles.push({ id: 10, x: 8, y: 0, z: 1, face: 'pearl' }, { id: 11, x: 20, y: 0, z: 0, face: 'pearl' });
  tiles.push({ id: 12, x: 22, y: 0, z: 0, face: 'pearl' });
  Object.assign(tiles[0], { ice: 1 });
  Object.assign(tiles[4], { back: true });
  Object.assign(tiles[6], { lock: 9 });
  return { ...fixture(), tiles, ref: [9, 1, 2, 10, 3, 5, 4, 0, 6, 7, 8, 11, 12] };
}
test('frozen tiles wait for a triple, chained tiles for their key, and the key never takes a seat', () => {
  const b = verify(obstacles());
  const s0 = start(b);
  for (const id of [0, 4, 6]) assert.equal(act(b, s0, id), null, 'blocked ' + id);
  const keyed = act(b, s0, 9)!;
  assert.deepEqual(keyed.state.tray, []);
  assert.ok(keyed.events.some((e) => e.kind === 'key' && e.ids.join() === '6'));
  invariant(b, keyed.state);
  assert.ok(free(b, keyed.state, 6));
  assert.ok(!free(b, moves(b, ['undo'], keyed.state), 6));
  const s = moves(b, [9, 1, 2, 10, 3, 5]);
  assert.ok(free(b, s, 4), 'the face-down tile is uncovered');
  assert.ok(!free(b, s, 0));
  const cracked = act(b, s, 4)!;
  assert.ok(cracked.events.some((e) => e.kind === 'crack' && e.ids.join() === '0'));
  assert.equal(cracked.state.ice[0], 0);
  assert.ok(free(b, cracked.state, 0));
  const won = moves(b, b.level.ref);
  assert.equal(won.status, 'won');
  assert.equal(won.triples.length, 4);
  const shuffled = act(b, moves(b, [1]), 'shuffle')!.state;
  assert.equal(shuffled.faces[9], KEY);
  assert.equal(shuffled.ice[0], 1);
  const pulled = moves(b, [1, 'magnet']);
  assert.deepEqual(pulled.triples, [[1, 2, 0]]);
});
test('when only ice is left to tap, it thaws a layer at a time', () => {
  const level = fixture(2);
  level.tiles.forEach((t) => (t.face = t.id < 3 ? 'shell' : 'star'));
  for (const id of [3, 4, 5]) level.tiles[id].ice = 2;
  const b = verify({ ...level, ref: [0, 1, 2, 3, 4, 5] });
  const s = moves(b, [0, 1]);
  const out = act(b, s, 2)!;
  assert.equal(out.events.filter((e) => e.kind === 'crack').length, 2);
  assert.deepEqual(openIds(b, out.state), [3, 4, 5]);
});
test('blind piles stack on one spot and show only their top', () => {
  const p = designs[cfg.intro!.pile - 1];
  const lv = levelFile(p.id);
  for (const [x, y, height] of p.piles!) {
    const pile = lv.tiles.filter((t) => t.pile && t.x === x && t.y === y).sort((a, c) => a.z - c.z);
    assert.equal(pile.length, height);
    assert.ok(pile.slice(0, -1).every((t) => t.back));
    assert.ok(!pile[height - 1].back);
  }
});
test('the robot is seeded and cannot lose a lesson level, however carelessly it taps', () => {
  for (let id = 1; id <= 5; id++) {
    const b = compile(levelFile(id));
    for (const slip of [0, 1]) {
      const a = play(b, new Rng(id), slip);
      assert.ok(a.won, 'lesson ' + id + ' lost at slip ' + slip);
      assert.deepEqual(play(b, new Rng(id), slip).route, a.route);
    }
  }
});
test('every designed level file is what its plan and seed make', () => {
  for (const p of designs) assert.deepEqual(levelFile(p.id), generate(p), 'Level file ' + p.id + ': ./run.sh tile-build gen');
});
