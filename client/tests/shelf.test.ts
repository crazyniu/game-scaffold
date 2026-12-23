// Shelf gameplay (boards/shelf/README.md): one or two cases per rule, the boosters, win and lose, and every shipped level.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { passRate } from '../assets/scripts/core/shelf/bot';
import { build, copyLevel, copyPlan, frameOf, generate, iceTooLate, kindOf, paramsFor } from '../assets/scripts/core/shelf/level';
import * as Rules from '../assets/scripts/core/shelf/rules';
import { GameState, LoseReason, Status } from '../assets/scripts/core/shelf/rules';
import { dealSum, measure, pressure, routeAt, squeeze } from '../assets/scripts/core/shelf/solve';
import { NONE, boardsOf, iceGroups, levelFileName, neighbours } from '../assets/scripts/core/shelf/types';
import type { ShelfLevel, ShelfLevelsConfig, ShelfRules } from '../assets/scripts/core/shelf/types';
import { Rng } from '../assets/scripts/core/rng/rng';
import { bases, fits, frameOfLevel, misfit, unseen } from '../tools/shelf/fit';
import { judge, STEPS, stepsOf } from '../tools/shelf/steps';
import { ROOT, readJson } from './helpers';

/** The shelf board: its plan, its bases and its level files */
const CONFIG = join(ROOT, 'boards/shelf');

const cfg = readJson<ShelfLevelsConfig>(join(CONFIG, 'curriculum.json'));
const R: ShelfRules = { boxes: 3, need: 3, tray: 5, trayVideos: 2 };

/** A one-row level: `cells` are the stacks, `orders` the order kinds */
function level(cells: (number[] | null)[], orders: number[], extra: Partial<ShelfLevel> = {}): ShelfLevel {
  return { id: 0, kind: 'normal', cols: cells.length, rows: 1, cells, orders, set: 'a', kinds: 9, ref: [], ...extra };
}
const types = (ev: Rules.GameEvent[]): string => ev.map((e) => e.t).join(' ');

test('a wanted item goes to its order, others to the tray', () => {
  const s = new GameState(level([[0], [0], [0], [3], [1], [1], [1], [2], [2], [2], [3], [3]], [0, 1, 2, 3]), R);
  const a = Rules.tap(s, 0);
  assert.equal(types(a), 'take');
  assert.deepEqual(a[0], { t: 'take', cell: 0, kind: 0, box: 0, slot: 0, depth: 0, next: NONE, pulled: false });
  assert.equal(s.boxes[0].have, 1);
  const b = Rules.tap(s, 3);
  assert.equal(b[0].t === 'take' && b[0].box, NONE);
  assert.deepEqual(s.tray, [3]);
  assert.deepEqual(Rules.tap(s, 0), [], 'an empty cell does nothing');
});

test('a full order leaves, the next one arrives and takes what waits in the tray', () => {
  const s = new GameState(level([[0], [0], [0], [3], [3], [1], [1], [1], [2], [2], [2], [3]], [0, 1, 2, 3]), R);
  Rules.tap(s, 3);
  Rules.tap(s, 4);
  assert.deepEqual(s.tray, [3, 3]);
  Rules.tap(s, 0);
  Rules.tap(s, 1);
  const ev = Rules.tap(s, 2);
  assert.equal(types(ev), 'take done order claim claim');
  assert.equal(s.done, 1);
  assert.deepEqual(s.boxes[0], { kind: 3, have: 2 });
  assert.deepEqual(s.tray, []);
  assert.deepEqual(s.queue, []);
});

test('orders that complete from the tray chain on', () => {
  const s = new GameState(level([[0], [0], [0], [3], [3], [3], [1], [1], [1], [2], [2], [2]], [0, 1, 2, 3]), R);
  for (const c of [3, 4, 5, 0, 1]) Rules.tap(s, c);
  const ev = Rules.tap(s, 2);
  assert.equal(types(ev), 'take done order claim claim claim done order');
  assert.equal(s.done, 2);
  assert.equal(s.boxes[0].kind, NONE);
  assert.deepEqual(s.tray, []);
});

test('two orders of one kind: the fuller one fills first', () => {
  const s = new GameState(level([[0], [0], [0], [0], [0], [0], [1], [1], [1]], [0, 1, 0]), R);
  Rules.tap(s, 0);
  Rules.tap(s, 1);
  assert.deepEqual([s.boxes[0].have, s.boxes[2].have], [2, 0]);
  Rules.tap(s, 2);
  assert.equal(s.done, 1);
  Rules.tap(s, 3);
  assert.equal(s.boxes[2].have, 1);
});

test('the level is lost when the last tray slot fills, won when every order is done', () => {
  const cells = [[0], [0], [0], [1], [1], [1], [2], [2], [2], [3], [3], [3], [4], [4], [4]];
  const s = new GameState(level(cells, [0, 1, 2, 3, 4]), R);
  for (const c of [9, 10, 11, 12]) assert.equal(types(Rules.tap(s, c)), 'take');
  assert.equal(Rules.trayFree(s), 1);
  const ev = Rules.tap(s, 13);
  assert.equal(types(ev), 'take lose');
  assert.equal(s.status, Status.Lost);
  assert.equal(s.loseReason, LoseReason.Tray);
  assert.deepEqual(Rules.tap(s, 0), [], 'no taps after the end');

  const w = new GameState(level(cells, [0, 1, 2, 3, 4]), R);
  let last: Rules.GameEvent[] = [];
  for (let c = 0; c < cells.length; c++) last = Rules.tap(w, c);
  assert.equal(last[last.length - 1].t, 'win');
  assert.equal(w.status, Status.Won);
  assert.equal(w.done, 5);
});

test('continuing sweeps the tray into the bag, and bag items still reach their orders', () => {
  const cells = [[0], [0], [0], [1], [1], [1], [2], [2], [2], [3], [3], [3], [4], [4], [4]];
  const s = new GameState(level(cells, [0, 1, 2, 3, 4]), R);
  assert.deepEqual(Rules.revive(s), [], 'nothing to continue while playing');
  for (const c of [9, 10, 11, 12, 13]) Rules.tap(s, c);
  const ev = Rules.revive(s);
  assert.deepEqual(ev, [{ t: 'sweep', kinds: [3, 3, 3, 4, 4] }]);
  assert.equal(s.status, Status.Playing);
  assert.equal(s.revived, 1);
  assert.deepEqual(s.tray, []);
  for (const c of [0, 1]) Rules.tap(s, c);
  const done = Rules.tap(s, 2);
  // order 3 arrives, is filled from the bag at once, then order 4 arrives and takes its two
  assert.equal(types(done), 'take done order claim claim claim done order claim claim');
  assert.deepEqual(s.bag, []);
  assert.equal(s.boxes[0].kind, 4);
  assert.equal(s.boxes[0].have, 2);
});

