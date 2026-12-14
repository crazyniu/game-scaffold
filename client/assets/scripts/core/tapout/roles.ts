/**
 * Giving units their roles on a version-2 layout (boards/tapout/README.md "Placing roles"). Every role must matter:
 * a bomb someone can run into, a timer that cannot simply go first, a sleeper that a unit naturally runs into, a turner
 * that leaves the other way. Every choice is checked with the solver; the level stays solvable without boosters.
 */
import { Rng } from '../rng/rng';
import { BoardUnit } from './board';
import { Layout } from './layout';
import { quickOut } from './matters';
import { Game } from './rules';
import { casualTap } from './metrics';
import { solve, SOLVE_DEFAULT } from './solver';

export interface RolePlan {
  /** bombs: how many, bumps each (1–3) */
  bomb?: { count: number; bumps: number; soft?: boolean };
  /** timers: how many; seconds = taps until it can be out × pace + slack; it may leave no earlier than `from` of the level */
  timer?: { count: number; pace: number; slack: number; from: number };
  sleeper?: { count: number };
  turner?: { count: number };
}

const CAP = { cap: 3000, secPerTap: SOLVE_DEFAULT.secPerTap };

function shuffled<T>(rng: Rng, arr: T[]): T[] {
  const a = arr.slice();
  rng.shuffle(a);
  return a;
}

function clone(l: Layout): Layout {
  return { cols: l.cols, rows: l.rows, units: l.units.map((u) => ({ ...u })), obstacles: l.obstacles.map((o) => ({ ...o })), overlays: l.overlays.map((o) => ({ ...o })) };
}

/** small plain units outside cages */
export function candidates(l: Layout): number[] {
  const g = Game.from(l);
  const out: number[] = [];
  l.units.forEach((u, i) => {
    if (u.size === 'small' && u.role === 'plain' && g.units[i].cage < 0) out.push(i);
  });
  return out;
}

/** how often each unit is in a bump (moving or run into) over casual playthroughs */
export function exposure(l: Layout, runs: number, seed: number): number[] {
  const count = l.units.map(() => 0);
  const rng = new Rng(seed);
  const start = Game.from(l);
  for (let r = 0; r < runs; r++) {
    const g = start.clone();
    for (let t = 0; t < 400 && g.status === 'play'; t++) {
      const pick = casualTap(g, rng, 0.75);
      if (pick < 0) break;
      for (const ev of g.tap(pick)) {
        if (ev.type !== 'bump') continue;
        count[ev.unit]++;
        if (ev.hit >= 0) count[ev.hit]++;
      }
      if (g.stuck()) break;
    }
  }
  return count;
}

function solvable(l: Layout): number[] | null {
  const s = solve(Game.from(l), CAP);
  return s.won ? s.taps : null;
}

/** tap index (1-based) at which unit i is out when the solution is replayed, or -1 */
function outAt(l: Layout, taps: number[], i: number): number {
  const g = Game.from(l);
  for (let t = 0; t < taps.length; t++) {
    g.tap(taps[t]);
    g.elapse(CAP.secPerTap);
    if (g.units[i].gone) return t + 1;
  }
  return -1;
}

export function assignRoles(base: Layout, plan: RolePlan, seed: number): Layout {
  let l = clone(base);
  const rng = new Rng(seed * 2654435761);
  if (plan.turner) l = placeTurners(l, plan.turner.count, rng);
  if (plan.sleeper) l = placeSleepers(l, plan.sleeper.count, rng);
  if (plan.timer) l = placeTimers(l, plan.timer, rng);
  if (plan.bomb) l = placeBombs(l, plan.bomb, seed);
  return l;
}

function placeBombs(l: Layout, p: { count: number; bumps: number; soft?: boolean }, seed: number): Layout {
  const exp = exposure(l, 30, seed);
  const quick = quickOut(l);
  // a bomb that can leave with the first tap is no danger: it is simply tapped first
  let order = candidates(l)
    .filter((i) => exp[i] > 0 && !quick.has(i))
    .sort((a, b) => exp[b] - exp[a] || a - b);
  // a first bomb: one that does get bumped now and then, not the most exposed
  if (p.soft) order = order.slice(Math.floor(order.length / 2)).concat(order.slice(0, Math.floor(order.length / 2)));
  let placed = 0;
  for (const i of order) {
    if (placed >= p.count) break;
    const t = clone(l);
    t.units[i] = { ...t.units[i], role: 'bomb', bumps: p.bumps };
    if (!solvable(t)) continue;
    l = t;
    placed++;
  }
  if (placed < p.count) throw new Error(`bombs: placed ${placed} of ${p.count}`);
  return l;
}

