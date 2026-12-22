// ./run.sh board-craft <levels> [--seconds N] [--check]: makes levels 1-100 from key moments (docs/02 6.0.1, boards/tapout/README.md
// "Levels 1-100"). <levels>: 17 or 11-30 or 14,24,34. --check only says which levels break the lines of their kind.
//
// Per level: what kind it is (curriculum.first100: teach, mild, easy, medium, hard), the pieces it shows, how many key
// moments it holds. Then layouts are tried, countdowns and bombs are put on from a reference play, and a candidate is
// kept only when its key moments are as many as planned, none of them is a guess, no thoughtless way of tapping gets
// through more often than the kind allows, and a player who slips now and then still wins. The player's win rates only
// check, they never aim: a candidate that fails is thrown away, not tuned.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { Rng } from '../../assets/scripts/core/rng/rng';
import { Mechanic, MECHANICS, present } from '../../assets/scripts/core/tapout/adders';
import { BoardLevel, FORMAT } from '../../assets/scripts/core/tapout/board';
import { checkLevel } from '../../assets/scripts/core/tapout/check';
import { pruneBlocks } from '../../assets/scripts/core/tapout/layout';
import { idle } from '../../assets/scripts/core/tapout/matters';
import { measure } from '../../assets/scripts/core/tapout/metrics';
import { Moment, moments } from '../../assets/scripts/core/tapout/moments';
import { End, HEARTS, HEARTS_FROM, Plan, planFrom, playPlanner, playThoughtless, THOUGHTLESS } from '../../assets/scripts/core/tapout/players';
import { design, DesignPlan } from '../../assets/scripts/core/tapout/roles';
import { Game } from '../../assets/scripts/core/tapout/rules';
import { C, copy, layOut, ORDER, ROOT } from './make';
import { write } from './write';

export type Kind = 'teach' | 'mild' | 'easy' | 'medium' | 'hard';

/** curriculum.first100.kinds[kind] */
interface Line {
  /** pieces on the board */
  units: [number, number];
  /** key moments */
  moments: [number, number];
  /** the best thoughtless way of tapping wins at most this share */
  thoughtless: number;
  /** a player who slips one tap in ten wins at least this share */
  slip: number;
  timers: [number, number];
  bombs: [number, number];
  /** of the countdowns, held by a sleeper or a cage when the level shows one */
  hold: [number, number];
  /** spare seconds a countdown gets, spare bumps a bomb gets */
  slack: number[];
  margin: [number, number];
  /** pieces besides countdowns and bombs */
  extra: [number, number];
}

interface First100 {
  hard: number[];
  kinds: Record<Kind, Line>;
  /** what single levels ask for differently */
  levels: Record<string, Partial<Line> & { want?: Mechanic[] }>;
}
const F = (C as unknown as { first100: First100 }).first100;

const args = process.argv.slice(2);
const list: number[] = [];
for (const part of (args[0] ?? '1-100').split(',')) {
  const [a, b] = part.split('-').map(Number);
  for (let n = a; n <= (b ?? a); n++) list.push(n);
}
const SECONDS = args.includes('--seconds') ? Number(args[args.indexOf('--seconds') + 1]) : 60;
const fileOf = (n: number): string => join(ROOT, 'levels', `level_${String(n).padStart(4, '0')}.json`);
const read = (n: number): BoardLevel => JSON.parse(readFileSync(fileOf(n), 'utf8')) as BoardLevel;

const introOf = (n: number): Mechanic | undefined => MECHANICS.find((m) => C.intro[m] === n && !(C.retired ?? {})[m]);

export function kindOf(n: number): Kind {
  if (n <= 9 || introOf(n)) return 'teach';
  if (F.hard.includes(n)) return 'hard';
  if (introOf(n - 1)) return 'mild';
  if (F.hard.includes(n - 1)) return 'easy';
  return 'medium';
}
const lineOf = (n: number): Line => ({ ...F.kinds[kindOf(n)], ...(F.levels[String(n)] ?? {}) });