test('a cell is a stack: the item behind comes forward, and the preview shows it', () => {
  const s = new GameState(level([[0, 1], [0], [0], [1], [1], [2], [2], [2]], [0, 1, 2]), R);
  assert.equal(Rules.front(s, 0), 0);
  assert.equal(Rules.behind(s, 0), 1);
  assert.equal(Rules.behind(s, 1), NONE);
  const ev = Rules.tap(s, 0);
  assert.equal(ev[0].t === 'take' && ev[0].next, 1);
  assert.equal(Rules.front(s, 0), 1);
  assert.deepEqual(Rules.mechanics(s), ['stack'].slice(0, 0), 'no stacks left');
});

test('a covered cell cannot be tapped; taking an item next to it opens it', () => {
  const lv: ShelfLevel = { id: 0, kind: 'normal', cols: 3, rows: 2, cells: [[0], [0], [0], [1], [1], [1]], cover: [0, 2, 3, 5], orders: [0, 1], set: 'a', kinds: 2, ref: [] };
  const s = new GameState(lv, R);
  assert.deepEqual(Rules.mechanics(s), ['cover']);
  assert.equal(Rules.canTap(s, 0), false);
  assert.deepEqual(Rules.tap(s, 0), []);
  assert.deepEqual(Rules.tappable(s), [1, 4]);
  const ev = Rules.tap(s, 1);
  assert.equal(types(ev), 'take open');
  assert.deepEqual(ev[1], { t: 'open', cells: [0, 2] });
  assert.equal(s.cover[4], false);
  assert.equal(s.cover[3], true, 'the cell below-left is not next to it');
  assert.deepEqual(Rules.tappable(s), [0, 2, 4]);
});

test('the magnet completes the leftmost order, also with items behind others or under a cover', () => {
  const lv: ShelfLevel = { id: 0, kind: 'normal', cols: 4, rows: 2, cells: [[1, 0], [0], [2], [1], [0], [1], [2], [2]], cover: [4], orders: [0, 1, 2], set: 'a', kinds: 3, ref: [] };
  const s = new GameState(lv, R);
  assert.equal(Rules.magnetBox(s), 0);
  const ev = Rules.useMagnet(s);
  const takes = ev.filter((e) => e.t === 'take');
  assert.equal(takes.length, 3);
  assert.ok(takes.every((e) => e.t === 'take' && e.pulled && e.kind === 0));
  // front item first (cell 1), then the one behind (cell 0), then the covered one (cell 4)
  assert.deepEqual(takes.map((e) => (e.t === 'take' ? e.cell : -1)), [1, 0, 4]);
  assert.equal(s.done, 1);
  assert.deepEqual(s.stacks[0], [1]);
  assert.equal(s.cover[4], false, 'an emptied cell loses its cover');
  assert.equal(s.taps, 0);
  assert.ok(Rules.fitsLevel(lv, s));
  // the rest is still winnable by plain taps
  for (const c of [0, 3, 5, 2, 6, 7]) Rules.tap(s, c);
  assert.equal(s.status, Status.Won);
});

test('the magnet finishes a part-filled order and wins the level with the last one', () => {
  const s = new GameState(level([[0], [0], [0]], [0]), R);
  Rules.tap(s, 0);
  const ev = Rules.useMagnet(s);
  assert.equal(types(ev), 'take take done order win');
  assert.deepEqual(Rules.useMagnet(s), []);
});

test('a saved position loads back the same, and a save from another level is refused', () => {
  const lv = generate(cfg, 4).level;
  const s = new GameState(lv, cfg.rules);
  for (const c of lv.ref.slice(0, 20)) Rules.tap(s, c);
  const saved = JSON.parse(JSON.stringify(Rules.saveState(s))) as Rules.SavedState;
  const back = Rules.loadState(lv, cfg.rules, saved);
  assert.ok(back);
  assert.equal(Rules.key(back), Rules.key(s));
  assert.deepEqual(back.queue, s.queue);
  assert.equal(back.done, s.done);
  for (const c of lv.ref.slice(20)) Rules.tap(back, c);
  assert.equal(back.status, Status.Won);
  assert.equal(Rules.loadState(generate(cfg, 5).level, cfg.rules, saved), null);
  saved.tray.push(0);
  assert.equal(Rules.loadState(lv, cfg.rules, saved), null, 'an extra item does not add up');
  assert.equal(Rules.loadState(lv, cfg.rules, null), null);
});

test('a damaged save is refused without throwing', () => {
  const lv = generate(cfg, 4).level;
  const s = new GameState(lv, cfg.rules);
  for (const c of lv.ref.slice(0, 6)) Rules.tap(s, c);
  const good = JSON.parse(JSON.stringify(Rules.saveState(s))) as Record<string, unknown>;
  const bad: Record<string, unknown>[] = [
    { boxes: null },
    { boxes: [[0], [1, 0], [2, 0]] },
    { boxes: [null, [1, 0], [2, 0]] },
    { stacks: (good.stacks as unknown[]).map((st, i) => (i === 0 ? null : st)) },
    { stacks: (good.stacks as unknown[]).map((st, i) => (i === 0 ? ['x'] : st)) },
    { cover: 1 },
    { queue: {} },
    { tray: {} },
    { bag: {} },
    { tray: [0.5] },
    { done: 'x' },
  ];
  for (const b of bad) {
    const d = { ...good, ...b } as unknown as Rules.SavedState;
    assert.doesNotThrow(() => Rules.loadState(lv, cfg.rules, d), JSON.stringify(b));
    assert.equal(Rules.loadState(lv, cfg.rules, d), null, JSON.stringify(b));
  }
});

test('the hint points at a wanted item, the one that completes an order first', () => {
  const s = new GameState(level([[0], [0], [0], [1], [1], [1], [4], [2], [2], [2]], [0, 1, 2]), R);
  Rules.tap(s, 3);
  Rules.tap(s, 4);
  assert.equal(Rules.hint(s), 5);
  assert.deepEqual(Rules.wanted(s), [0, 1, 2, 5, 7, 8, 9]);
});

test('boards: a row is cut at gaps and at the cut columns', () => {
  assert.deepEqual(boardsOf(7, [true, true, true, true, true, true, true]), [[0, 6]]);
  assert.deepEqual(boardsOf(7, [true, true, true, true, true, true, true], [3]), [[0, 3], [4, 6]]);
  assert.deepEqual(boardsOf(7, [true, false, true, true, true, false, true]), [[0, 0], [2, 4], [6, 6]]);
  assert.deepEqual(boardsOf(3, [false, false, false]), []);
});

