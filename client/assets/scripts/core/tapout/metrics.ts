/**
 * Tap-Out difficulty (boards/tapout/README.md "Difficulty"): the order, the time and the bumps (owner 2026-12-14: "the
 * real difficulty is the countdowns and the bump counts; the layout itself adds little"). Measured from the reference
 * solution and from plays of a player who taps whatever can leave, then folded into a score and a grade 1–10.
 */
import { Rng } from '../rng/rng';
import { BoardLevel, Difficulty } from './board';
import { Game } from './rules';
import { nextTowards } from './focus';
import { bumpMoves, exits, solve, SOLVE_DEFAULT, SolveOptions } from './solver';

export interface MeasureOptions extends SolveOptions {
  /** plays for `trap` */
  runs: number;
  /** the casual player taps a piece that can leave this often when there is one */
  sense: number;
  /** while a countdown runs, the casual player aims at the one closest to going off this often (focus.ts) */
  aim: number;
  /** seconds the casual player takes per tap */
  casualSec: number;
}

/** the casual player: aims at the most urgent countdown 3 taps in 4, else taps something that can leave; 3 s a tap (the pace countdowns are set for) */
export const MEASURE_DEFAULT: MeasureOptions = { ...SOLVE_DEFAULT, runs: 24, sense: 1, aim: 0.75, casualSec: 3 };

/** score = the weighted sum below; grade g starts at GRADE_AT[g - 2] */
export const SCORE = { trap: 40, perBump: 1.5, perTimer: 4, perLink: 4, perSpare: -1, perTap: 0.05 };
export const GRADE_AT = [6, 12, 18, 24, 30, 37, 44, 52, 60];

export function score(d: Omit<Difficulty, 'grade' | 'score'>): number {
  const s = d.trap * SCORE.trap + d.bumps * SCORE.perBump + d.timers * SCORE.perTimer + d.links * SCORE.perLink + Math.min(10, d.spare) * SCORE.perSpare + d.taps * SCORE.perTap;
  return Math.round(Math.max(0, s) * 10) / 10;
}

export function grade(s: number): number {
  let g = 1;
  for (const t of GRADE_AT) if (s >= t) g++;
  return g;
}

type Layout = Pick<BoardLevel, 'level' | 'cols' | 'rows' | 'units' | 'obstacles' | 'overlays'>;

/** measures for a level and its reference solution; null difficulty when the solution does not win */
export function measure(b: Layout, solution: number[], opt: MeasureOptions = MEASURE_DEFAULT): { difficulty: Difficulty | null; solution: number[] } {
  const start = Game.from(b);
  const g = start.clone();
  let bumps = 0;
  const hits = b.units.map(() => 0);
  for (const i of solution) {
    if (!g.canExit(i)) bumps++;
    for (const ev of g.tap(i)) {
      if (ev.type !== 'bump') continue;
      hits[ev.unit]++;
      if (ev.hit >= 0) hits[ev.hit]++;
    }
    g.elapse(opt.secPerTap);
  }
  if (g.status !== 'won') return { difficulty: null, solution: [] };
  let spare = 0;
  start.units.forEach((u, i) => {
    if (u.bomb) spare += u.bumps - 1 - hits[i];
  });
  const base = {
    taps: solution.length,
    bumps,
    timers: start.units.filter((u) => u.timed).length,
    links: b.units.filter((u, i) => u.role === 'tied' || (u.role === 'sleeper' && (u.seconds !== undefined || u.bumps !== undefined)) || (start.units[i].timed && start.units[i].cage >= 0)).length,
    spare,
    trap: trap(start, solution.length, b.level, opt),
  };
  const s = score(base);
  return { difficulty: { grade: grade(s), score: s, ...base }, solution };
}

/**
 * A casual player's tap, or -1 when nothing can change: while a countdown runs, with probability `aim` the next tap that
 * frees the one closest to going off (focus.ts); else with probability `sense` a unit that can leave (a timer that can
 * leave first) or, when none can, a bump that moves something and keeps away from bombs; else any unit it may tap
 * except a bomb that would only bump (bombs are easy to see).
 */
export function casualTap(g: Game, rng: Rng, sense: number, aim = 0): number {
  if (aim > 0 && rng.randf() < aim) {
    let urgent = -1;
    g.units.forEach((u, i) => {
      if (u.timed && !u.gone && (urgent < 0 || u.seconds < g.units[urgent].seconds)) urgent = i;
    });
    if (urgent >= 0) {
      const t = nextTowards(g, urgent);
      if (t >= 0) return t;
    }
  }
  const e = exits(g);
  if (e.length > 0 && rng.randf() < sense) {
    const t = e.find((i) => g.units[i].timed);
    return t ?? rng.pick(e);
  }
  const moves = bumpMoves(g);
  if (e.length === 0 && moves.length === 0) return -1;
  // nothing can leave: a bump that moves something, kept away from bombs (their counters are easy to see)
  const safe = moves.filter((i) => {
    const r = g.reach(i);
    return !g.units[i].bomb && !(r.hit >= 0 && g.units[r.hit].bomb);
  });
  if (e.length === 0 && safe.length > 0 && rng.randf() < sense) return rng.pick(safe);
  const any: number[] = [];
  for (let i = 0; i < g.units.length; i++) if (!g.refusal(i) && !(g.units[i].bomb && !g.reach(i).out)) any.push(i);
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
      const pick = casualTap(g, rng, opt.sense, opt.aim);
      if (pick < 0) break;
      g.tap(pick);
      g.elapse(opt.casualSec);
    }
    if (g.status === 'lost') bad++;
    else if (g.status === 'play' && !solve(g, { cap: 300, secPerTap: opt.casualSec }).won) bad++;
  }
  return Math.round((bad / opt.runs) * 100) / 100;
}
