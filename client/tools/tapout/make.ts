// What the two level builders share (build.ts: any level from curriculum.json by grade; craft.ts: levels 1-100 by key moments):
// the curriculum, the source layouts, which mechanics a level shows, and the layout with its mechanics before any
// countdown or bomb is on it.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Rng } from '../../assets/scripts/core/rng/rng';
import { BoardLevel } from '../../assets/scripts/core/tapout/board';
import { addCage, addDucks, addMud, makeLarge, makePatrol, makeTrain, Mechanic, MECHANICS, present, strip } from '../../assets/scripts/core/tapout/adders';
import { centre, cut, flip, fromSource, Layout, pruneBlocks } from '../../assets/scripts/core/tapout/layout';
import { aimedTaps, INSIDE, largeWorks, onRim, quickOut } from '../../assets/scripts/core/tapout/matters';
import { DesignPlan } from '../../assets/scripts/core/tapout/roles';
import { Game } from '../../assets/scripts/core/tapout/rules';
import { solve, takeExits } from '../../assets/scripts/core/tapout/solver';

export const ROOT = join(__dirname, '..', '..', '..', 'boards', 'tapout');
export const C = JSON.parse(readFileSync(join(ROOT, 'curriculum.json'), 'utf8')) as Curriculum;

export interface Curriculum {
  /** key steps by kind of level; levels up to `from` are left alone, up to `easyTo` a level is easy */
  keySteps: { from: number; easyTo: number; easy: [number, number]; medium: [number, number]; hard: [number, number] };
  intro: Record<Mechanic, number>;
  hard: number[];
  bumpLesson: number;
  fixed: Record<string, { source: number }>;
  pick: { normal: number; intro: number; hard: number; forceAfter: number; max: { normal: number; intro: number; hard: number } };
  counts: Record<Mechanic, number[]>;
  hardCounts: Record<Mechanic, number[]>;
  introTrapMax: number;
  trapMax: { normal: number; hard: number };
  cageDurability: number[];
  /** share of the pieces that leave before a cage opens, in levels 1-100 after its lesson (tools/tapout/mend.ts) */
  cageOpens: [number, number];
  pressure: {
    timers: Tiered;
    hold: Tiered;
    ropes: Tiered;
    sleepBombs: Tiered;
    bombs: Tiered;
    pace: number;
    rescueShare: number;
    slack: Record<'intro' | 'normal' | 'hard', number>;
    margin: Record<'intro' | 'normal' | 'hard', number>;
    minDig: number[][];
  };
  levels: number[][];
  /** mechanics no level carries any more (the rules stay in the code), with the reason */
  retired?: Record<string, string>;
  /** from level `from` on: more mechanics on a level and casual plays may lose more (owner: harder after level 50) */
  late?: {
    from: number;
    max: { normal: number; hard: number };
    trapMax: { normal: number; hard: number };
    minGrade: number;
    /** --remake: a mirror copy (curriculum.copies) below this grade is too easy after level 50 and is built anew */
    remakeBelow: number;
    goodEnough: number;
    fallback: { tries: number[]; fewerUnits: number };
    dropOrder: Mechanic[];
  };
}

/** the late block when level n is in it */
export const lateAt = (n: number): Curriculum['late'] | undefined => (C.late && n >= C.late.from ? C.late : undefined);

/** rows [from level, min, max] per tier */
export type Tiered = Record<'normal' | 'hard', number[][]>;

/** the row of `rows` for level n: [min, max] of the last row starting at or before n, else [0, 0] */
export function row(rows: number[][], n: number): number[] {
  let out = [0, 0];
  for (const r of rows) if (r[0] <= n) out = [r[1], r[2] ?? r[1]];
  return out;
}

export const PRESSURE: Mechanic[] = ['timer', 'bomb'];