test('making a level: same parameters, same level; the reference solution wins inside the tray', () => {
  for (const p of cfg.fixed) {
    const a = build(p, cfg.rules, 77);
    const b = build(p, cfg.rules, 77);
    assert.deepEqual(a, b, `level ${p.id} is not repeatable`);
  }
  const p = { ...paramsFor(cfg, 10), pass: undefined };
  let built = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const b = build(p, cfg.rules, seed);
    if (!b) continue;
    built++;
    const r = Rules.replay(b.level, cfg.rules, b.level.ref);
    assert.ok(r.ok);
    assert.ok(r.peak <= (p.dig?.peak ?? 0));
    assert.equal(b.level.orders.length * cfg.rules.need, frameOf(p).items);
  }
  assert.ok(built >= 20, `only ${built} of 40 seeds built`);
});

test('parameters that cannot work are reported', () => {
  const p = { id: 0, cols: 5, rows: 3, depth: 1, set: 'a', kinds: 5 };
  assert.throws(() => build({ ...p, map: ['xxxxx', 'xxxxx', 'xxxxx'] }, cfg.rules, 1), /never be opened/);
  assert.throws(() => build({ ...p, cols: 4, rows: 2, kinds: 2 }, cfg.rules, 1), /multiple of 3/);
  assert.throws(() => build({ ...p, kinds: 9 }, cfg.rules, 1), /kinds but only/);
  assert.throws(() => frameOf({ ...p, map: ['ooooo', 'ooooo'] }), /map row 2/);
});

/** The last level of its own; the ones after it are bases seen again */
const LAST = cfg.copies!.from - 1;
const read = (id: number): ShelfLevel => readJson<ShelfLevel>(join(CONFIG, 'levels', `${levelFileName(id)}.json`));
/** Levels that stand on a base of the shared shelf set (boards/shelf/README.md) */
const MADE = new Map(fits().map((p) => [p.id, p]));
const UP_TO_50 = [...MADE.values()].filter((p) => p.id <= LAST);

test('from 51 on every level is a base mirrored or with other items, none of them easy, and no two look alike', () => {
  const c = cfg.copies!;
  assert.deepEqual([LAST, c.order.length, c.sets], [50, cfg.total - 50, ['a', 'b']]);
  assert.equal(copyPlan(cfg, LAST, read(LAST)), null);
  const looks = new Map<number, Set<string>>();
  const seen = new Map<number, number>();
  for (let id = LAST + 1; id <= cfg.total; id++) {
    const source = unseen(c.order[id - LAST - 1]) ?? read(c.order[id - LAST - 1]);
    const plan = copyPlan(cfg, id, source)!;
    const copy = read(id);
    assert.deepEqual(copy, copyLevel(source, plan, id, kindOf(cfg, id)), `level ${id} is not made from ${source.id} (./run.sh shelf-build gen ${id} ${id})`);
    assert.ok(id - (seen.get(source.id) ?? (source.id > cfg.total ? 0 : source.id)) >= 30, `level ${id} comes too soon after another one of ${source.id}`);
    seen.set(source.id, id);
    const look = `${plan.flipX} ${plan.set} ${plan.shift}`;
    const before = looks.get(source.id) ?? new Set([`false ${source.set} 0`]);
    assert.ok(!before.has(look), `level ${id} looks like an earlier one of ${source.id}`);
    looks.set(source.id, before.add(look));
    const [a, b] = [Rules.replay(copy, cfg.rules, copy.ref), Rules.replay(source, cfg.rules, source.ref)];
    assert.deepEqual([a.ok, a.peak], [true, b.peak], `level ${id} plays as ${source.id}`);
    const base = MADE.get(source.id)!;
    const hard = base.tier === 'hard' || base.tier === 'super';
    assert.equal(copy.kind !== 'normal', hard, `label of ${id}`);
    assert.ok(stepsOf(base.got!) >= STEPS.medium[0], `level ${id} is too easy for its place`);
    if (kindOf(cfg, id - 1) !== 'normal') assert.ok(!hard && stepsOf(base.got!) <= STEPS.medium[1], `level ${id} comes after a hard one`);
  }
});

test('the labels stand where the apps in the stores have them: they pay the reward by their own list', () => {
  // up to 1.0.6 a level after 50 has the label of 21 + (id - 51) % 30
  for (let id = LAST + 1; id <= cfg.total; id++) assert.equal(kindOf(cfg, id), kindOf(cfg, 21 + ((id - 51) % 30)), `label ${id}`);
  const want = { 10: 'hard', 16: 'hard', 20: 'hard', 25: 'boss', 30: 'hard', 35: 'hard', 40: 'boss', 45: 'hard', 50: 'boss' };
  assert.deepEqual(Object.fromEntries(Object.entries(cfg.labels).filter(([id]) => Number(id) <= LAST)), want);
  for (let id = 1; id <= cfg.total; id++) assert.equal(read(id).kind, kindOf(cfg, id), `label in the file of ${id}`);
});

test('curriculum.json: every level up to 50 has its parameters there or a base of the shared set, never both, and no base twice', () => {
  const own = cfg.fixed.map((p) => p.id);
  assert.deepEqual([...own, ...UP_TO_50.map((p) => p.id)].sort((a, b) => a - b), Array.from({ length: LAST }, (_, i) => i + 1));
  for (const p of cfg.fixed) assert.equal(p.kind ?? 'normal', kindOf(cfg, p.id));
  assert.equal(new Set([...MADE.values()].map((p) => p.base)).size, MADE.size);
  // the other game on this set shows the base at its own number: the same level never stands at the same number in both
  for (const p of MADE.values()) assert.ok(p.base !== p.id, `level ${p.id} is the same number in Bubble Fish`);
  assert.ok(cfg.rules.tray > 1 && cfg.rules.need > 1 && cfg.rules.boxes > 0);
});

test('every level file is what its parameters or its base make, and its reference solution wins', () => {
  const set = bases();
  for (let id = 1; id <= cfg.total; id++) {
    const path = join(CONFIG, 'levels', `${levelFileName(id)}.json`);
    assert.ok(existsSync(path), `level ${id} has no file (./run.sh shelf-build gen)`);
    const lv = JSON.parse(readFileSync(path, 'utf8')) as ShelfLevel;
    const made = MADE.get(id);
    if (made) assert.deepEqual(misfit(made, lv, set), [], `level ${id} (./run.sh shelf-build fit)`);
    else if (id <= LAST) assert.deepEqual(lv, generate(cfg, id).level, `level ${id} is stale (./run.sh shelf-build gen ${id} ${id})`);
    const r = Rules.replay(lv, cfg.rules, lv.ref);
    assert.ok(r.ok, `level ${id}: the reference solution does not win`);
    assert.ok(r.peak < cfg.rules.tray);
    assert.ok(lv.kinds <= 12, `level ${id}: an item set has 12 kinds`);
    const used = new Set<number>();
    for (const c of lv.cells) for (const k of c ?? []) used.add(k);
    assert.equal(used.size, lv.kinds, `level ${id} does not use every kind`);
  }
});