function placeTimers(l: Layout, p: { count: number; pace: number; slack: number; from: number }, rng: Rng): Layout {
  const quick = quickOut(l);
  const pool = shuffled(rng, candidates(l).filter((i) => !quick.has(i))).slice(0, 40);
  const found: { i: number; at: number }[] = [];
  for (const i of pool) {
    const t = clone(l);
    t.units[i] = { ...t.units[i], role: 'timer', seconds: 99999 };
    const taps = solvable(t);
    if (!taps) continue;
    const at = outAt(t, taps, i);
    if (at < Math.max(3, taps.length * p.from)) continue;
    if (found.some((f) => Math.abs(f.at - at) < 4)) continue;
    found.push({ i, at });
  }
  found.sort((a, b) => a.at - b.at);
  if (found.length < p.count) throw new Error(`timers: found ${found.length} of ${p.count}`);
  for (const f of found.slice(0, p.count)) {
    const seconds = Math.ceil((f.at * p.pace + p.slack) / 5) * 5;
    const t = clone(l);
    t.units[f.i] = { ...t.units[f.i], role: 'timer', seconds };
    if (!solvable(t)) throw new Error(`timer on unit ${f.i} (${seconds} s) does not clear`);
    l = t;
  }
  return l;
}

/** units whose tap would stop against unit i (someone runs into it), not counting patrols and followers */
export function wakers(g: Game, i: number): number[] {
  const out: number[] = [];
  for (let j = 0; j < g.units.length; j++) if (j !== i && !g.refusal(j) && g.reach(j).hit === i) out.push(j);
  return out;
}

/** sleepers: someone runs straight into it, it stands in another unit's way, and the solution wakes it with a bump */
function placeSleepers(l: Layout, count: number, rng: Rng): Layout {
  let placed = 0;
  for (const i of shuffled(rng, candidates(l))) {
    if (placed >= count) break;
    const g = Game.from(l);
    if (wakers(g, i).length === 0) continue;
    if (!l.units.some((_, j) => j !== i && g.reach(j).hit === i)) continue;
    const t = clone(l);
    t.units[i] = { ...t.units[i], role: 'sleeper' };
    const taps = solvable(t);
    if (!taps || !wokenByBump(t, taps)) continue;
    l = t;
    placed++;
  }
  if (placed < count) throw new Error(`sleepers: placed ${placed} of ${count}`);
  return l;
}

/** replaying the solution, every sleeper is woken by a unit running into it, never by itself */
export function wokenByBump(l: Layout, taps: number[]): boolean {
  const g = Game.from(l);
  for (const t of taps) {
    for (const ev of g.tap(t)) if (ev.type === 'wake' && ev.auto) return false;
    g.elapse(CAP.secPerTap);
  }
  return g.status === 'won';
}

/** turners: the solution has it leave the other way */
function placeTurners(l: Layout, count: number, rng: Rng): Layout {
  let placed = 0;
  for (const i of shuffled(rng, candidates(l))) {
    if (placed >= count) break;
    const g = Game.from(l);
    const ahead = g.reach(i);
    const back = g.reach(i, (g.units[i].dir + 2) % 4);
    if (ahead.out || !back.out) continue;
    const t = clone(l);
    t.units[i] = { ...t.units[i], role: 'turner' };
    const taps = solvable(t);
    if (!taps || !leavesBackwards(t, taps, i)) continue;
    l = t;
    placed++;
  }
  if (placed < count) throw new Error(`turners: placed ${placed} of ${count}`);
  return l;
}

export function leavesBackwards(l: Layout, taps: number[], i: number): boolean {
  const g = Game.from(l);
  const d0 = g.units[i].dir;
  for (const t of taps) {
    const dir = g.units[i].dir;
    g.tap(t);
    if (g.units[i].gone) return dir !== d0;
    g.elapse(CAP.secPerTap);
  }
  return false;
}

export function roleCounts(units: BoardUnit[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const u of units) out[u.role] = (out[u.role] ?? 0) + 1;
  return out;
}