interface Read {
  plan: Plan | null;
  thoughtless: number;
  best: string;
  slip: number;
  moments: Moment[];
}

function thoughtlessShare(g: Game, n: number, games: number, stopAt = 1): { share: number; who: string } {
  const hearts = n >= HEARTS_FROM ? HEARTS : 0;
  let share = 0;
  let who = '';
  for (const w of THOUGHTLESS) {
    let won = 0;
    for (let k = 0; k < games; k++) if (playThoughtless(g, w, new Rng(n * 1000 + k), hearts) === ('won' as End)) won++;
    if (won / games > share) {
      share = won / games;
      who = w;
    }
    if (share > stopAt) break;
  }
  return { share, who };
}

function slipShare(g: Game, n: number, plan: Plan, games: number): number {
  let won = 0;
  for (let k = 0; k < games; k++) if (playPlanner(g, new Rng(n * 1000 + k), 0.1, plan) === 'won') won++;
  return won / games;
}

function readLevel(n: number, b: BoardLevel): Read {
  const g = Game.from(b);
  const plan = planFrom(g);
  const t = thoughtlessShare(g, n, 100);
  return { plan, thoughtless: t.share, best: t.who, slip: plan ? slipShare(g, n, plan, 20) : 0, moments: plan ? moments(g, plan) : [] };
}

/** the lines of its kind that a level breaks */
function broken(n: number, r: Read): string[] {
  const L = lineOf(n);
  const out: string[] = [];
  if (!r.plan) return ['no way through at a thinking pace'];
  if (r.thoughtless > L.thoughtless) out.push(`won without thinking ${Math.round(r.thoughtless * 100)}% (${r.best})`);
  if (r.slip < L.slip) out.push(`a slip costs the level: ${Math.round(r.slip * 100)}% win`);
  const real = r.moments.filter((m) => m.seen).length;
  const guess = r.moments.length - real;
  if (real < L.moments[0]) out.push(`${real} key moments, wants ${L.moments[0]}`);
  if (real > L.moments[1]) out.push(`${real} key moments, at most ${L.moments[1]}`);
  if (guess > 0) out.push(`${guess} guess${guess > 1 ? 'es' : ''}`);
  return out;
}

const say = (ms: Moment[]): string => ms.map((m) => `${m.kind}${m.seen ? '' : '?'}@${m.at}`).join(' ') || '-';

/** which pieces the level shows besides countdowns and bombs: the new one; else those not seen for longest, a few at random */
function wanted(n: number, seen: Map<Mechanic, number>, L: Line, rng: Rng): Set<Mechanic> {
  const own = F.levels[String(n)]?.want;
  if (own) return new Set(own);
  const out = new Set<Mechanic>();
  const fresh = introOf(n);
  if (fresh) out.add(fresh);
  if (C.intro.timer <= n && L.timers[1] > 0) out.add('timer');
  if (C.intro.bomb <= n && L.bombs[1] > 0) out.add('bomb');
  const learned = MECHANICS.filter((m) => m !== 'timer' && m !== 'bomb' && !(C.retired ?? {})[m] && C.intro[m] < n);
  const count = rng.rangeI(L.extra[0], L.extra[1]);
  const last = (m: Mechanic): number => seen.get(m) ?? C.intro[m];
  const order = learned.map((m) => ({ m, w: last(m) + rng.randf() * 6 })).sort((a, b) => a.w - b.w);
  for (const { m } of order.slice(0, count)) out.add(m);
  return out;
}