test('a heap: a cell touches up to six others, both ways, and a mirrored heap keeps every contact', () => {
  for (const pile of [1, -1] as const) {
    for (const [cols, rows] of [[5, 5], [5, 4], [4, 3]]) {
      for (let i = 0; i < cols * rows; i++) {
        const near = neighbours(cols, rows, i, pile);
        assert.ok(near.length <= 6 && new Set(near).size === near.length);
        for (const n of near) assert.ok(neighbours(cols, rows, n, pile).includes(i), `${i} and ${n}`);
        // on the picture a contact is one step along a row, or half a step on the next row
        const x = (c: number): number => (c % cols) + (Math.floor(c / cols) % 2 ? -pile : pile) / 4;
        for (const n of near) assert.ok(Math.abs(x(n) - x(i)) <= 1 && (Math.floor(n / cols) === Math.floor(i / cols) || Math.abs(x(n) - x(i)) === 0.5));
      }
    }
  }
  assert.equal(neighbours(5, 5, 12, 1).length, 6);
  const p = { id: 0, cols: 5, rows: 4, pile: 1 as const, map: ['xoxox', 'ooooo', 'x999x', 'ooooo'], depth: 3, set: 'a', kinds: 8, dig: { rate: 0.97, peak: 4 }, chainIce: true as const };
  let src: ReturnType<typeof build> = null;
  for (let n = 1; !src && n <= 60; n++) src = build(p, R, n);
  assert.ok(src);
  for (const [flipX, flipY] of [[true, false], [false, true], [true, true]]) {
    const copy = copyLevel(src.level, { source: 0, flipX, flipY, set: 'b', shift: 1 }, 1);
    assert.equal(copy.pile, flipX !== flipY ? -1 : 1);
    const [a, b] = [Rules.replay(src.level, R, src.level.ref), Rules.replay(copy, R, copy.ref)];
    assert.ok(a.ok && b.ok && a.peak === b.peak);
  }
});

test('every base of the set is won by its own route on the board it was made on (the heap of Bubble Fish)', () => {
  for (const b of bases()) {
    const r = Rules.replay(b.level, cfg.rules, b.level.ref);
    assert.ok(r.ok && r.peak < cfg.rules.tray, `base ${b.id}`);
    assert.equal(!!b.level.pile, b.id <= 50, `base ${b.id}: only 111 and 113 were made on a shelf`);
  }
});

test('level 10 is the measure of the owner and never changes', () => {
  assert.equal(dealSum(read(10)), '4642a9d3');
});

test('a level on a shared base measures as stored: its key steps, hardly a guess, every obstacle causes one', () => {
  // the whole set takes a minute (./run.sh shelf-build fit measure 11-50); here one of each tier
  for (const id of [17, 24, 30, 42, 50]) {
    const p = MADE.get(id)!;
    const { got, v, why } = judge(p.tier, read(id), cfg.rules);
    assert.equal(v, 0, `level ${id}: ${why.join(', ')}`);
    assert.deepEqual({ ...got, sum: p.got?.sum }, p.got, `level ${id}`);
  }
});

test('the tutorial and level 26: the tray squeeze the solver measures sits in its tier', () => {
  // boards/shelf/README.md "Difficulty" (owner 2026-12-18): a robot's win rate is not the ruler. `got` is what solve.ts measured on the deal
  cfg.tiers.forEach((t, i) => i > 0 && assert.equal(t.tight[0], cfg.tiers[i - 1].tight[1] + 1, 'tiers leave no hole'));
  for (const p of cfg.fixed) {
    const lv = generate(cfg, p.id).level;
    if (!p.tier) {
      assert.ok(p.id <= 5, `level ${p.id} has no tier`);
      assert.ok(Rules.replay(lv, cfg.rules, lv.ref).peak <= 1, `tutorial level ${p.id} needs the tray`);
      continue;
    }
    const band = cfg.tiers[p.tier].tight;
    assert.ok(p.got && p.tight, `level ${p.id} has no measure (./run.sh shelf-build pick)`);
    assert.equal(p.got.sum, dealSum(lv), `level ${p.id}: the measure belongs to another deal (./run.sh shelf-build measure --write)`);
    assert.ok(p.got.tight >= band[0] && p.got.tight <= band[1], `level ${p.id}: ${p.got.tight} tight decisions, tier ${cfg.tiers[p.tier].name} has ${band}`);
    assert.ok(p.got.forced <= p.got.tight && p.got.tight <= p.got.parks);
  }
});

test('the stored measures are what the solver gives, and a tight decision is one where most choices lose', () => {
  for (const id of [6, 10]) {
    const p = paramsFor(cfg, id);
    const lv = generate(cfg, id).level;
    const m = measure(lv, cfg.rules);
    assert.ok(m && p.got);
    assert.deepEqual([m.parks, m.tight, m.forced], [p.got.parks, p.got.tight, p.got.forced], 'level ' + id);
    const route = routeAt(lv, cfg.rules, cfg.rules.tray - 1);
    assert.ok(route && Rules.replay(lv, cfg.rules, route).ok, 'the measured route wins');
  }
  // Every order on screen needs the item behind a 3, and the order of the 3s comes later: one 3 has to wait on the
  // tray. Parking a 5 or a 6 instead is harmless with five tray places and loses with two.
  const toy = level([[3, 0], [3, 1], [3, 2], [0], [0], [1], [1], [2], [2], [5], [5], [5], [6], [6], [6]], [0, 1, 2, 3, 5, 6]);
  const q = squeeze(toy, R);
  assert.deepEqual([q.peak, q.parks, q.choices], [1, 1, [3, 9]]);
  assert.ok(Rules.replay(toy, R, q.route).ok);
  const roomy = pressure(toy, R, q.route);
  assert.deepEqual([roomy.parks, roomy.tight, roomy.forced, roomy.open], [1, 0, 0, 1]);
  const cramped = pressure(toy, { ...R, tray: 2 }, q.route);
  assert.deepEqual([cramped.parks, cramped.edge, cramped.tight, cramped.forced], [1, 1, 1, 0]);
});