export type Src = { cols: number; rows: number; units: BoardLevel['units']; obstacles: { type: string }[]; overlays: BoardLevel['overlays']; mirrorOf?: unknown };
export const SOURCES: Src[] = [];
for (let k = 1; k <= 1500; k++) SOURCES[k] = JSON.parse(readFileSync(join(ROOT, 'source', `level_${String(k).padStart(4, '0')}.json`), 'utf8')) as Src;

// each level draws from its own share of the hand-made sources (1–1140, no mirrors): the first ~54 levels share no layout
export const ORDER: number[] = [];
for (let k = 2; k <= 1140; k++) if (!SOURCES[k].mirrorOf && !odd(SOURCES[k])) ORDER.push(k);
new Rng(20261214).shuffle(ORDER);
/** sources each level may try; past the end of the list the sources come round again (another window, flip and mechanics) */
export const SHARE = 20;

function odd(s: Src): boolean {
  return s.units.some((u) => u.role === 'patrol' && ((u.path ?? []).length > 2 || u.w === u.h));
}

export const LAYOUT_M: Mechanic[] = ['duck', 'large', 'patrol', 'mud', 'train', 'cage'];

/**
 * the mechanics level n shows, drawn once from the level number: the new one, then the ones not seen for longest that
 * are due (forceAfter), then a random pick of the rest; at most pick.max of them, at least 2
 */
export function draw(n: number, seen: Map<Mechanic, number>): Set<Mechanic> {
  const rng = new Rng(n * 7717);
  const out = new Set<Mechanic>();
  if (n <= 5) return out;
  const hard = C.hard.includes(n);
  const fresh = MECHANICS.find((m) => C.intro[m] === n);
  const late = lateAt(n);
  const max = hard ? (late ?? C.pick).max.hard : fresh ? C.pick.max.intro : (late ?? C.pick).max.normal;
  const p = hard ? C.pick.hard : fresh ? C.pick.intro : C.pick.normal;
  if (fresh) out.add(fresh);
  // the pressure is on every level from its first show; the cap counts the other mechanics
  for (const m of PRESSURE) if (C.intro[m] <= n) out.add(m);
  const others = (): number => Array.from(out).filter((m) => !PRESSURE.includes(m) && m !== fresh).length + (fresh && !PRESSURE.includes(fresh) ? 1 : 0);
  const learned = MECHANICS.filter((m) => C.intro[m] < n && !PRESSURE.includes(m));
  const last = (m: Mechanic): number => seen.get(m) ?? C.intro[m];
  const due = learned.filter((m) => n - last(m) > C.pick.forceAfter).sort((a, b) => last(a) - last(b));
  for (const m of due) if (others() < max) out.add(m);
  for (const m of learned) if (others() < max && !out.has(m) && rng.randf() < p) out.add(m);
  const rest = learned.filter((m) => !out.has(m));
  while (out.size < Math.min(2, out.size + rest.length)) out.add(rest.splice(rng.rangeI(0, rest.length - 1), 1)[0]);
  return out;
}

/**
 * Pieces of the source layout that would do nothing (README "Every piece matters"): large units that are free at the
 * start or in nobody's way go, so do trains whose leader is free at the start; mud whose clearer is free is lifted;
 * of ducks side by side only one stays.
 */
function dropIdle(l: Layout): void {
  // ducks side by side read as one thing: keep the first of each heap
  l.obstacles = l.obstacles.filter((b, k) => !l.obstacles.slice(0, k).some((a) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) <= 1));
  // pieces on the rim of the herd look outside (owner: "they must sit inside")
  l.obstacles = l.obstacles.filter((b) => !onRim(l, b.x, b.y));
  for (let changed = true; changed; ) {
    changed = false;
    const quick = quickOut(l);
    const bad = l.units.findIndex((u, i) => (u.size === 'large' && (!largeWorks(l, i) || aimedTaps(l, i) < INSIDE || onRim(l, u.x, u.y, u.w, u.h))) || (u.role === 'leader' && quick.has(i)));
    if (bad >= 0) {
      const u = l.units[bad];
      l.units = l.units.filter((v, j) => j !== bad && !(u.train !== undefined && v.train === u.train));
      changed = true;
      continue;
    }
    if (l.units.some((u, i) => u.role === 'clearer' && quick.has(i)) || l.overlays.some((o) => o.type === 'hazard' && onRim(l, o.x, o.y))) {
      l.overlays = l.overlays.filter((o) => o.type !== 'hazard');
      for (const u of l.units) if (u.role === 'clearer') u.role = 'plain';
      changed = true;
    }
  }
}