function designOf(n: number, L: Line, want: Set<Mechanic>, rng: Rng): DesignPlan {
  const timers = want.has('timer') ? rng.rangeI(L.timers[0], L.timers[1]) : 0;
  const hold = { rope: 0, sleeper: 0, cage: 0 };
  const holders = (['sleeper', 'cage'] as const).filter((m) => want.has(m) && C.intro[m] < n);
  const nHold = holders.length ? Math.min(timers, rng.rangeI(L.hold[0], L.hold[1])) : 0;
  for (let k = 0; k < nHold; k++) hold[rng.pick(holders)]++;
  const bombs = want.has('bomb') ? rng.rangeI(L.bombs[0], L.bombs[1]) : 0;
  const sleepBombs = want.has('sleeper') && C.intro.sleeper < n && bombs > 1 && rng.randf() < 0.4 ? 1 : 0;
  return {
    timers,
    hold,
    ropes: 0,
    sleepBombs,
    bombs: bombs - sleepBombs,
    sleepers: want.has('sleeper') && hold.sleeper === 0 && sleepBombs === 0 ? 1 : 0,
    turners: want.has('turner') ? 1 : 0,
    pace: C.pressure.pace,
    slack: rng.pick(L.slack),
    margin: rng.rangeI(L.margin[0], L.margin[1]),
    minDig: kindOf(n) === 'teach' || kindOf(n) === 'mild' ? 3 : 4,
    rescueShare: C.pressure.rescueShare,
    cageDurability: C.cageDurability,
  };
}

interface Found {
  level: BoardLevel;
  read: Read;
}

/** other work on the machine goes first: waits while its load is above LOAD_MAX (0 = never) */
function calm(): void {
  const max = Number(process.env.LOAD_MAX ?? 0);
  while (max > 0 && loadavg()[0] > max) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5000);
}

function craft(n: number, used: Set<number>, seen: Map<Mechanic, number>): { found: Found | null; why: Map<string, number>; tries: number } {
  const L = lineOf(n);
  const why = new Map<string, number>();
  const no = (s: string): void => {
    why.set(s, (why.get(s) ?? 0) + 1);
  };
  const until = Date.now() + SECONDS * 1000;
  const wantRng = new Rng(n * 7717 + 100);
  const want = wanted(n, seen, L, wantRng);
  const hard = kindOf(n) === 'hard';
  let tries = 0;
  for (let t = 0; Date.now() < until; t++) {
    const rng = new Rng(n * 100003 + t * 31 + 7);
    const source = ORDER[(n * 131 + t * 17) % ORDER.length];
    if (used.has(source)) continue;
    const units = rng.rangeI(L.units[0], L.units[1]);
    const how = rng.pick(['', 'x', 'y', 'xy']);
    const noBump = n < C.bumpLesson;
    let plan = designOf(n, L, want, rng);
    const laid = layOut({ source, how, units, want, easy: noBump, hard, tries: [6, 0] }, rng, () => plan);
    if (typeof laid === 'string') {
      no(`layout: ${laid.replace(/source \d+: /, '').replace(/~\d+/, '')}`);
      continue;
    }
    // one layout, several ways to put countdowns and bombs on it
    for (let d = 0; d < 8 && Date.now() < until; d++) {
      tries++;
      if (d > 0) plan = { ...designOf(n, L, want, rng), hold: plan.hold, timers: plan.timers, sleepers: plan.sleepers };
      const base = copy(laid.layout);
      const made = design(base, plan, n * 977 + t * 41 + d);
      if (typeof made === 'string') {
        no(`design: ${made.replace(/\d+/g, '#')}`);
        if (/turners|sleepers/.test(made)) break;
        continue;
      }
      const l = made.layout;
      const g0 = Game.from(l);
      const quick = thoughtlessShare(g0, n, 16, L.thoughtless + 0.15);
      if (quick.share > L.thoughtless + 0.1) {
        no(`won without thinking (${quick.who})`);
        continue;
      }
      const m = measure({ level: n, ...l }, made.solution);
      if (!m.difficulty) {
        no('the reference play does not win');
        continue;
      }
      // ducks nobody ever runs into go
      const lazy = new Set(idle(l, m.solution).map((s) => /^block (\d+) never/.exec(s)).filter((x) => x !== null).map((x) => Number((x as RegExpExecArray)[1])));
      if (lazy.size) {
        l.obstacles = l.obstacles.filter((_, k) => !lazy.has(k));
        pruneBlocks(l);
      }
      const again = lazy.size ? measure({ level: n, ...l }, m.solution) : m;
      if (!again.difficulty) {
        no('the reference play needs an idle duck');
        continue;
      }
      const has = MECHANICS.filter((k) => present(l)[k] > 0);
      if (Array.from(want).some((k) => !has.includes(k))) {
        no('lost a piece it should show');
        continue;
      }
      if (n === C.bumpLesson && (again.difficulty.bumps < 1 || again.difficulty.bumps > 3)) {
        no('bump lesson: 1-3 bumps');
        continue;
      }
      const g = Game.from(l);
      const p = planFrom(g);
      if (!p) {
        no('no way through at a thinking pace');
        continue;
      }
      const slipQuick = slipShare(g, n, p, 8);
      if (slipQuick < L.slip - 0.15) {
        no('a slip costs the level');
        continue;
      }
      const level: BoardLevel = {
        format: FORMAT,
        level: n,
        cols: l.cols,
        rows: l.rows,
        tier: C.hard.includes(n) ? 'hard' : 'normal',
        ...(introOf(n) ? { teaches: introOf(n) } : n === C.bumpLesson ? { teaches: 'bump' } : {}),
        has,
        difficulty: again.difficulty,
        solution: again.solution,
        source: { set: 'littlejoy-board/1', level: source, ...(how ? { flip: how } : {}), cut: laid.win },
        units: l.units,
        obstacles: l.obstacles,
        overlays: l.overlays,
      };
      const bad = checkLevel(level, n);
      if (bad.length) {
        no(`check: ${bad[0].replace(/\d+/g, '#')}`);
        continue;
      }
      const r = readLevel(n, level);
      const lines = broken(n, r);
      if (lines.length) {
        no(lines.map((x) => x.replace(/\d+%?/g, '#')).join(' + '));
        if (process.env.VERBOSE) console.log(`  ${n} t${t} d${d}: ${lines.join('; ')} [${say(r.moments)}]`);
        continue;
      }
      return { found: { level, read: r }, why, tries };
    }
  }
  return { found: null, why, tries };
}

