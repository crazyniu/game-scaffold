// ./run.sh board-steps [from] [to] [--dir <levels folder>] [--json] [--ways N] [--check]: the key steps of a level (core/tapout/steps.ts, docs/02 6.0.2) on the
// planned way and on other good ways, and which kinds of piece cause none.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Rng } from '../../assets/scripts/core/rng/rng';
import { BoardLevel } from '../../assets/scripts/core/tapout/board';
import { otherWay } from '../../assets/scripts/core/tapout/moments';
import { Plan, planFrom } from '../../assets/scripts/core/tapout/players';
import { Game } from '../../assets/scripts/core/tapout/rules';
import { Mechanic, MECHANICS } from '../../assets/scripts/core/tapout/adders';
import { CAUSES, Cause, counts, keySteps, KeyStep, strip } from '../../assets/scripts/core/tapout/steps';
import { C } from './make';

export interface StepsRead {
  /** key steps per way, the planned one first */
  ways: KeyStep[][];
  count: number;
  /** kinds on the board that cause no key step on any way */
  idle: Cause[];
  guesses: number;
}

/** a piece that causes no key step on these ways is looked at on as many more before it is called useless */
export function stepsOf(g: Game, n: number, plan: Plan | null, ways = 4): StepsRead {
  const other = (k: number): KeyStep[][] => {
    const w = otherWay(g, new Rng(n * 100 + k));
    return w ? [keySteps(g, w)] : [];
  };
  const met = plan ? [keySteps(g, plan)] : [];
  for (let k = 1; plan && k < ways; k++) met.push(...other(k));
  const sizes = met.map((m) => m.filter(counts).length).sort((a, b) => a - b);
  const on = CAUSES.filter((k) => strip(g, k));
  const does = new Set(met.flat().filter(counts).flatMap((s) => s.by));
  for (let k = ways; plan && k < 2 * ways && on.some((c) => !does.has(c)); k++) for (const s of other(k).flat().filter(counts)) for (const c of s.by) does.add(c);
  return { ways: met, count: sizes.length ? sizes[Math.floor((sizes.length - 1) / 2)] : 0, idle: on.filter((k) => !does.has(k)), guesses: met.flat().filter((s) => !s.seen).length };
}

/** the piece a level shows first; the level after it still teaches it */
const NAMES: Partial<Record<Mechanic, Cause>> = { duck: 'block', timer: 'timer', bomb: 'bomb', patrol: 'patrol', sleeper: 'sleeper', mud: 'mud', turner: 'turner', train: 'train', cage: 'cage' };
export const introOf = (n: number): Mechanic | undefined => MECHANICS.find((m) => C.intro[m] === n && !(C.retired ?? {})[m]);
export const lessonOf = (n: number): Cause | undefined => NAMES[introOf(n) ?? introOf(n - 1) ?? 'large'];

/** key steps a level has, by its number (curriculum.keySteps, ~/.claude/rules/levels.md section 2) */
export function band(n: number): [number, number] {
  const K = C.keySteps;
  if (C.hard.includes(n)) return K.hard;
  if (lessonOf(n) || n <= K.easyTo) return K.easy;
  return K.medium;
}

export interface Fault {
  what: string;
  weight: number;
}

/** what is wrong with a level: nothing else gets it changed. `was`: key steps it had, so that a medium level may stay as easy as it was */
export function faults(n: number, r: StepsRead, was = Infinity): Fault[] {
  const out: Fault[] = [];
  const [lo, hi] = band(n);
  if (!r.ways.length) out.push({ what: 'no way through', weight: 99 });
  if (r.guesses) out.push({ what: `${r.guesses} guesses`, weight: 3 });
  const lesson = lessonOf(n);
  for (const k of r.idle) out.push({ what: `the ${k} causes no key step`, weight: k === lesson ? 4 : 2 });
  if (r.count < (C.hard.includes(n) ? lo : Math.min(lo, was))) out.push({ what: `${r.count} key steps, wants ${lo}`, weight: 2 * (lo - r.count) });
  if (r.count > hi + (was > hi && was < Infinity ? was - hi : 0)) out.push({ what: `${r.count} key steps, at most ${hi}`, weight: r.count - hi });
  return out;
}

export const tell = (s: KeyStep): string => `${s.kind}@${s.at}${s.seen ? '' : '?'}:${s.harm}+${s.delay}/${s.ahead}[${s.by.join(' ')}]`;

if (require.main === module) {
  const args = process.argv.slice(2);
  const flag = (n: string, d: string): string => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
  const nums = args.filter((a, i) => /^\d+$/.test(a) && !String(args[i - 1] ?? '').startsWith('--')).map(Number);
  const DIR = flag('--dir', join(__dirname, '../../../boards/tapout/levels'));
  let wrong = 0;
  for (let n = nums[0] ?? 1; n <= (nums[1] ?? nums[0] ?? 100); n++) {
    const t0 = Date.now();
    if (!existsSync(join(DIR, `level_${String(n).padStart(4, '0')}.json`))) continue;
    const b = JSON.parse(readFileSync(join(DIR, `level_${String(n).padStart(4, '0')}.json`), 'utf8')) as BoardLevel;
    const g = Game.from(b);
    const r = stepsOf(g, n, planFrom(g) ?? { taps: b.solution, order: [] }, Number(flag('--ways', '4')));
    const bad = n > C.keySteps.from ? faults(n, r).map((f) => f.what) : [];
    if (bad.length) wrong++;
    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    if (args.includes('--json')) console.log(JSON.stringify({ n, tier: b.tier, ...r, secs }));
    else console.log(`${bad.length ? '✗' : '✓'} ${String(n).padStart(3)} ${b.tier} ${r.count} key steps (${r.ways.map((w) => w.filter(counts).length).join(',')}), idle ${r.idle.join(',') || '-'}, guesses ${r.guesses}, ${secs} s${bad.length ? `  <- ${bad.join('; ')}` : ''}\n${r.ways.map((w) => `      ${w.map(tell).join('  ')}`).join('\n')}`);
  }
  if (args.includes('--check')) {
    console.log(`${wrong} levels with a fault`);
    if (wrong) process.exitCode = 1;
  }
}
