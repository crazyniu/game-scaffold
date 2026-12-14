/**
 * Focused play (boards/tapout/README.md "Making levels"): what a player does who knows which unit must get out first
 * (a countdown): free whatever stands first in its way, then whatever stands in that one's way, and so on; push forward
 * with a bump when nothing in front can leave; wake a sleeper by running into it; free the unit holding a rope; any out
 * for a cage. The reference solution of a level is: rescue the countdowns one after the other, then clear the rest
 * with the solver. Countdown seconds and bomb bumps are set from that reference play (roles.ts `design`).
 */
import { laneCells } from './layout';
import { Game } from './rules';
import { exits, solve, SolveOptions } from './solver';

/** the next tap that brings unit `target` closer to getting out, or -1 when this simple plan has none */
export function nextTowards(g: Game, target: number): number {
  return step(g, target, new Set<string>());
}

function lead(g: Game, j: number): number {
  const u = g.units[j];
  return u.role === 'follower' && u.train >= 0 ? g.trains[u.train][0] : j;
}

/** a unit that can leave now and is none of `not` (outs open cages) */
function anyOut(g: Game, not: Set<number>): number {
  const e = exits(g).filter((i) => !not.has(i));
  return e.length ? e[0] : -1;
}

function step(g: Game, j0: number, seen: Set<string>): number {
  const j = lead(g, j0);
  const u = g.units[j];
  if (u.gone || seen.has(`u${j}`)) return -1;
  seen.add(`u${j}`);
  const why = g.refusal(j);
  if (why === 'tied') return step(g, u.rope, seen);
  if (why === 'caged') {
    const mates = new Set<number>();
    g.units.forEach((v, k) => {
      if (v.cage === u.cage) mates.add(k);
    });
    return anyOut(g, mates);
  }
  if (why === 'asleep') return wake(g, j, seen);
  if (why) return -1;
  const r = g.reach(j);
  if (r.out) return j;
  if (r.hit >= 0) {
    const t = step(g, r.hit, seen);
    if (t >= 0) return t;
    // the one in front can't be freed now: push forward, or nudge the one in front
    if (r.steps > 0) return j;
    const h = lead(g, r.hit);
    if (!g.refusal(h) && g.reach(h).steps > 0) return h;
    return -1;
  }
  if (r.block >= 0) {
    const t = clearLine(g, r.block, seen);
    if (t >= 0) return t;
    return r.steps > 0 ? j : -1;
  }
  // mud or a cage cell in front
  const front = frontCell(g, j, r.steps);
  if (front >= 0 && g.hazard[front]) {
    for (let k = 0; k < g.units.length; k++) {
      const c = g.units[k];
      if (c.gone || c.role !== 'clearer') continue;
      if (!laneCells(g, { x: c.x, y: c.y, w: c.w, h: c.h, facing: (['up', 'right', 'down', 'left'] as const)[c.dir] }).includes(front)) continue;
      const t = step(g, k, seen);
      if (t >= 0) return t;
    }
    return r.steps > 0 ? j : -1;
  }
  if (front >= 0 && g.cageAt[front]) return anyOut(g, new Set());
  return r.steps > 0 ? j : -1;
}

/** a duck leaves once its line is free: free the first thing in its line */
function clearLine(g: Game, k: number, seen: Set<string>): number {
  if (seen.has(`b${k}`)) return -1;
  seen.add(`b${k}`);
  const b = g.blocks[k];
  const dx = b.dir === 1 ? 1 : b.dir === 3 ? -1 : 0;
  const dy = b.dir === 2 ? 1 : b.dir === 0 ? -1 : 0;
  for (let x = b.x + dx, y = b.y + dy; x >= 0 && y >= 0 && x < g.cols && y < g.rows; x += dx, y += dy) {
    const c = y * g.cols + x;
    const v = g.grid[c];
    if (v > 0) return step(g, v - 1, seen);
    if (v < 0) return clearLine(g, -v - 1, seen);
    if (g.hazard[c] || g.cageAt[c]) return -1;
  }
  return anyOut(g, new Set());
}

