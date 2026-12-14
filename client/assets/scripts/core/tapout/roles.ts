/**
 * Giving units their roles on a version-2 layout (boards/tapout/README.md "Making levels", step 4). Every role must
 * matter: a sleeper that a unit naturally runs into, a turner that leaves the other way; countdowns and bombs deep
 * inside, set from the reference play (`design`).
 */
import { Rng } from '../rng/rng';
import { BoardUnit } from './board';
import { Layout } from './layout';
import { focusSolve, goneDigging, rescue } from './focus';
import { aimedTaps, onRim } from './matters';
import { Game } from './rules';
import { solve, SOLVE_DEFAULT } from './solver';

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

function solvable(l: Layout): number[] | null {
  const s = solve(Game.from(l), CAP);
  return s.won ? s.taps : null;
}

/** units whose tap would stop against unit i (someone runs into it), not counting patrols and followers */
export function wakers(g: Game, i: number): number[] {
  const out: number[] = [];
  for (let j = 0; j < g.units.length; j++) if (j !== i && !g.refusal(j) && g.reach(j).hit === i) out.push(j);
  return out;
}

/** on the rim of the herd: sleepers stay off it (owner 2026-12-14: obstacles and small pieces inside) */
const rimmed = (l: Layout, i: number): boolean => onRim(l, l.units[i].x, l.units[i].y, l.units[i].w, l.units[i].h);

