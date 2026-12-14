/**
 * Tap-Out solver (rules.ts): finds a way to clear a level without boosters.
 * Leaving the board never hurts, so every unit that can leave is tapped at once (timers first); a depth-first search
 * only chooses among the taps that move a unit without letting it out (bumps). Not finding a way within `cap` nodes
 * does not prove there is none; the level tools treat it as "not solvable".
 */
import { Game } from './rules';

export interface SolveOptions {
  /** search nodes before giving up */
  cap: number;
  /** seconds a tap takes for the reference player (timers): a quick player who knows the way */
  secPerTap: number;
}

export const SOLVE_DEFAULT: SolveOptions = { cap: 4000, secPerTap: 2 };

export interface Solution {
  won: boolean;
  taps: number[];
  /** taps of the solution that were bumps */
  bumps: number;
  nodes: number;
}

/** units that leave the board when tapped now */
export function exits(g: Game): number[] {
  const out: number[] = [];
  for (let i = 0; i < g.units.length; i++) if (g.canExit(i)) out.push(i);
  return out;
}

/**
 * Taps worth trying that do not let a unit out: a unit that moves at least one cell, a turner (it turns), a tap that runs
 * into a sleeper (wakes it), and, when patrols are on the board, one tap in place to let them step.
 */
export function bumpMoves(g: Game): number[] {
  const out: number[] = [];
  let wait = -1;
  const patrols = g.units.some((u) => !u.gone && u.role === 'patrol');
  for (let i = 0; i < g.units.length; i++) {
    if (g.refusal(i)) continue;
    const u = g.units[i];
    const r = g.reach(i);
    if (r.out) continue;
    const hit = r.hit >= 0 ? g.units[r.hit] : null;
    if (r.steps > 0 || u.role === 'turner' || hit?.asleep) out.push(i);
    else if (patrols && wait < 0 && u.role !== 'bomb' && hit?.role !== 'bomb') wait = i;
  }
  if (wait >= 0) out.push(wait);
  return out;
}

/** a state's identity for the search (time is left out) */
export function stateKey(g: Game): string {
  const parts: number[] = [];
  for (const u of g.units) parts.push(u.gone ? -1 : u.y * 64 + u.x, u.dir, u.asleep ? 1 : 0, u.bumps);
  for (const b of g.blocks) parts.push(b.gone ? 1 : 0);
  let h = 0;
  for (let c = 0; c < g.hazard.length; c++) if (g.hazard[c]) h = (h * 31 + c) | 0;
  parts.push(h);
  return parts.join(',');
}

/** tap every unit that can leave, timers first (fewest seconds), until none can; false if the level was lost */
export function takeExits(g: Game, path: number[], secPerTap: number): boolean {
  for (;;) {
    if (g.status !== 'play') return g.status === 'won';
    const e = exits(g);
    if (e.length === 0) return true;
    e.sort((a, b) => urgency(g, a) - urgency(g, b));
    g.tap(e[0]);
    path.push(e[0]);
    g.elapse(secPerTap);
  }
}

function urgency(g: Game, i: number): number {
  const u = g.units[i];
  return u.role === 'timer' ? u.seconds : 1e9 + i;
}

export function solve(start: Game, opt: SolveOptions = SOLVE_DEFAULT): Solution {
  const seen = new Set<string>();
  let nodes = 0;
  const go = (g: Game, path: number[]): number[] | null => {
    if (!takeExits(g, path, opt.secPerTap)) return null;
    if (g.status === 'won') return path;
    if (nodes >= opt.cap) return null;
    const key = stateKey(g);
    if (seen.has(key)) return null;
    seen.add(key);
    const tries: { i: number; g: Game; score: number }[] = [];
    for (const i of bumpMoves(g)) {
      const t = g.clone();
      t.tap(i);
      t.elapse(opt.secPerTap);
      if (t.status === 'lost') continue;
      const bombs = t.units.reduce((s, u) => s + (u.gone ? 0 : u.bumps), 0);
      tries.push({ i, g: t, score: (t.status === 'won' ? 1e6 : 0) + exits(t).length * 100 + bombs });
    }
    tries.sort((a, b) => b.score - a.score);
    for (const t of tries) {
      nodes++;
      const r = go(t.g, [...path, t.i]);
      if (r) return r;
      if (nodes >= opt.cap) return null;
    }
    return null;
  };
  const taps = go(start.clone(), []);
  if (!taps) return { won: false, taps: [], bumps: 0, nodes };
  // count the bumps by replaying
  const g = start.clone();
  let bumps = 0;
  for (const i of taps) {
    if (!g.canExit(i)) bumps++;
    g.tap(i);
    g.elapse(opt.secPerTap);
  }
  return { won: g.status === 'won', taps, bumps, nodes };
}
