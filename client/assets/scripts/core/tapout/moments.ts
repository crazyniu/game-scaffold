/**
 * Key moments of a tap-out level (docs/02 6.0.1, boards/tapout/README.md "Is it hard, and hard for the right reason"): the
 * steps where the choice that looks best loses and another one, which can be worked out from the board, wins.
 *
 * Leaving the board never hurts by itself, so a choice is only real in two places:
 *  - at the start and each time a countdown is out: what now. What tempts is the countdown with the lowest number (`order`,
 *    when another one has to go first) and tapping away whatever is free, at a quick pace, before looking (`sweep`);
 *  - when a bump has to make room: whose. What tempts is a bump that lets somebody out at once. A wrong one costs a bomb
 *    its last spare bump (`bomb`), locks pieces against each other (`jam`) or costs too much time (`time`).
 *
 * A wrong bump whose reason is not near is a guess, not difficulty (`seen` false): no bomb took part and no short ring of
 * pieces that wait for each other (RING) shows why it loses.
 */
import { laneCells } from './layout';
import { FAST, harmless, lowest, Plan, planFrom, stirring, THINK } from './players';
import { Game } from './rules';
import { rescue } from './focus';
import { exits, solve } from './solver';
import { Rng } from '../rng/rng';

export type MomentKind = 'order' | 'sweep' | 'bomb' | 'jam' | 'time';

export interface Moment {
  /** taps of the reference play before it */
  at: number;
  kind: MomentKind;
  /** the piece the plan goes for or taps here */
  right: number;
  /** tempting choices that lose */
  wrong: number[];
  /** choices looked at, the right one included */
  open: number;
  /** the reason is on the screen close by */
  seen: boolean;
}

/** a ring of at most this many pieces that wait for each other is easy to see */
export const RING = 4;

const DIRS = ['up', 'right', 'down', 'left'] as const;

/** pieces standing in the lane of unit i */
function inLane(g: Game, i: number): number[] {
  const u = g.units[i];
  const out = new Set<number>();
  for (const c of laneCells(g, { x: u.x, y: u.y, w: u.w, h: u.h, facing: DIRS[u.dir] })) if (g.grid[c] > 0 && g.grid[c] !== i + 1) out.add(g.grid[c] - 1);
  return Array.from(out);
}

/** a ring of at most `max` pieces, i among them, each standing in the lane of the one before it */
export function ringAt(g: Game, i: number, max = RING): boolean {
  const go = (j: number, depth: number, seen: Set<number>): boolean => {
    for (const k of inLane(g, j)) {
      if (k === i) return true;
      if (depth >= max || seen.has(k) || g.units[k].role === 'patrol') continue;
      seen.add(k);
      if (go(k, depth + 1, seen)) return true;
    }
    return false;
  };
  return go(i, 1, new Set([i]));
}

/** cap of the search that says a choice loses; larger than the one that finds the reference play */
export const SURE = 2500;

function lost(g: Game, pace = THINK): boolean {
  return g.status === 'lost' || (g.status === 'play' && planFrom(g, pace, SURE) === null);
}

/** cap and pace of the search that has the last word on a level that exists: nothing found even by a quick player who looks far */
const LAST = { cap: 15000, secPerTap: 2 };
/** a longer ring still shows on the board, it only takes longer to see */
const LONG_RING = 6;
export function lostForSure(g: Game): boolean {
  return g.status === 'lost' || (lost(g) && !solve(g, LAST).won && planFrom(g, LAST.secPerTap, LAST.cap) === null);
}

/** taps away whatever can leave, and whatever that frees, at a quick pace, until nothing can leave or the level is over */
export function sweep(start: Game, rng: Rng, pace = FAST): Game {
  const g = start.clone();
  for (let k = 0; k < 400 && g.status === 'play'; k++) {
    const e = exits(g);
    if (!e.length) break;
    g.tap(rng.pick(e));
    g.elapse(pace);
  }
  return g;
}

/** the order somebody sweeps in is chance: it is a losing choice when it loses in every one of SWEEPS orders */
export const SWEEPS = 4;
function sweepLoses(g: Game): boolean {
  for (let k = 0; k < SWEEPS; k++) if (!lost(sweep(g, new Rng(k + 1)))) return false;
  return true;
}