const line = (n: number, b: BoardLevel, r: Read): string =>
  `${String(n).padStart(3)} ${kindOf(n).padEnd(6)} ${String(b.units.length).padStart(2)} pieces, ${String(r.plan?.taps.length ?? 0).padStart(2)} taps, thoughtless ${Math.round(r.thoughtless * 100)}%, slip ${Math.round(r.slip * 100)}%, moments ${say(r.moments)}`;

if (args.includes('--check')) {
  let bad = 0;
  for (const n of list) {
    const b = read(n);
    const r = readLevel(n, b);
    const lines = broken(n, r);
    if (lines.length) bad++;
    console.log(`${lines.length ? '✗' : '✓'} ${line(n, b, r)}${lines.length ? `  <- ${lines.join('; ')}` : ''}`);
  }
  console.log(`${list.length - bad} of ${list.length} levels keep the lines of their kind`);
} else {
  const used = new Set<number>();
  const seen = new Map<Mechanic, number>();
  const load = (): void => {
    used.clear();
    for (let n = 1; n <= 200; n++) if (existsSync(fileOf(n)) && !list.includes(n)) used.add(read(n).source?.level ?? 0);
  };
  load();
  for (const n of list) {
    calm();
    seen.clear();
    for (let k = 1; k < n; k++) if (existsSync(fileOf(k))) for (const m of read(k).has ?? []) seen.set(m as Mechanic, k);
    const t0 = Date.now();
    const { found, why, tries } = craft(n, used, seen);
    const secs = Math.round((Date.now() - t0) / 1000);
    if (!found) {
      const top = Array.from(why).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${v}x ${k}`).join(' | ');
      console.log(`✗ ${n} ${kindOf(n)}: nothing in ${tries} designs, ${secs} s: ${top}`);
      continue;
    }
    writeFileSync(fileOf(n), write(found.level));
    used.add(found.level.source?.level ?? 0);
    console.log(`✓ ${line(n, found.level, found.read)}, has ${(found.level.has ?? []).join(',')}, ${tries} designs, ${secs} s`);
  }
}
