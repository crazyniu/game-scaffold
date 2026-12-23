// What a wrong step does later: the measure of every made shelf level (boards/shelf/README.md; owner 2026-12-23). The same file is used by every
// game on this board: change it here and copy it.
import { Rng } from '../../assets/scripts/core/rng/rng';
import { copyLevel } from '../../assets/scripts/core/shelf/level';
import type { ShelfLevel, ShelfRules } from '../../assets/scripts/core/shelf/types';
import { Board, isLocked, isStep, type Lock, slips, type Step } from './moments';

export type Tier = 'teach' | 'easy' | 'mild' | 'medium' | 'upper' | 'hard' | 'super';
export interface Got {
  /** The key steps on the way that looks best: "<kind> at <finished bowls>: <places needed after the right choice> > <after the tempting one,
   * lost = none is enough>, shows after <steps>, seen <steps> ahead" */
  steps: string[];
  /** places in the level with a key step, on that way and other good ones, then on as many ways through the mirrored level */
  ways: number[];
  /** per obstacle: key steps it causes on each of these ways */
  locks?: Partial<Record<Lock, number[]>>;
  /** lessons: games won in percent by a player who slips once in ten choices */
  slips?: number;
  /** checksum of the deal it was measured on */
  sum?: string;
}

/** Places with a key step, by tier (owner 2026-12-23: a lesson or easy level none or one, medium two or three, hard four or five) */
export const STEPS: Record<Tier, [number, number]> = { teach: [0, 1], easy: [0, 1], mild: [2, 3], medium: [2, 3], upper: [2, 4], hard: [4, 5], super: [4, 6] };
/** Good ways walked through a level, and as many through its mirror */
const WAYS = 12;
/** So many of them may hold a guess; the two that look best may not */
const GUESSED = 2;
/** An obstacle causes a key step on at least so many of them; the lesson that brings it in is easy and needs fewer */
export const felt = (tier: Tier): number => (tier === 'teach' ? 4 : 8);
/** A lesson is won this often by a player who slips once in ten choices */
export const FORGIVES = 90;

/** Choices this few orders apart are one spot to think about, not two */
export const SPOT = 2;
export function spots(done: readonly number[]): number {
  let n = 0;
  let from = -Infinity;
  for (const d of done) if (d - from >= SPOT) (n++, (from = d));
  return n;
}
/** Key steps of a level: the middle of all ways */
export const middle = (ways: readonly number[]): number => {
  const w = ways.slice().sort((a, b) => a - b);
  return Math.round((w[w.length / 2 - 1] + w[w.length / 2]) / 2);
};
export const stepsOf = (g: Got): number => middle(g.ways);
/**
 * What a wrong step does later, on the way that looks best and on other good ones (~/.claude/rules/levels.md §2-3, boards/shelf/README.md "Key steps"): how many places
 * with a key step, whether every obstacle causes one, no guess anywhere. The mirrored level is walked as well: it is the same problem, but where
 * two choices look alike another one is taken, and a base comes back mirrored. v = how far from the tier, 0 = inside
 */
export function judge(tier: Tier, lv: ShelfLevel, rules: ShelfRules, budget = 60000, most = Infinity): { got: Got; v: number; why: string[]; route: number[]; steps: Step[] } {
  const b = new Board(lv, rules);
  const other = new Board(copyLevel(lv, { source: lv.id, flipX: true, flipY: false, set: lv.set, shift: 0 }, lv.id), rules);
  const why: string[] = [];
  let v = 0;
  const bad = (n: number, what: string): void => {
    v += n;
    why.push(what);
  };
  const ways: { list: Step[]; route: number[]; won: boolean }[] = [];
  let guessed = 0;
  for (let n = 0; n < 2 * WAYS && v + Math.max(0, guessed - GUESSED) * 0.3 <= most; n++) {
    const w = (n < WAYS ? b : other).steps(n % WAYS ? new Rng(n * 65537 + 9) : undefined, budget);
    ways.push(w);
    if (!w.won) bad(1, `way ${n + 1} not settled`);
    if (!w.list.some((d) => d.guess)) continue;
    guessed++;
    if (n % WAYS === 0) bad(1, 'a guess on the way that looks best');
  }
  if (guessed > GUESSED) bad((guessed - GUESSED) * 0.3, `a guess on ${guessed} of ${2 * WAYS} ways`);
  const count = ways.map((w) => spots(w.list.filter(isStep).map((d) => d.done)));
  const got: Got = { steps: ways[0].list.filter(isStep).map((d) => tell(d, rules.tray - 1)), ways: count };
  if (v > most) return { got, v, why, route: ways[0].route, steps: ways[0].list };
  const [lo, hi] = STEPS[tier];
  const n = middle(count);
  if (n < lo) bad((lo - n) * 0.5, `${n} key steps, ${tier} has ${lo}-${hi}`);
  if (n > hi) bad((n - hi) * 0.5, `${n} key steps, ${tier} has ${lo}-${hi}`);
  // nobody gets through a harder level without having to think
  const least = count.slice().sort((x, y) => x - y)[Math.floor(WAYS / 4)];
  if (least < lo / 2) bad(lo / 2 - least, `only ${least} on some ways`);
  for (const what of b.locks) {
    const on = ways.map((w) => w.list.filter((d) => isLocked(d, what)).length);
    (got.locks ??= {})[what] = on;
    const times = on.filter(Boolean).length;
    if (times >= felt(tier)) continue;
    const near = Math.max(0, ...ways.flatMap((w) => w.list.map((d) => d.ignored[what] ?? 0)));
    bad(times ? (0.6 * (felt(tier) - times)) / felt(tier) : 0.9 - near * 0.3, `${what} causes ${times ? `a key step on ${times} ways only` : 'no key step'}`);
  }
  if (tier === 'teach') {
    got.slips = slips(b);
    if (got.slips < FORGIVES) bad((FORGIVES - got.slips) / 20, `a slipping player wins ${got.slips}%`);
  }
  return { got, v, why, route: ways[0].route, steps: ways[0].list };
}
const tell = (d: Step, cap: number): string => `${d.kind} at ${d.done}: ${d.best} > ${d.worst > cap ? 'lost' : d.worst}, shows after ${d.delay}, seen ${d.ahead} ahead`;

/** A measured level in a line */
export const show = (g: Got): string => `${stepsOf(g)} key steps (${g.ways.join('')}) ${Object.entries(g.locks ?? {}).map(([k, x]) => `${k} ${x.join('')} `).join('')}| ${g.steps.join('; ')}`;