/** `sure`: every loss is proved by the long search, for judging a level that exists (slow) */
export function moments(start: Game, plan: Plan, sure = false): Moment[] {
  const loses = sure ? lostForSure : lost;
  const out: Moment[] = [];
  const g = start.clone();
  const told = new Set<string>();
  const clocks = (): number[] => g.units.map((u, i) => (u.timed && !u.gone ? i : -1)).filter((i) => i >= 0);
  let left = clocks().length + 1;
  const opt = { cap: 1200, secPerTap: THINK };
  plan.taps.forEach((tap, at) => {
    const now = clocks();
    if (now.length < left && now.length > 0) {
      left = now.length;
      const next = plan.order.find((i) => !g.units[i].gone) ?? -1;
      const low = lowest(g);
      let wrong: number[] = [];
      if (low !== next && next >= 0) {
        const t = g.clone();
        if (!rescue(t, low, [], opt) || lost(t)) wrong = [low];
      }
      if (wrong.length) out.push({ at, kind: 'order', right: next, wrong, open: now.length, seen: true });
      else if (sweepLoses(g)) out.push({ at, kind: 'sweep', right: next, wrong: [], open: 2, seen: true });
    }
    if (!g.canExit(tap)) {
      const before = new Set(exits(g));
      const others = stirring(g).filter((i) => i !== tap);
      const wrong: number[] = [];
      let open = 1;
      let kind: MomentKind = 'time';
      let seen = true;
      for (const i of others) {
        const t = g.clone();
        t.tap(i);
        // a bomb that shows 1 and goes off with this very bump tempts nobody
        if (t.status === 'lost') continue;
        t.elapse(THINK);
        // tempting: it lets somebody out at once
        if (t.status === 'play' && !exits(t).some((k) => !before.has(k))) continue;
        open++;
        const key = `${i}@${g.units[i].x},${g.units[i].y},${g.units[i].dir}`;
        if (told.has(key) || !loses(t)) continue;
        told.add(key);
        wrong.push(i);
        const spends = !harmless(g, i);
        const ring = t.status === 'play' && !t.units[i].gone && ringAt(t, i, sure ? LONG_RING : RING);
        if (spends) kind = 'bomb';
        else if (ring && kind !== 'bomb') kind = 'jam';
        if (!spends && !ring) seen = false;
      }
      if (wrong.length) out.push({ at, kind, right: tap, wrong, open, seen });
    }
    g.tap(tap);
    g.elapse(THINK);
  });
  return out;
}

/**
 * Another sensible way through: free pieces leave in any order, and where a bump has to make room, any bump that lets
 * somebody out and does not lose may be the one. Null when it comes to nothing (a countdown runs out on the way).
 */
export function otherWay(start: Game, rng: Rng): Plan | null {
  const g = start.clone();
  const taps: number[] = [];
  const order: number[] = [];
  let plan = planFrom(g)?.taps ?? null;
  for (let k = 0; k < start.units.length * 4 && g.status === 'play'; k++) {
    if (!plan?.length) plan = planFrom(g)?.taps ?? null;
    if (!plan) return null;
    let tap = plan[0];
    const free = exits(g);
    const before = new Set(free);
    // a free piece out of turn now and then; a bump out of turn whenever one is as good
    const pool = g.canExit(tap) ? (rng.randf() < 0.3 ? free : []) : stirring(g).filter((i) => {
      const t = g.clone();
      t.tap(i);
      return t.status === 'won' || (t.status === 'play' && exits(t).some((x) => !before.has(x)));
    });
    const other = pool.length ? rng.pick(pool) : tap;
    if (other !== tap) {
      const t = g.clone();
      t.tap(other);
      t.elapse(THINK);
      if (!lost(t)) tap = other;
    }
    plan = tap === plan[0] ? plan.slice(1) : null;
    taps.push(tap);
    g.tap(tap);
    g.elapse(THINK);
    g.units.forEach((u, i) => {
      if (u.timed && u.gone && !order.includes(i)) order.push(i);
    });
  }
  return g.status === 'won' ? { taps, order } : null;
}

/** the fewest key moments met on `count` other sensible ways through: a level is hard only when they lie on every way */
export function fewestMoments(start: Game, count: number, rng: Rng): number {
  let few = Infinity;
  for (let k = 0; k < count; k++) {
    const way = otherWay(start, rng);
    if (way) few = Math.min(few, moments(start, way).filter((m) => m.seen).length);
  }
  return few === Infinity ? 0 : few;
}

/** taps at the start that already lose, of all that change something: exits first, then bumps */
export function losingOpenings(start: Game, sure = false): { exits: number; bumps: number; of: number } {
  const e = exits(start);
  const b = stirring(start);
  const bad = (i: number): boolean => {
    const t = start.clone();
    t.tap(i);
    t.elapse(THINK);
    return sure ? lostForSure(t) : lost(t);
  };
  return { exits: e.filter(bad).length, bumps: b.filter(bad).length, of: e.length + b.length };
}