test('ice shows a front but does not allow a tap, and a mystery hides each preview', () => {
  const s = new GameState(level([[1, 0], [0, 1, 1], [0]], [0, 1], { frost: [0], mystery: [1] }), R);
  assert.deepEqual(Rules.mechanics(s), ['stack', 'mystery'], 'ice without a number has no card any more');
  assert.equal(Rules.front(s, 0), 1);
  assert.deepEqual(Rules.tap(s, 0), []);
  assert.equal(Rules.behind(s, 0), NONE);
  assert.equal(Rules.behind(s, 1), NONE);
  assert.equal(types(Rules.tap(s, 1)), 'take open');
  assert.equal(Rules.behind(s, 0), 0);
  assert.equal(Rules.front(s, 1), 1);
  assert.equal(Rules.behind(s, 1), NONE);
  assert.equal(Rules.boxFor(s, NONE), NONE);
});

test('faces share orders and tray but never open each other across the seam', () => {
  const s = new GameState(level([[1], [0], [0, 1], [0, 1]], [0, 1], { sides: 2, cols: 2, cover: [2] }), { ...R, boxes: 1 });
  Rules.tap(s, 0);
  assert.deepEqual(s.tray, [1]);
  assert.equal(s.cover[2], true);
  assert.deepEqual(Rules.around(s, 2), [3]);
  for (const i of [1, 3, 2]) Rules.tap(s, i);
  assert.equal(s.done, 1);
  assert.equal(s.boxes[0].have, 1);
  assert.deepEqual(s.tray, []);
  for (const i of [2, 3]) Rules.tap(s, i);
  assert.equal(s.status, Status.Won);
});

test('rocket survives a save, opens the adjacent lock and leaves all items in place', () => {
  const lv = level([[0], [0], [0]], [0], { cover: [0, 1], rocket: 2 });
  const s = new GameState(lv, R);
  assert.equal(types(Rules.armRocket(s)), 'arm');
  assert.deepEqual(Rules.armRocket(s), []);
  const saved = Rules.saveState(s);
  const again = Rules.loadState(lv, R, saved)!;
  assert.deepEqual(again, s);
  assert.equal(Rules.loadState(lv, R, { ...saved, rocket: 1 }), null);
  assert.deepEqual(Rules.tap(again, 2), [{ t: 'launch', cell: 2, target: 1 }, { t: 'open', cells: [1] }]);
  assert.deepEqual(again.stacks, lv.cells);
  assert.deepEqual(again.tray, []);
  assert.deepEqual(Rules.armRocket(again), []);
  // the last cover breaking by a tap sends an unused firework away
  const left = new GameState(level([[0], [0], [0]], [0], { cover: [1], rocket: 2 }), R);
  Rules.armRocket(left);
  assert.equal(types(Rules.tap(left, 0)), 'take open launch');
  assert.equal(left.rocket, NONE);
});

test('shuffle deals the open cells again: depths stay, what the suitcase misses comes to the front', () => {
  const one = { ...R, boxes: 1 };
  const lv = level([[1, 0], [2, 0], [1, 0], [2, 1, 2]], [0, 1, 2]);
  const s = new GameState(lv, one);
  assert.equal(Rules.wanted(s).length, 0);
  assert.equal(Rules.canShuffle(s), true);
  const twin = s.clone();
  const ev = Rules.useShuffle(s);
  assert.equal(types(ev), 'shuffle');
  const e = ev[0] as Extract<Rules.GameEvent, { t: 'shuffle' }>;
  assert.deepEqual(e.cells, [0, 1, 2, 3]);
  assert.deepEqual(e.stacks, s.stacks);
  assert.deepEqual(s.stacks.map((st) => st.length), [2, 2, 2, 3]);
  assert.deepEqual(s.stacks.flat().sort(), lv.cells.flat().sort());
  assert.equal(s.stacks.filter((st) => st[0] === 0).length, 3, 'all three missing items stand in front');
  assert.equal(s.shuffles, 1);
  // the same position shuffles the same way (no Math.random in core)
  Rules.useShuffle(twin);
  assert.deepEqual(twin.stacks, s.stacks);
  // a shuffled run resumes; without its shuffle count the cells no longer match the level
  const saved = Rules.saveState(s);
  assert.deepEqual(Rules.loadState(lv, one, saved), s);
  assert.equal(Rules.loadState(lv, one, { ...saved, shuffles: 0 }), null);
  assert.equal(Rules.loadState(lv, one, { ...saved, stacks: [[0, 1, 2], ...saved.stacks.slice(1)] }), null);
  // and the level is still won from there
  for (let n = 0; n < 40 && s.status === Status.Playing; n++) Rules.tap(s, Rules.hint(s) !== NONE ? Rules.hint(s) : Rules.tappable(s)[0]);
  assert.equal(s.status, Status.Won);
});

test('shuffle leaves covered cells and the firework cell alone, prefers the side in view and is free when pointless', () => {
  const lv = level([[1, 0], [2, 0], [0, 1], [2, 2], [1, 0]], [0, 1, 2], { cols: 5, rows: 1, cover: [3], rocket: 4 });
  const s = new GameState(lv, { ...R, boxes: 1 });
  Rules.armRocket(s);
  const e = Rules.useShuffle(s)[0] as Extract<Rules.GameEvent, { t: 'shuffle' }>;
  assert.deepEqual(e.cells, [0, 1, 2]);
  assert.deepEqual(s.stacks[3], [2, 2]);
  assert.deepEqual(s.stacks[4], [1, 0]);
  assert.equal(s.cover[3], true);
  assert.equal(s.rocket, 4);
  assert.deepEqual(s.stacks.slice(0, 3).map((st) => st[0]), [0, 0, 0]);

  // two sides: the suitcase's items come to the side the player looks at
  for (const side of [0, 1]) {
    const two = new GameState(level([[1, 2], [2, 1], [1, 0], [2, 0], [0, 1], [2, 1]], [0, 1, 2, 1], { cols: 3, rows: 1, sides: 2 }), { ...R, boxes: 1 });
    Rules.useShuffle(two, side);
    assert.deepEqual(two.stacks.slice(side * 3, side * 3 + 3).map((st) => st[0]), [0, 0, 0]);
  }

  // one open cell, or one kind only: nothing happens and nothing is counted
  const single = new GameState(level([[0, 1], [1, 0], [0, 1]], [0, 1], { cover: [1, 2] }), R);
  const same = new GameState(level([[0], [0], [0]], [0]), R);
  for (const g of [single, same]) {
    assert.equal(Rules.canShuffle(g), false);
    assert.deepEqual(Rules.useShuffle(g), []);
    assert.equal(g.shuffles, 0);
  }
});

