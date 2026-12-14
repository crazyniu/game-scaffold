/**
 * Tap-Out difficulty (boards/tapout/README.md "Difficulty"): measured from the reference solution and from casual
 * playthroughs, then folded into a score and a grade 1–10 written into every level file.
 */
import { Rng } from '../rng/rng';
import { BoardLevel, Difficulty } from './board';
import { Game } from './rules';
import { bumpMoves, exits, solve, SOLVE_DEFAULT, SolveOptions } from './solver';

export interface MeasureOptions extends SolveOptions {
  /** casual playthroughs for `trap` */
  runs: number;
  /** a casual player taps a piece that can leave this often when there is one */
  sense: number;
  /** seconds a casual player takes per tap */
  casualSec: number;
}

export const MEASURE_DEFAULT: MeasureOptions = { ...SOLVE_DEFAULT, runs: 24, sense: 0.75, casualSec: 3.5 };

/** score = the weighted sum below; grade g starts at GRADE_AT[g - 2] (README "Difficulty": the source set spans grades 5–10, cut-down layouts 1–5) */
export const SCORE = { perRound: 1, perBump: 3, perTap: 0.05, trap: 40, choice: 6 };
export const GRADE_AT = [10, 20, 35, 50, 70, 90, 115, 145, 180];

export function score(d: Omit<Difficulty, 'grade' | 'score'>): number {
  const s = d.depth * SCORE.perRound + d.bumps * SCORE.perBump + d.taps * SCORE.perTap + d.trap * SCORE.trap + SCORE.choice / Math.max(1, d.choice);
  return Math.round(s * 10) / 10;
}

export function grade(s: number): number {
  let g = 1;
  for (const t of GRADE_AT) if (s >= t) g++;
  return g;
}

type Layout = Pick<BoardLevel, 'level' | 'cols' | 'rows' | 'units' | 'obstacles' | 'overlays'>;

/** solution, depth and choice from replaying the solution; trap from casual playthroughs */
export function measure(b: Layout, opt: MeasureOptions = MEASURE_DEFAULT): { difficulty: Difficulty | null; solution: number[] } {
  const start = Game.from(b);
  const sol = solve(start, opt);
  if (!sol.won) return { difficulty: null, solution: [] };
  const g = start.clone();
  let choices = 0;
  for (const i of sol.taps) {
    choices += exits(g).length;
    g.tap(i);
    g.elapse(opt.secPerTap);
  }
  const base = {
    taps: sol.taps.length,
    bumps: sol.bumps,
    depth: depth(start, opt),
    choice: Math.round((choices / sol.taps.length) * 10) / 10,
    trap: trap(start, sol.taps.length, b.level, opt),
  };
  const s = score(base);
  return { difficulty: { grade: grade(s), score: s, ...base }, solution: sol.taps };
}

/** peel rounds: every round all pieces that can leave leave; when none can, the solver's next bump is played */
export function depth(start: Game, opt: SolveOptions): number {
  const g = start.clone();
  let rounds = 0;
  while (g.status === 'play' && rounds < 500) {
    rounds++;
    const e = exits(g);
    if (e.length > 0) {
      for (const i of e) if (g.canExit(i)) g.tap(i);
      continue;
    }
    const next = solve(g, opt).taps[0];
    if (next === undefined) break;
    g.tap(next);
  }
  return rounds;
}

/**
 * A casual player's tap, or -1 when nothing can change: with probability `sense` a unit that can leave (a timer that can
 * leave first), else any unit it may tap except a bomb that would only bump (bombs are easy to see).
 */
export function casualTap(g: Game, rng: Rng, sense: number): number {
  const e = exits(g);
  if (e.length > 0 && rng.randf() < sense) {
    const t = e.find((i) => g.units[i].role === 'timer');
    return t ?? rng.pick(e);
  }
  if (e.length === 0 && bumpMoves(g).length === 0) return -1;
  const any: number[] = [];
  for (let i = 0; i < g.units.length; i++) if (!g.refusal(i) && !(g.units[i].role === 'bomb' && !g.reach(i).out)) any.push(i);
  if (any.length === 0) return e.length > 0 ? rng.pick(e) : -1;
  return rng.pick(any);
}

/**
 * Share of casual playthroughs that lose or lock themselves. The casual player taps a piece that can leave (with
 * probability `sense`) or any piece it can tap; a run that cannot finish is checked with the solver.
 */
export function trap(start: Game, solTaps: number, seed: number, opt: MeasureOptions): number {
  const rng = new Rng(seed * 7919 + 17);
  let bad = 0;
  for (let run = 0; run < opt.runs; run++) {
    const g = start.clone();
    const limit = solTaps * 3 + 20;
    while (g.status === 'play' && g.taps < limit) {
      const pick = casualTap(g, rng, opt.sense);
      if (pick < 0) break;
      g.tap(pick);
      g.elapse(opt.casualSec);
    }
    if (g.status === 'lost') bad++;
    else if (g.status === 'play' && !solve(g, { cap: 300, secPerTap: opt.casualSec }).won) bad++;
  }
  return Math.round((bad / opt.runs) * 100) / 100;
}