/** sleepers: someone runs straight into it, it stands in another unit's way, and the solution wakes it with a bump */
function placeSleepers(l: Layout, count: number, rng: Rng): Layout {
  let placed = 0;
  for (const i of shuffled(rng, candidates(l))) {
    if (placed >= count) break;
    if (rimmed(l, i)) continue;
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

// ---------------------------------------------------------------------------------------------------------------------
// Version 2 design (owner 2026-12-14): the difficulty is the order, the time and the bumps. Countdowns sit inside and
// are often held (tied to another unit, asleep, caged); bombs sit on units that must bump in the reference play and get
// only the bumps it needs plus a margin; sleepers can carry a bomb (waking costs one). The reference play rescues the
// countdowns one by one (focus.ts); seconds and bumps are set from it, so it always wins.

export interface DesignPlan {
  /** countdowns */
  timers: number;
  /** of them, held by: a rope to another unit, sleep, a cage (each needs its mechanic on the level) */
  hold: { rope: number; sleeper: number; cage: number };
  /** plain ropes: a unit tied to another (no countdown) */
  ropes: number;
  /** sleepers carrying a bomb (not a countdown) */
  sleepBombs: number;
  /** bombs on units that bump in the reference play */
  bombs: number;
  /** plain sleepers and turners */
  sleepers: number;
  turners: number;
  /** countdown seconds = tap at which it is out in the reference play × pace + slack, rounded up to 5 */
  pace: number;
  slack: number;
  /** bumps of a bomb = bumps it makes and takes in the reference play + margin (1: not one spare bump) */
  margin: number;
  /** a countdown's rescue from the start takes at most this share of the units' count in taps (else it is only a
   * timer for the whole level, not a "this one first") */
  rescueShare: number;
  /** a countdown or bomb needs at least this many aimed taps to get out, or a bump (matters.ts aimedTaps), and sits off
   * the rim of the herd (matters.ts onRim) */
  minDig: number;
  /** cage: outs before it opens */
  cageDurability: number[];
}

export interface Designed {
  layout: Layout;
  solution: number[];
}

const FAR = 4;

/** units far enough from every unit in `picked` */
function apart(l: Layout, i: number, picked: number[]): boolean {
  const u = l.units[i];
  return picked.every((j) => Math.abs(l.units[j].x - u.x) + Math.abs(l.units[j].y - u.y) >= FAR);
}

export function design(base: Layout, plan: DesignPlan, seed: number): Designed | string {
  const rng = new Rng(seed * 2654435761);
  let l = clone(base);
  try {
    if (plan.turners) l = placeTurners(l, plan.turners, rng);
    if (plan.sleepers) l = placeSleepers(l, plan.sleepers, rng);
  } catch (e) {
    return (e as Error).message;
  }
  const deep = (t: Layout, i: number): boolean => aimedTaps(t, i) >= plan.minDig && !onRim(t, t.units[i].x, t.units[i].y, t.units[i].w, t.units[i].h);
  const most = Math.ceil(l.units.length * plan.rescueShare);
  const rescueTaps = (t: Layout, i: number): number => {
    const path: number[] = [];
    return rescue(Game.from(t), i, path, CAP) ? path.length : 1e9;
  };
  let why = 'no countdown spot';
  for (let attempt = 0; attempt < 6; attempt++) {
    const t = clone(l);
    const g0 = Game.from(t);
    const pool = shuffled(rng, candidates(t)).filter((i) => deep(t, i));
    const used: number[] = [];
    const take = (ok: (i: number) => boolean): number => {
      const i = pool.find((k) => !used.includes(k) && apart(t, k, used) && ok(k));
      if (i === undefined) return -1;
      used.push(i);
      return i;
    };
    const runsInto = (i: number): boolean => wakers(g0, i).length > 0;
    // countdowns and what holds them
    const timers: number[] = [];
    const holds = ([] as string[]).concat(Array(plan.hold.rope).fill('rope'), Array(plan.hold.sleeper).fill('sleeper'), Array(plan.hold.cage).fill('cage'));
    let failed = '';
    for (let k = 0; k < plan.timers && !failed; k++) {
      const hold = holds[k] ?? '';
      const i = take((c) => (hold !== 'sleeper' || runsInto(c)) && rescueTaps(t, c) <= most);
      if (i < 0) {
        failed = `countdown ${k + 1}: no deep spot`;
        break;
      }
      timers.push(i);
      const u = t.units[i];
      if (hold === 'sleeper') t.units[i] = { ...u, role: 'sleeper', seconds: 99999 };
      else if (hold === 'rope') {
        const anchor = ropeAnchor(t, i, used, rng);
        if (anchor < 0) {
          failed = 'no unit to hold a rope';
          break;
        }
        t.units[i] = { ...u, role: 'tied', rope: anchor, seconds: 99999 };
      } else {
        t.units[i] = { ...u, role: 'timer', seconds: 99999 };
        if (hold === 'cage') t.overlays.push({ type: 'cage', x: u.x, y: u.y, w: u.w, h: u.h, durability: rng.rangeI(plan.cageDurability[0], plan.cageDurability[1]) });
      }
    }
    if (failed) {
      why = failed;
      continue;
    }
    // sleeping bombs (bumps set after the reference play)
    const sleepB: number[] = [];
    for (let k = 0; k < plan.sleepBombs; k++) {
      const i = take(runsInto);
      if (i < 0) break;
      sleepB.push(i);
      t.units[i] = { ...t.units[i], role: 'sleeper', bumps: 5 };
    }
    if (sleepB.length < plan.sleepBombs) {
      why = 'no spot for a sleeping bomb';
      continue;
    }
    // plain ropes
    for (let k = 0; k < plan.ropes && !failed; k++) {
      const i = take(() => true);
      const anchor = i < 0 ? -1 : ropeAnchor(t, i, used, rng);
      if (anchor < 0) failed = 'no spot for a rope';
      else t.units[i] = { ...t.units[i], role: 'tied', rope: anchor };
    }
    if (failed) {
      why = failed;
      continue;
    }
    // the reference play: countdowns rescued one by one, the shortest rescue first
    const start = Game.from(t);
    const alone = timers.map((i) => {
      const g = start.clone();
      const path: number[] = [];
      return rescue(g, i, path, CAP) ? path.length : 1e9;
    });
    if (alone.some((x) => x >= 1e9)) {
      why = 'a countdown cannot be rescued';
      continue;
    }
    if (alone.some((x) => x > most)) {
      why = 'a countdown takes more than its share of the level to rescue';
      continue;
    }
    const order = timers.slice().sort((a, b) => alone[timers.indexOf(a)] - alone[timers.indexOf(b)]);
    const taps = focusSolve(start, order, CAP);
    if (!taps) {
      why = 'no reference play';
      continue;
    }
    // what the reference play does: when each unit is out, how often each bumps and is run into
    const g = Game.from(t);
    const out = t.units.map(() => -1);
    const made = t.units.map(() => 0);
    const hits = t.units.map(() => 0);
    // units that left by following another out (only plain units do: one with a bomb would stay)
    const chained = new Set<number>();
    let autoWake = false;
    taps.forEach((tap, n) => {
      for (const ev of g.tap(tap).concat(g.elapse(CAP.secPerTap))) {
        if (ev.type === 'exit' && ev.chain) chained.add(ev.unit);
        if (ev.type === 'bump') {
          made[ev.unit]++;
          hits[ev.unit]++;
          if (ev.hit >= 0) hits[ev.hit]++;
        }
        if (ev.type === 'wake' && ev.auto) autoWake = true;
      }
      g.units.forEach((u, i) => {
        if (u.gone && out[i] < 0) out[i] = n + 1;
      });
    });
    if (g.status !== 'won' || autoWake) {
      why = autoWake ? 'a sleeper wakes by itself' : 'reference play does not win';
      continue;
    }
    // seconds: tight, and never two the same
    const secs: number[] = [];
    for (const i of order) {
      let s = Math.ceil((out[i] * plan.pace + plan.slack) / 5) * 5;
      while (secs.includes(s)) s += 5;
      secs.push(s);
      t.units[i] = { ...t.units[i], seconds: s };
    }
    // sleeping bombs: the bump that wakes it and every other one it takes, plus the margin
    let bad = '';
    for (const i of sleepB) {
      const b = hits[i] + plan.margin;
      if (b > 5) bad = 'a sleeping bomb would need more than 5 bumps';
      t.units[i] = { ...t.units[i], bumps: Math.min(5, b) };
    }
    if (bad) {
      why = bad;
      continue;
    }
    // bombs on units that must bump in the reference play, those on the way to a countdown first
    const lastRescue = Math.max(...order.map((i) => out[i]));
    const bumpers = candidates(t)
      .filter((i) => made[i] > 0 && !used.includes(i) && !chained.has(i) && hits[i] + plan.margin <= 5 && deep(l, i))
      .sort((a, b) => Number(out[b] <= lastRescue) - Number(out[a] <= lastRescue) || hits[b] - hits[a] || a - b);
    const bombs: number[] = [];
    for (const i of bumpers) {
      if (bombs.length >= plan.bombs) break;
      if (!apart(t, i, bombs)) continue;
      bombs.push(i);
      t.units[i] = { ...t.units[i], role: 'bomb', bumps: hits[i] + plan.margin };
    }
    if (bombs.length < plan.bombs) {
      why = `bombs: ${bombs.length} of ${plan.bombs} units bump in the reference play`;
      continue;
    }
    // the reference play still wins with the real seconds and bumps
    const check = Game.from(t);
    let end = '';
    for (const tap of taps) {
      for (const ev of check.tap(tap).concat(check.elapse(CAP.secPerTap))) if (ev.type === 'boom' || ev.type === 'timeout') end = `${ev.type} of unit ${ev.unit}`;
    }
    if (check.status !== 'won') {
      why = `reference play loses with the real seconds and bumps (${end || check.status})`;
      continue;
    }
    return { layout: t, solution: taps };
  }
  return why;
}

/** a unit to hold the rope of unit i: not free at once, not i's neighbour, not a piece of another role; near (3–7 cells:
 * a rope across the board is hard to read), else the nearest one further off */
function ropeAnchor(l: Layout, i: number, used: number[], rng: Rng): number {
  const g = Game.from(l);
  const u = l.units[i];
  // not one that goes anyway while i is dug out: that rope would do nothing (owner 2026-12-14)
  const dug = goneDigging(g, i, CAP);
  if (!dug) return -1;
  const far = (j: number): number => Math.abs(l.units[j].x - u.x) + Math.abs(l.units[j].y - u.y);
  const pool = shuffled(rng, candidates(l)).filter((j) => j !== i && !used.includes(j) && !g.canExit(j) && !dug.has(j) && far(j) >= 3);
  const near = pool.filter((j) => far(j) <= 7);
  if (near.length) return near[0];
  pool.sort((a, b) => far(a) - far(b));
  return pool.length ? pool[0] : -1;
}