test('the bag frees the tray without a continue, and the magic box fires once during a chain', () => {
  const lv = level([[1, 1, 1], [2, 2, 2], [0, 0, 0], null, null, null, [3], [3], [3]], [0, 1, 2, 3],
    { rows: 3, cols: 3, frost: [6], cover: [7], magic: 3 });
  const rules = { ...R, boxes: 1 };
  const s = new GameState(lv, rules);
  assert.deepEqual(Rules.useBag(s), []);
  for (const i of [0, 0, 0]) Rules.tap(s, i);
  assert.equal(types(Rules.useBag(s)), 'sweep');
  assert.equal(s.revived, 0);
  assert.deepEqual(s.bag, [1, 1, 1]);
  for (const i of [1, 1, 1, 2, 2]) Rules.tap(s, i);
  const again = Rules.loadState(lv, rules, Rules.saveState(s))!;
  const ev = Rules.tap(again, 2);
  assert.equal(again.done, 3);
  assert.equal(ev.filter(e => e.t === 'magic').length, 1);
  assert.deepEqual(ev.find(e => e.t === 'open'), { t: 'open', cells: [6, 7] });
  assert.deepEqual(again.tray.concat(again.bag), []);
  for (const i of [6, 7, 8]) assert.ok(!types(Rules.tap(again, i)).includes('magic'));
  assert.equal(again.status, Status.Won);
});

test('a locked island cannot borrow a neighbour on the other face; previews need depth', () => {
  const p = { ...paramsFor(cfg, 1), rows: 1, cols: 3, kinds: 1, depth: 1 };
  assert.throws(() => build({ ...p, map: ['ooo', 'xxx'], sides: 2 }, R, 1), /never be opened/);
  assert.throws(() => frameOf({ ...p, map: ['?oo'] }), /second item/);
  assert.throws(() => frameOf({ ...p, map: ['oox'], rocket: 2 }), /rocket/);
});

test('all mechanics debut in the first fifty and every level works with or without the optional firework', () => {
  assert.ok(cfg.total >= 100);
  const debut: Record<string, number> = {};
  for (let id = 1; id <= cfg.total; id++) {
    const lv = readJson<ShelfLevel>(join(CONFIG, 'levels', levelFileName(id) + '.json'));
    const s = new GameState(lv, cfg.rules);
    for (const key of Rules.mechanics(s)) debut[key] ??= id;
    if (lv.magic || lv.chainIce) assert.ok(Rules.replay({ ...lv, magic: undefined, chainIce: undefined }, cfg.rules, lv.ref).ok, 'unassisted ' + id);
    if (lv.sides) {
      const face = (i: number) => Math.floor(i / (lv.cols * lv.rows));
      const changes = lv.ref.filter((v, i) => i > 0 && face(v) !== face(lv.ref[i - 1])).length;
      assert.ok(changes > 0 && changes <= Math.ceil(lv.ref.length / 5), 'switches on ' + id);
    }
    if (lv.rocket === undefined) continue;
    debut.rocket ??= id;
    assert.equal(types(Rules.armRocket(s)), 'arm');
    assert.equal(types(Rules.tap(s, lv.rocket)), 'launch open');
    for (const c of lv.ref) assert.ok(Rules.tap(s, c).length, 'rocket route ' + id);
    assert.equal(s.status, Status.Won);
  }
  assert.deepEqual(debut, { stack: 3, cover: 5, rocket: 12, ice: 17, mystery: 21, sides: 26, magic: 32, block: 36 });
});

test('the first board is safe in any order and the debut levels leave room for mistakes', () => {
  const first = read(1);
  const start = new GameState(first, cfg.rules);
  // Even taking all non-targets first cannot fill the tray. Then every order is on screen.
  assert.equal(first.orders.length, start.boxes.length + 1);
  assert.equal(new Set(first.orders).size, first.orders.length);
  assert.ok(first.ref.length - Rules.wanted(start).length < start.traySize);
  assert.deepEqual(cfg.intro, [1, 2, 3, 5, 7, 8, 12, 13, 15, 17, 21, 26, 32, 36]);
  for (const id of cfg.intro) {
    const lv = read(id);
    assert.equal(lv.kind, 'normal', 'teaching level ' + id);
    if (id > 5) {
      // past the tutorial a lesson holds one key step at most, and a slip can be repaired
      const made = MADE.get(id);
      if (made) assert.ok(stepsOf(made.got!) <= 1 && (made.tier !== 'teach' || made.got!.slips! >= 90), 'lesson ' + id);
      continue;
    }
    assert.ok(Rules.replay(lv, cfg.rules, lv.ref).peak <= 1, 'tray pressure ' + id);
    const rate = passRate(lv, cfg.rules, 9200 + id, 250, { slip: 0.15, peek: 0.2 });
    assert.ok(rate >= 0.88, 'debut difficulty ' + id + ': ' + rate);
  }
  assert.equal(read(32).rocket, undefined);
});

test('linked ice opens once along edges, never across a diagonal, paper, or the next face', () => {
  const lv = level(Array.from({ length: 18 }, (_, i) => [i % 6]), [0, 1, 2, 3, 4, 5], {
    cols: 3, rows: 3, sides: 2, frost: [1, 2, 5, 7, 9, 10], cover: [4], chainIce: true,
  });
  const s = new GameState(lv, R);
  const opened = Rules.tap(s, 0).filter(e => e.t === 'open');
  assert.deepEqual(opened, [{ t: 'open', cells: [1, 2, 5] }]);
  assert.deepEqual(s.cover.flatMap((v, i) => v ? [i] : []), [4, 7, 9, 10]);
  const again = Rules.loadState(lv, R, Rules.saveState(s))!;
  assert.equal(again.chainIce, true);
  Rules.tap(again, 11);
  assert.deepEqual(again.cover.flatMap((v, i) => v ? [i] : []), [4, 7]);
  const plain = new GameState({ ...lv, chainIce: undefined }, R);
  Rules.tap(plain, 0);
  assert.equal(plain.cover[2], true);
});

test('an optional rocket can start a thaw, with no duplicate openings', () => {
  const lv = level([[0], [0], [0], [1], [1], [1]], [0, 1], {
    cols: 3, rows: 2, chainIce: true, frost: [1, 2, 4, 5], rocket: 0,
  });
  const rocket = new GameState(lv, R);
  Rules.armRocket(rocket);
  for (const events of [Rules.tap(rocket, 0)]) {
    const cells = events.flatMap(e => e.t === 'open' ? e.cells : []);
    assert.deepEqual(cells.sort(), [1, 2, 4, 5]);
  }
  assert.throws(() => frameOf({ id: 0, rows: 2, cols: 3, depth: 1, kinds: 2, set: 'a',
    map: ['2oo', 'o2o'], chainIce: true }), /adjacent pair/);
  assert.throws(() => frameOf({ id: 0, rows: 2, cols: 3, depth: 1, kinds: 2, set: 'a',
    map: ['23o', 'ooo'], chainIce: true }), /one number per block/);
});