/** somebody has to run into sleeper j: the nearest unit whose straight run ends at it, or what stands in that one's way */
function wake(g: Game, j: number, seen: Set<string>): number {
  let best = -1;
  let bestSteps = 1e9;
  const facing = ['up', 'right', 'down', 'left'] as const;
  const mine = new Set(g.cellsOf(g.units[j]));
  for (let k = 0; k < g.units.length; k++) {
    const v = g.units[k];
    if (v.gone || k === j || g.refusal(k)) continue;
    const r = g.reach(k);
    if (r.hit === j && r.steps < bestSteps) {
      best = k;
      bestSteps = r.steps;
    }
  }
  if (best >= 0) return best;
  // nobody runs into it yet: clear the way of a unit whose lane passes it
  for (let k = 0; k < g.units.length; k++) {
    const v = g.units[k];
    if (v.gone || k === j || g.refusal(k)) continue;
    if (!laneCells(g, { x: v.x, y: v.y, w: v.w, h: v.h, facing: facing[v.dir] }).some((c) => mine.has(c))) continue;
    const r = g.reach(k);
    if (r.hit >= 0 && r.hit !== j) {
      const t = step(g, r.hit, seen);
      if (t >= 0) return t;
    }
  }
  return -1;
}

function frontCell(g: Game, j: number, steps: number): number {
  const u = g.units[j];
  const d = u.dir;
  const x = d === 1 ? u.x + u.w + steps : d === 3 ? u.x - 1 - steps : u.x;
  const y = d === 2 ? u.y + u.h + steps : d === 0 ? u.y - 1 - steps : u.y;
  if (x < 0 || y < 0 || x >= g.cols || y >= g.rows) return -1;
  return y * g.cols + x;
}

/**
 * Play the focused plan for `target` on g (changed in place) and append the taps to `path`. When the plan has no next
 * tap, one step of the solver's own solution is played instead. False if the target is not out within `limit` taps or
 * the level is lost.
 */
export function rescue(g: Game, target: number, path: number[], opt: SolveOptions, limit = 200): boolean {
  for (let n = 0; n < limit && g.status === 'play'; n++) {
    if (g.units[target].gone) return true;
    let t = nextTowards(g, target);
    if (t < 0) {
      const s = solve(g, { cap: 1500, secPerTap: opt.secPerTap });
      if (!s.won || s.taps.length === 0) return false;
      t = s.taps[0];
    }
    const before = g.taps;
    g.tap(t);
    if (g.taps === before) return false;
    g.elapse(opt.secPerTap);
    path.push(t);
  }
  return g.units[target].gone && g.status !== 'lost';
}

/**
 * The units that go while unit i is dug out by the focused play with its rope cut and every countdown and bomb switched
 * off. A rope held by one of them does nothing: the player takes the holder out on the way anyway, and by the time the
 * tied unit could leave there is no rope left (owner 2026-12-14: "the rope seems to do nothing"). Null when i cannot be
 * dug out that way.
 */
export function goneDigging(start: Game, i: number, opt: SolveOptions): Set<number> | null {
  const g = start.clone();
  for (const u of g.units) {
    u.timed = false;
    u.bomb = false;
  }
  g.units[i].rope = -1;
  if (!rescue(g, i, [], opt)) return null;
  const out = new Set<number>();
  g.units.forEach((u, k) => {
    if (u.gone && k !== i) out.add(k);
  });
  return out;
}

/** the reference play: rescue `targets` in order, then the solver clears the rest; null if any part fails */
export function focusSolve(start: Game, targets: number[], opt: SolveOptions): number[] | null {
  const g = start.clone();
  const path: number[] = [];
  for (const t of targets) if (!rescue(g, t, path, opt)) return null;
  if (g.status === 'won') return path;
  const rest = solve(g, opt);
  if (!rest.won) return null;
  return path.concat(rest.taps);
}
