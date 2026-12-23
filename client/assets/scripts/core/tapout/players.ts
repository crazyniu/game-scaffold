/**
 * Players that measure a tap-out level (boards/tapout/README.md "Is it hard, and hard for the right reason"). They check a
 * level, they never aim it (docs/02 6.0.1).
 *
 * Thoughtless ways of tapping, at the pace of somebody who does not think (`FAST`):
 *  - `any`: any piece at all;
 *  - `free`: any piece that can leave, else any bump that moves something;
 *  - `glance`: like `free`, but keeps bumps away from bombs, whose counters are easy to see;
 *  - `near`: the free piece nearest to the lowest countdown, else the nearest harmless bump.
 * Players who think: `planner` works out which countdown goes first and whose bump is spent before the first tap (the clocks
 * wait for it) and then takes `THINK` seconds a tap; `slip` is the planner with one tap in ten going wrong.
 *
 * Hearts (Animal Out docs/01 "Hearts", the same in every tap-out game): from level 6 a dead tap (the piece already touches
 * what blocks it and nothing on the board changes) costs one of five hearts.
 */
import { Rng } from '../rng/rng';
import { rescue } from './focus';
import { Event, Game } from './rules';
import { bumpMoves, exits, solve } from './solver';

export const HEARTS = 5;
export const HEARTS_FROM = 6;
/** seconds a tap of a thoughtless player takes: moves do not block taps, so this is a calm rhythm, not a fast one */
export const FAST = 1;
/** seconds a tap of a player who thinks takes; the pace countdowns are set for (curriculum.pressure.pace) */
export const THINK = 3;

export type Thoughtless = 'any' | 'free' | 'glance' | 'near';
export const THOUGHTLESS: readonly Thoughtless[] = ['any', 'free', 'glance', 'near'];
export type End = 'won' | 'timer' | 'bomb' | 'stuck' | 'hearts' | 'long';

/** the tapped piece already touched what blocks it, and nothing else happened */
export function deadTap(ev: readonly Event[]): boolean {
  return ev.length === 1 && ev[0].type === 'bump' && ev[0].steps === 0;
}

function ending(g: Game): End {
  if (g.status === 'won') return 'won';
  return g.culprit >= 0 && g.units[g.culprit].bomb ? 'bomb' : 'timer';
}

/** the countdown closest to going off, or -1 */
export function lowest(g: Game): number {
  let best = -1;
  g.units.forEach((u, i) => {
    if (u.timed && !u.gone && (best < 0 || u.seconds < g.units[best].seconds)) best = i;
  });
  return best;
}

/** a bump that costs no bomb anything */
export function harmless(g: Game, i: number): boolean {
  const r = g.reach(i);
  return !g.units[i].bomb && !(r.hit >= 0 && g.units[r.hit].bomb);
}

export function thoughtlessTap(g: Game, who: Thoughtless, rng: Rng): number {
  if (who === 'any') {
    const all: number[] = [];
    g.units.forEach((u, i) => {
      if (!u.gone && g.refusal(i) === null) all.push(i);
    });
    return all.length ? rng.pick(all) : -1;
  }
  const e = exits(g);
  // a tap in place that only lets a patrol step is the last thing anybody tries
  const pool = e.length ? e : stirring(g);
  if (!pool.length) return -1;
  if (e.length === 0 && who !== 'free') {
    const safe = pool.filter((i) => harmless(g, i));
    if (safe.length) return who === 'near' ? nearest(g, safe, rng) : rng.pick(safe);
  }
  return who === 'near' ? nearest(g, pool, rng) : rng.pick(pool);
}

/** bumps that change the piece or what it runs into; the wait for a patrol only when there is nothing else */
export function stirring(g: Game): number[] {
  const all = bumpMoves(g);
  const moves = all.filter((i) => {
    const r = g.reach(i);
    return r.steps > 0 || g.units[i].role === 'turner' || (r.hit >= 0 && g.units[r.hit].asleep);
  });
  return moves.length ? moves : all;
}

/** of `pool`, the piece nearest to the lowest countdown (any piece when no countdown is left) */
function nearest(g: Game, pool: number[], rng: Rng): number {
  const t = lowest(g);
  if (t < 0) return rng.pick(pool);
  const c = g.units[t];
  const far = (i: number): number => Math.abs(g.units[i].x + g.units[i].w / 2 - c.x - c.w / 2) + Math.abs(g.units[i].y + g.units[i].h / 2 - c.y - c.h / 2);
  let best = Infinity;
  for (const i of pool) best = Math.min(best, far(i));
  // now and then another one, as people do when the nearest has just led nowhere
  return rng.randf() < 0.2 ? rng.pick(pool) : rng.pick(pool.filter((i) => far(i) <= best + 1));
}