function windows(target: number, src: Layout): number[][][] {
  const all: number[][] = [];
  for (const [w, h] of [[12, 18], [12, 16], [12, 14], [12, 12], [12, 10], [12, 8], [12, 6], [10, 14], [10, 12], [10, 10], [8, 10]]) {
    for (let y0 = 0; y0 + h <= 18; y0 += 1) for (let x0 = 0; x0 + w <= 12; x0 += 2) all.push([x0, y0, x0 + w - 1, y0 + h - 1]);
  }
  const scored = all.map((win) => ({ win, n: cut(src, win).units.length }));
  return [scored.filter((s) => Math.abs(s.n - target) <= Math.max(3, target * 0.12)).map((s) => s.win)];
}

/** the pressure of level n (curriculum "pressure") for the mechanics it shows */
export function planFor(n: number, want: Set<Mechanic>, rng: Rng): DesignPlan {
  const P = C.pressure;
  const tier = C.hard.includes(n) ? 'hard' : 'normal';
  const pick = (t: Tiered): number => {
    const [a, b] = row(t[tier], n);
    return rng.rangeI(a, b);
  };
  const timers = want.has('timer') ? pick(P.timers) : 0;
  // countdowns that can't move yet, by whatever holds the level shows (sleepers and cages after their first show)
  const kinds = (['rope', 'sleeper', 'cage'] as Mechanic[]).filter((k) => want.has(k) && C.intro[k] < n);
  const hold = { rope: 0, sleeper: 0, cage: 0 };
  const nHold = kinds.length ? Math.min(timers, pick(P.hold)) : 0;
  for (let k = 0; k < nHold; k++) hold[rng.pick(kinds) as 'rope' | 'sleeper' | 'cage']++;
  let sleepBombs = want.has('sleeper') && want.has('bomb') && C.intro.sleeper < n ? pick(P.sleepBombs) : 0;
  const ropes = want.has('rope') ? Math.max(hold.rope > 0 ? 0 : 1, pick(P.ropes)) : 0;
  // a level that shows sleepers has at least one
  const sleepers = want.has('sleeper') && hold.sleeper === 0 && sleepBombs === 0 ? (C.intro.sleeper === n ? rng.rangeI(1, 2) : 1) : 0;
  if (want.has('sleeper') && C.intro.sleeper === n) sleepBombs = 0;
  const intro = (m: Mechanic): boolean => C.intro[m] === n;
  return {
    timers,
    hold,
    ropes,
    sleepBombs,
    bombs: want.has('bomb') ? pick(P.bombs) : 0,
    sleepers,
    turners: want.has('turner') ? 1 : 0,
    pace: P.pace,
    slack: P.slack[intro('timer') ? 'intro' : tier],
    margin: P.margin[intro('bomb') ? 'intro' : tier],
    minDig: row(P.minDig, n)[0] || 2,
    rescueShare: P.rescueShare,
    cageDurability: C.cageDurability,
  };
}

export interface Laid {
  layout: Layout;
  win: number[];
  plan: DesignPlan;
}

/**
 * Source layout `source`, flipped, cut to about `units` units and centred, with the mechanics `want` on it, still clearable; or
 * why not. `easy`: it must clear without a bump. `fixed`: the whole source, uncut. `tries`: windows tried with little
 * and with more solver effort. `planOf` is asked once, after the window is chosen, for the countdowns and bombs to come.
 */