test('extra tray slots require completed videos and reject duplicates, skips, overclaims and finished games', () => {
  const lv = level([[0], [0], [0]], [0]);
  const s = new GameState(lv, R);
  const key = Rules.key(s);
  assert.equal(cfg.rules.trayVideos, 2);
  assert.equal(Rules.rewardTraySlot(new GameState(lv, { ...R, trayVideos: 0 }), 5, true), false);
  assert.equal(Rules.rewardTraySlot(s, 5, false), false);
  assert.equal(Rules.rewardTraySlot(s, 6, true), false);
  assert.equal(s.traySize, 5);
  assert.ok(Rules.rewardTraySlot(s, 5, true));
  assert.notEqual(Rules.key(s), key);
  assert.equal(Rules.rewardTraySlot(s, 5, true), false);
  assert.equal(s.traySize, 6);
  assert.equal(s.clone().traySize, 6);
  assert.ok(Rules.rewardTraySlot(s, 6, true));
  assert.equal(Rules.rewardTraySlot(s, 7, true), false);
  assert.equal(s.traySize, 7);
  assert.equal(s.taps, 0);
  const won = Rules.replay(lv, R, [0, 1, 2]).s;
  assert.equal(won.traySize, 5);
  assert.equal(Rules.rewardTraySlot(won, 5, true), false);
});

test('the last active well loses at 5, 6 or 7, with the same capacity after resume, revive or bag use', () => {
  const orders = [0, 1, 2, 3, 4, 5];
  const lv = level(orders.flatMap(k => [[k], [k], [k]]), orders);
  for (const capacity of [5, 6, 7]) {
    const s = new GameState(lv, R);
    for (let i = 5; i < capacity; i++) assert.ok(Rules.rewardTraySlot(s, i, true));
    assert.equal(Rules.loadState(lv, R, Rules.saveState(s))?.traySize, capacity);
    for (let i = 0; i < capacity - 1; i++) Rules.tap(s, 9 + i);
    const back = Rules.loadState(lv, R, Rules.saveState(s))!;
    assert.equal(Rules.trayFree(back), 1);
    assert.equal(back.status, Status.Playing);
    const copy = back.clone();
    Rules.useBag(copy);
    assert.equal(Rules.trayFree(copy), capacity);
    Rules.tap(back, 8 + capacity);
    assert.equal(back.status, Status.Lost);
    const full = Rules.loadState(lv, R, Rules.saveState(back))!;
    assert.equal(full.loseReason, LoseReason.Tray);
    assert.equal(Rules.rewardTraySlot(full, capacity, true), false);
    Rules.revive(full);
    assert.equal(Rules.trayFree(full), capacity);
    assert.equal(full.bag.length, capacity);
    assert.equal(new GameState(lv, R).traySize, 5);
  }
});

test('legacy runs default to five places and invalid reward counts never unlock slots', () => {
  const lv = level([[0], [0], [0]], [0]);
  const d = Rules.saveState(new GameState(lv, R));
  delete d.trayRewards;
  assert.equal(Rules.loadState(lv, R, d)?.traySize, 5);
  for (const trayRewards of [-1, 1.5, 3, NaN]) assert.equal(Rules.loadState(lv, R, { ...d, trayRewards }), null);
});

/** Four suitcases of one kind each, their items in open cells 0-3; the ice under test follows */
const packs = [[0, 0, 0], [1, 1, 1], [2, 2, 2], [3, 3, 3]];
const pack = (s: GameState, cell: number): Rules.GameEvent[] => [0, 0, 0].flatMap(() => Rules.tap(s, cell));

test('ice with a number thaws after that many packed suitcases, on both faces, and never because of a neighbour', () => {
  const lv = level([...packs, [4], [4], [4, 5], [5], [5], null], [3, 0, 1, 2, 4, 5], { cols: 5, sides: 2, frost: [4, 6, 7], thaw: [2, 2, 3] });
  const s = new GameState(lv, R);
  assert.deepEqual([4, 6, 7, 0].map((c) => Rules.iceLeft(s, c)), [2, 2, 3, 0]);
  assert.deepEqual(Rules.mechanics(s), ['stack', 'ice', 'sides']);
  assert.deepEqual(Rules.tap(s, 4), [], 'locked');
  assert.equal(Rules.front(s, 6), 4, 'the item in the ice is seen');
  // the neighbour of the ice on cell 4 leaves three times: only the packed suitcase counts
  assert.equal(types(pack(s, 3)), 'take take take done order');
  assert.deepEqual([4, 6, 7].map((c) => Rules.iceLeft(s, c)), [1, 1, 2]);
  const again = Rules.loadState(lv, R, Rules.saveState(s))!;
  assert.deepEqual(again, s, 'a saved run keeps the numbers');
  const ev = pack(again, 0);
  assert.deepEqual(ev.filter((e) => e.t === 'open'), [{ t: 'open', cells: [4, 6] }]);
  assert.equal(types(ev), 'take take take done open order');
  assert.deepEqual([4, 6, 7].map((c) => Rules.iceLeft(again, c)), [0, 0, 1]);
  assert.equal(Rules.loadState(lv, R, { ...Rules.saveState(again), cover: [4, 7] }), null, 'ice past its number');
  // a neighbour still tears paper
  const paper = new GameState(level([[0, 1], [0], [0], [1], [1]], [0, 1], { cover: [1], frost: [2], thaw: [1] }), R);
  assert.deepEqual(Rules.tap(paper, 0).filter((e) => e.t === 'open'), [{ t: 'open', cells: [1] }]);
});

test('suitcases packed in one move count one by one, and waiting items count like tapped ones', () => {
  const s = new GameState(level([[1], [1], [1], [0], [0], [0], [2], [2], [2]], [0, 1, 2], { frost: [6, 7], thaw: [1, 2] }), { ...R, boxes: 1 });
  for (const i of [0, 1, 2]) Rules.tap(s, i);
  Rules.useBag(s);
  for (const i of [3, 4]) Rules.tap(s, i);
  const ev = Rules.tap(s, 5);
  assert.equal(types(ev), 'take done open order claim claim claim done open order');
  assert.deepEqual(ev.filter((e) => e.t === 'open'), [{ t: 'open', cells: [6] }, { t: 'open', cells: [7] }]);
});