export function playThoughtless(start: Game, who: Thoughtless, rng: Rng, hearts: number, pace = FAST): End {
  const g = start.clone();
  let left = hearts > 0 ? hearts : Infinity;
  const limit = start.units.length * 4 + 40;
  for (let n = 0; n < limit; n++) {
    if (g.stuck()) return 'stuck';
    const i = thoughtlessTap(g, who, rng);
    if (i < 0) return 'stuck';
    const ev = g.tap(i);
    if (deadTap(ev) && --left <= 0) return 'hearts';
    if (g.status === 'play') g.elapse(pace);
    if (g.status !== 'play') return ending(g);
  }
  return 'long';
}

/** all orders of `a`, the given order first */
export function orders(a: number[]): number[][] {
  if (a.length < 2) return [a];
  const out: number[][] = [];
  a.forEach((x, k) => {
    for (const rest of orders([...a.slice(0, k), ...a.slice(k + 1)])) out.push([x, ...rest]);
  });
  return out;
}

export interface Plan {
  taps: number[];
  /** the countdowns in the order they are taken out */
  order: number[];
}

/**
 * A way to clear the level from here at `pace` seconds a tap: the countdowns one after the other in some order (lowest
 * first is tried first), then the rest with the solver. Null when none of the orders works; `cap` limits the search.
 */
export function planFrom(start: Game, pace = THINK, cap = 1200): Plan | null {
  const clocks: number[] = [];
  start.units.forEach((u, i) => {
    if (u.timed && !u.gone) clocks.push(i);
  });
  clocks.sort((a, b) => start.units[a].seconds - start.units[b].seconds);
  const opt = { cap, secPerTap: pace };
  const dead = new Set<string>();
  for (const order of orders(clocks)) {
    const g = start.clone();
    const taps: number[] = [];
    let ok = true;
    let key = '';
    for (const t of order) {
      key += `,${t}`;
      if (dead.has(key)) {
        ok = false;
        break;
      }
      if (g.units[t].gone) continue;
      if (!rescue(g, t, taps, opt)) {
        dead.add(key);
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    if (g.status === 'won') return { taps, order };
    const rest = solve(g, opt);
    if (rest.won) return { taps: taps.concat(rest.taps), order };
  }
  if (clocks.length) {
    // the solver alone: it takes what is free, the countdowns first
    const s = solve(start, opt);
    if (s.won) return { taps: s.taps, order: [] };
  }
  return null;
}

/** the player who plans; `slip`: this share of the taps goes to a random piece that moves instead */
export function playPlanner(start: Game, rng: Rng, slip: number, first: Plan | null, pace = THINK, cap = 600): End {
  const g = start.clone();
  let plan = first ? first.taps.slice() : null;
  const limit = start.units.length * 4 + 40;
  for (let n = 0; n < limit; n++) {
    if (g.stuck()) return 'stuck';
    let i = -1;
    if (slip > 0 && rng.randf() < slip) {
      const pool = exits(g).concat(bumpMoves(g));
      if (pool.length) i = rng.pick(pool);
      if (i >= 0 && !(plan && plan[0] === i)) plan = null;
      else if (plan) plan.shift();
    } else {
      if (!plan) plan = (planFrom(g, pace, cap) ?? planFrom(g, pace * 0.6, cap))?.taps.slice() ?? [];
      i = plan.shift() ?? -1;
      if (i < 0) {
        // no way seen any more: goes on with what looks best
        i = thoughtlessTap(g, 'near', rng);
        plan = null;
        if (i < 0) return 'stuck';
        // it stays hopeless: do not plan again and again
        g.tap(i);
        g.elapse(pace);
        if (g.status !== 'play') return ending(g);
        for (let k = 0; k < limit; k++) {
          if (g.stuck()) return 'stuck';
          const j = thoughtlessTap(g, 'near', rng);
          if (j < 0) return 'stuck';
          g.tap(j);
          g.elapse(pace);
          if (g.status !== 'play') return ending(g);
        }
        return 'long';
      }
    }
    g.tap(i);
    g.elapse(pace);
    if (g.status !== 'play') return ending(g);
  }
  return 'long';
}