export function layOut(
  o: { source: number; how: string; units: number; want: Set<Mechanic>; easy: boolean; hard: boolean; fixed?: boolean; tries: number[] },
  rng: Rng,
  planOf: () => DesignPlan,
): Laid | string {
  const { source, how, units, want, easy, hard, fixed } = o;
  let l = flip(fromSource(SOURCES[source]), how);
  let win = [0, 0, l.cols - 1, l.rows - 1];
  if (!fixed) {
    const wins = windows(Math.round(units * 1.1), l)[0];
    rng.shuffle(wins);
    // a window whose plain layout clears by taking only free units (before the bump lesson) or that the solver clears
    // the solver's usual effort first; on big layouts, where it often gives up too soon, once more with more effort
    const ok = (cap: number) => (w: number[]) => {
      const c = centre(cut(l, w));
      return easy ? peels(c) : solve(Game.from(c), { cap, secPerTap: 2 }).won;
    };
    const [few, more] = o.tries;
    const pickWin = wins.slice(0, few).find(ok(1500)) ?? (easy ? undefined : wins.slice(0, more).find(ok(5000)));
    if (!pickWin) return `source ${source}: no ${easy ? 'bump-free' : 'solvable'} window of ~${units}`;
    win = pickWin;
    l = centre(cut(l, win));
  } else l = centre(l);
  const counts = hard ? C.hardCounts : C.counts;
  const max: Partial<Record<Mechanic, number>> = {};
  for (const m of MECHANICS) max[m] = (counts[m] ?? [0, 0])[1];
  const plan = planOf();
  strip(l, new Set(Array.from(want).filter((m) => LAYOUT_M.includes(m))), max, rng);
  dropIdle(l);
  pruneBlocks(l);
  const have = present(l);
  // still clears: without a bump before the bump lesson, else the solver finds a way
  const fits = (t: Layout): boolean => (easy ? peels(t) : solve(Game.from(t), { cap: 1500, secPerTap: 2 }).won);
  for (const m of LAYOUT_M) {
    if (!want.has(m)) continue;
    const need = rng.rangeI(counts[m][0], counts[m][1]);
    // a mechanic that breaks the level is put somewhere else (up to 4 places) before the try is given up
    let done = false;
    for (let k = 0; k < 4 && !done; k++) {
      const t = copy(l);
      let ok = true;
      if (m === 'large') for (let j = have.large; j < need && ok; j++) ok = makeLarge(t, rng);
      if (m === 'train' && have.train === 0) ok = makeTrain(t, need, rng);
      if (m === 'patrol' && have.patrol === 0) ok = makePatrol(t, rng);
      if (m === 'mud' && have.mud === 0) ok = addMud(t, need, rng);
      if (m === 'cage' && have.cage === 0 && plan.hold.cage === 0) ok = addCage(t, rng.rangeI(C.cageDurability[0], Math.max(C.cageDurability[0], Math.min(C.cageDurability[1], Math.floor(t.units.length / 6)))), rng);
      if (m === 'duck' && have.duck < counts.duck[0]) ok = addDucks(t, need - have.duck, rng) >= counts.duck[0] - have.duck;
      if (!ok) return `source ${source}: could not add ${m}`;
      pruneBlocks(t);
      if (m === 'duck' && t.obstacles.length === 0) continue;
      if (!fits(t)) continue;
      l = t;
      done = true;
    }
    if (!done) return `source ${source}: layout not solvable after adding ${m}`;
  }
  pruneBlocks(l);
  if (want.has('duck') && l.obstacles.length === 0) return `source ${source}: ducks pruned away`;
  return { layout: l, win, plan };
}

export function copy(l: Layout): Layout {
  return { cols: l.cols, rows: l.rows, units: l.units.map((u) => ({ ...u })), obstacles: l.obstacles.map((o) => ({ ...o })), overlays: l.overlays.map((o) => ({ ...o })) };
}

/** clears by tapping only units that can leave: no bump needed */
export function peels(l: Layout): boolean {
  const g = Game.from(l);
  takeExits(g, [], 0);
  return g.status === 'won';
}