test('boosters open ice whatever its number says; a shuffle and a full tray leave the number alone', () => {
  const ice = { cols: 4, rows: 2, frost: [4, 5, 6], thaw: [3, 3, 4] };
  const cells = [[0], [0], [0], [1], [1], [1], [2], [2, 2]];
  // Rocket: its neighbour, and the whole block when the ice is linked
  for (const [chainIce, opened] of [[undefined, [4]], [true, [4, 5, 6]]] as [true | undefined, number[]][]) {
    const s = new GameState(level(cells, [0, 1, 2], { ...ice, thaw: chainIce ? [3, 3, 3] : ice.thaw, chainIce, rocket: 0 }), R);
    Rules.armRocket(s);
    assert.deepEqual(Rules.tap(s, 0)[1], { t: 'open', cells: opened });
  }
  // Magnet: pulls out of the ice, which stays until its number is reached
  const m = new GameState(level([[0, 1], [0], [0, 2], [1], [1], [2], [2]], [0, 1, 2], { frost: [0, 5], thaw: [2, 2] }), R);
  Rules.useMagnet(m);
  assert.equal(m.done, 1);
  assert.deepEqual([Rules.front(m, 0), Rules.iceLeft(m, 0), Rules.iceLeft(m, 5)], [1, 1, 1]);
  Rules.useMagnet(m);
  assert.equal(m.done, 2);
  assert.ok(!m.cover.includes(true), 'the second suitcase thaws the rest');
  // Magic Box: what thaws with the same suitcase goes first, then the row with the most covers opens
  const box = new GameState(level([[0], [0], [0], [1], [1], [1], [2], [2], [2]], [0, 1, 2], { cols: 3, rows: 3, frost: [3, 6, 7], thaw: [1, 9, 9], magic: 1 }), R);
  const ev = [0, 1, 2].flatMap((c) => Rules.tap(box, c));
  assert.deepEqual(ev.filter((e) => e.t === 'open' || e.t === 'magic'), [{ t: 'open', cells: [3] }, { t: 'magic' }, { t: 'open', cells: [6, 7] }]);
  // Shuffle leaves ice alone
  const sh = new GameState(level([[0, 1], [1, 0], [0, 1], [2, 2], [2]], [0, 1, 2], { frost: [3], thaw: [1] }), R);
  Rules.useShuffle(sh);
  assert.deepEqual([sh.stacks[3], Rules.iceLeft(sh, 3)], [[2, 2], 1]);
});

test('ice never strands the player: with nothing left to tap the lowest number thaws at once', () => {
  const lv = level([[1], [1], [2], [0], [0], [0], [1], [2], [2]], [0, 1, 2], { frost: [3, 4, 5, 6, 7, 8], thaw: [2, 2, 2, 5, 5, 5] });
  const s = new GameState(lv, { ...R, boxes: 1 });
  for (const i of [0, 1]) assert.equal(types(Rules.tap(s, i)), 'take');
  assert.deepEqual(Rules.tap(s, 2).filter((e) => e.t === 'open'), [{ t: 'open', cells: [3, 4, 5] }]);
  assert.equal(Rules.iceLeft(s, 6), 5);
  // the item that empties the shelf also fills the tray: the continue thaws it
  const full = new GameState(lv, { ...R, boxes: 1, tray: 3, trayVideos: 0 });
  for (const i of [0, 1, 2]) Rules.tap(full, i);
  assert.equal(full.status, Status.Lost);
  assert.equal(types(Rules.revive(full)), 'sweep open');
  assert.deepEqual(Rules.tappable(full), [3, 4, 5]);
});

test('no designed level can run dry before its ice thaws, however it is played', () => {
  for (let id = 1; id <= LAST; id++) {
    const lv = read(id);
    if (!lv.frost) continue;
    assert.equal(iceTooLate(frameOfLevel(lv), cfg.rules), NONE, 'level ' + id);
    for (let seed = 1; seed <= 6; seed++) {
      const rng = new Rng(id * 100 + seed);
      const s = new GameState({ ...lv, magic: undefined }, cfg.rules);
      // odd seeds use both video places and never the bag; even ones sweep the tray whenever it is nearly full
      if (seed % 2) for (const slot of [5, 6]) Rules.rewardTraySlot(s, slot, true);
      while (s.status === Status.Playing) {
        if (seed % 2 === 0 && Rules.trayFree(s) === 1) Rules.useBag(s);
        const cells = Rules.tappable(s);
        assert.ok(cells.length > 0, `level ${id} seed ${seed}: nothing to tap`);
        const early = Rules.tap(s, rng.pick(cells)).some((e) => e.t === 'open' && e.cells.some((c) => s.thaw[c] > s.done));
        assert.ok(!early || seed % 2 === 0, `level ${id} seed ${seed}: ice had to give way without the bag`);
      }
      if (seed % 2 === 0) assert.equal(s.status, Status.Won, `level ${id} seed ${seed}`);
    }
  }
  const p = { id: 0, cols: 4, rows: 2, depth: 3, set: 'a', kinds: 4 };
  assert.equal(iceTooLate(frameOf({ ...p, map: ['oooo', 'o2oo'] }), R), NONE);
  assert.throws(() => build({ ...p, map: ['oooo', 'o9oo'] }, R, 1), /thaws too late/);
});

test('a copied board keeps each number on its ice', () => {
  const src = level([[0], [1], [2], [0], [1], [2], [0], [1], [2]], [0, 1, 2], { cols: 3, rows: 3, kinds: 3, frost: [0, 5], thaw: [2, 7] });
  const out = copyLevel(src, { source: 1, flipX: true, flipY: true, set: 'b', shift: 1 }, 60);
  assert.deepEqual([out.frost, out.thaw], [[3, 8], [7, 2]]);
});

test('every joined block of ice is a rectangle with one number, at most four cells wide: the pictures cover it (game/ice.ts)', () => {
  const shapes = new Set<string>();
  for (let id = 1; id <= LAST; id++) {
    const lv = read(id);
    if (!lv.frost?.length) continue;
    const s = new GameState(lv, cfg.rules);
    for (const cells of iceGroups(lv.cols, lv.rows, s.frost, s.chainIce)) {
      const across = cells.map((c) => c % lv.cols);
      const down = cells.map((c) => Math.floor(c / lv.cols));
      const w = Math.max(...across) - Math.min(...across) + 1;
      const h = Math.max(...down) - Math.min(...down) + 1;
      assert.ok(cells.length === w * h && w <= 4, `level ${id}: ${w}x${h}, ${cells.length} cells`);
      assert.equal(new Set(cells.map((c) => s.thaw[c])).size, 1, `level ${id}: one number`);
      shapes.add(`${w}x${h}`);
    }
  }
  assert.ok(['2x1', '3x1', '4x1', '2x2'].every((x) => shapes.has(x)), `long blocks are seen: ${Array.from(shapes)}`);
});
