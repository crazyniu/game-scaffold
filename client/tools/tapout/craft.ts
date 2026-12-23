// ./run.sh board-craft <levels> [--seconds N] [--check | --obstacles]: makes levels 1-100 from key moments (docs/02 6.0.1, boards/tapout/README.md
// "Levels 1-100"). <levels>: 17 or 11-30 or 14,24,34. --check only says which levels have a fault and why (curriculum
// first100.stay); a level without one is left as it is. --obstacles keeps the level and only gives obstacles that ask nothing of the
// player another place or count (mend.ts).
//
// Per level: what kind it is (first100.ts: teach, normal, hard, late), the pieces it shows, how many key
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
import { Layout, pruneBlocks } from '../../assets/scripts/core/tapout/layout';
import { idle } from '../../assets/scripts/core/tapout/matters';
import { measure } from '../../assets/scripts/core/tapout/metrics';
import { fewestMoments, losingOpenings, Moment, moments } from '../../assets/scripts/core/tapout/moments';
import { End, HEARTS, HEARTS_FROM, Plan, planFrom, playPlanner, playThoughtless, THOUGHTLESS } from '../../assets/scripts/core/tapout/players';
import { candidates, design, DesignPlan } from '../../assets/scripts/core/tapout/roles';
import { Game } from '../../assets/scripts/core/tapout/rules';
import { F, introOf, kindOf, Line, lineOf, stayOf } from './first100';
import { C, copy, layOut, ORDER, ROOT } from './make';
import { look, mend, openings, silent } from './mend';
import { TwinKind } from './twin';
import { BACK, deepIn, lures, trace } from './parts';
import { write } from './write';

const args = process.argv.slice(2);
const list: number[] = [];
for (const part of (args[0] ?? '1-100').split(',')) {
  const [a, b] = part.split('-').map(Number);
  for (let n = a; n <= (b ?? a); n++) list.push(n);
}
const SECONDS = args.includes('--seconds') ? Number(args[args.indexOf('--seconds') + 1]) : 60;
const fileOf = (n: number): string => join(ROOT, 'levels', `level_${String(n).padStart(4, '0')}.json`);
const read = (n: number): BoardLevel => JSON.parse(readFileSync(fileOf(n), 'utf8')) as BoardLevel;

interface Read {
  plan: Plan | null;
  thoughtless: number;
  best: string;
  slip: number;
  moments: Moment[];
  open: { exits: number; bumps: number; of: number };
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

/** `sure`: losses proved by the long search, for a level that exists */
function readLevel(n: number, b: BoardLevel, sure = false): Read {
  const g = Game.from(b);
  const plan = planFrom(g) ?? (sure ? { taps: b.solution, order: [] } : null);
  const t = thoughtlessShare(g, n, 100);
  return { plan, thoughtless: t.share, best: t.who, slip: plan ? slipShare(g, n, plan, 20) : 0, moments: plan ? moments(g, plan, sure) : [], open: losingOpenings(g, sure) };
}

/** what is wrong with a level that exists: only this gets it replaced (owner 2026-12-23: 「难度不要乱改」) */
function faults(n: number, b: BoardLevel, r: Read): string[] {
  const S = stayOf(n);
  const out: string[] = [];
  if (b.copyOf) out.push(`a copy of ${b.copyOf.level}`);
  if (r.thoughtless > S.thoughtless) out.push(`${kindOf(n)}, but won without thinking ${Math.round(r.thoughtless * 100)}% (${r.best})`);
  if (r.slip < S.slip) out.push(`${kindOf(n)}, but a slip costs it: ${Math.round(r.slip * 100)}% win`);
  if (r.open.exits) out.push(`${r.open.exits} pieces that lose when they leave first`);
  if (r.open.bumps > S.openings) out.push(`${r.open.bumps} first bumps that lose`);
  const guess = r.moments.filter((m) => !m.seen).length;
  if (guess) out.push(`${guess} guess${guess > 1 ? 'es' : ''}`);
  return out;
}

/** the lines of its kind that a new level breaks */
function broken(n: number, r: Read): string[] {
  const L = lineOf(n);
  const out: string[] = [];
  if (!r.plan) return ['no way through at a thinking pace'];
  if (r.thoughtless > L.thoughtless) out.push(`won without thinking ${Math.round(r.thoughtless * 100)}% (${r.best})`);
  if (r.slip < L.slip) out.push(`a slip costs the level: ${Math.round(r.slip * 100)}% win`);
  const real = r.moments.filter((m) => m.seen).length;
  const guess = r.moments.length - real;
  const choices = r.moments.filter((m) => m.seen && m.kind !== 'sweep').length;
  if (choices < L.choices) out.push(`${choices} choices among them, wants ${L.choices}`);
  if (r.open.exits) out.push(`${r.open.exits} pieces that lose when they leave first`);
  if (r.open.bumps > L.openings) out.push(`${r.open.bumps} first bumps that lose`);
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
    minDig: kindOf(n) === 'teach' ? 3 : 4,
    rescueShare: C.pressure.rescueShare,
    cageDurability: C.cageDurability,
  };
}

interface Found {
  level: BoardLevel;
  read: Read;
}

/** what this process itself adds to the one-minute load average */
let own = 0;
let asked = Date.now();
function share(running: boolean): number {
  const keep = Math.exp(-(Date.now() - asked) / 60000);
  asked = Date.now();
  own = running ? 1 - (1 - own) * keep : own * keep;
  return own;
}

/** other work on the machine goes first: waits while the load without this process is LOAD_MAX or more (0 = never) */
function calm(): void {
  const max = Number(process.env.LOAD_MAX ?? 0);
  let mine = share(true);
  while (max > 0 && loadavg()[0] - mine >= max) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5000);
    mine = share(false);
  }
}

/** milliseconds this process has worked: a search stops after its share of these, however long it was held up */
const worked = (): number => process.cpuUsage().user / 1000;

/** a layout with its countdowns and bombs, and how far it is from the lines of its kind (0 = on them) */
interface State {
  l: Layout;
  plan: Plan;
  off: number;
  why: string;
}

/** how far a candidate is from its lines: key moments first (they decide), then what thoughtless and slipping players make of it */
function weigh(n: number, l: Layout, L: Line, bar: number, games = 24, slips = 10): State | null {
  const g = Game.from(l);
  const plan = planFrom(g);
  if (!plan) return null;
  const ms = moments(g, plan);
  const real = ms.filter((m) => m.seen).length;
  const choices = ms.filter((m) => m.seen && m.kind !== 'sweep').length;
  const miss = Math.max(0, L.moments[0] - real);
  const few = Math.max(0, L.choices - choices);
  const over = Math.max(0, real - L.moments[1]);
  const guess = ms.length - real;
  const bombs = l.units.filter((u) => u.bumps !== undefined).length;
  const clocks = l.units.filter((u) => u.seconds !== undefined).length;
  const lack = Math.max(0, L.bombs[0] - bombs) + Math.max(0, L.timers[0] - clocks);
  let off = 3 * Math.max(miss, few) + 3 * over + 3 * guess + lack;
  const why = [lack ? 'too few bombs or countdowns' : '', miss || few ? 'too few key moments' : '', over ? 'too many key moments' : '', guess ? 'guesses' : ''].filter(Boolean);
  // cheapest question first; a candidate that is already farther off than the one it would replace is not asked on
  if (off > bar) return { l, plan, off, why: why.join(' + ') };
  const tl = Math.max(0, thoughtlessShare(g, n, games).share - L.thoughtless);
  if (tl) why.push('won without thinking');
  off += 6 * tl;
  if (off > bar) return { l, plan, off, why: why.join(' + ') };
  const open = losingOpenings(g);
  const lose = Math.max(0, open.exits) + Math.max(0, open.bumps - L.openings);
  if (lose) why.push('an opening that loses');
  off += lose;
  if (off > bar) return { l, plan, off, why: why.join(' + ') };
  const sl = Math.max(0, L.slip - slipShare(g, n, plan, slips));
  if (sl) why.push('a slip costs the level');
  off += 6 * sl;
  return { l, plan, off, why: why.join(' + ') };
}

/** bumps in the reference play */
function bumpsIn(s: State): number {
  const g = Game.from(s.l);
  let n = 0;
  for (const t of s.plan.taps) {
    if (!g.canExit(t)) n++;
    g.tap(t);
    g.elapse(C.pressure.pace);
  }
  return n;
}

/** one small change: whose bumps count, which piece has a clock, how long, or a plain piece that faces the other way */
function change(s: State, L: Line, dig: number, rng: Rng): Layout | null {
  const l = copy(s.l);
  const { hits, out, chained } = trace(l, s.plan.taps);
  const clocks = l.units.map((u, i) => (u.seconds !== undefined ? i : -1)).filter((i) => i >= 0);
  const bombs = l.units.map((u, i) => (u.role === 'bomb' ? i : -1)).filter((i) => i >= 0);
  const marked = clocks.concat(bombs);
  const apart = (i: number, from: number[]): boolean => from.every((j) => Math.abs(l.units[i].x - l.units[j].x) + Math.abs(l.units[i].y - l.units[j].y) >= 3);
  const free = (from: number[]): number[] => candidates(l).filter((i) => !from.includes(i) && !chained.has(i) && apart(i, from) && deepIn(l, i, dig));
  const secs = (i: number): number => {
    let v = Math.ceil((out[i] * C.pressure.pace + rng.pick(L.slack)) / 5) * 5;
    while (l.units.some((u, j) => j !== i && u.seconds === v)) v += 5;
    return v;
  };
  const ways: string[] = [];
  if (L.bombs[1] > 0) {
    if (bombs.length < L.bombs[1]) ways.push('bomb', 'bomb', 'bomb');
    if (bombs.length) ways.push('move bomb', 'move bomb', 'spare');
    if (bombs.length > L.bombs[0]) ways.push('no bomb');
  }
  if (L.timers[1] > 0) {
    if (clocks.length < L.timers[1]) ways.push('clock', 'clock');
    if (clocks.length) ways.push('seconds', 'seconds', 'move clock');
    if (clocks.length > L.timers[0]) ways.push('no clock');
  }
  if (L.moments[1] > 0) ways.push('turn', 'turn', 'turn');
  if (!ways.length) return null;
  const way = rng.pick(ways);
  if (way === 'turn') {
    const pool = candidates(l).filter((i) => BACK[l.units[i].facing]);
    if (!pool.length) return null;
    const i = rng.pick(pool);
    l.units[i] = { ...l.units[i], facing: BACK[l.units[i].facing] as (typeof l.units)[number]['facing'] };
    return l;
  }
  const plain = (i: number): void => {
    const { bumps: _b, seconds: _s, ...u } = l.units[i];
    void _b;
    void _s;
    l.units[i] = { ...u, role: u.role === 'sleeper' ? 'sleeper' : 'plain' };
  };
  if (way === 'no bomb') plain(rng.pick(bombs));
  if (way === 'no clock') plain(rng.pick(clocks));
  if (way === 'spare') {
    const i = rng.pick(bombs);
    l.units[i].bumps = Math.max(1, Math.min(5, hits[i] + rng.rangeI(L.margin[0], L.margin[1])));
  }
  if (way === 'bomb' || way === 'move bomb') {
    if (way === 'move bomb') plain(rng.pick(bombs));
    const pool = free(marked).filter((i) => hits[i] > 0 && hits[i] + L.margin[0] <= 5);
    if (!pool.length) return null;
    const lure = lures(l, s.plan.taps).filter((i) => pool.includes(i));
    const i = rng.pick(lure.length && rng.randf() < 0.8 ? lure : pool);
    l.units[i] = { ...l.units[i], role: 'bomb', bumps: Math.min(5, hits[i] + rng.rangeI(L.margin[0], L.margin[1])) };
  }
  if (way === 'seconds') {
    const i = rng.pick(clocks);
    l.units[i].seconds = secs(i);
  }
  if (way === 'clock' || way === 'move clock') {
    if (way === 'move clock') {
      const held = clocks.filter((i) => l.units[i].role === 'timer' && !l.overlays.some((o) => o.type === 'cage' && l.units[i].x >= o.x && l.units[i].y >= o.y && l.units[i].x < o.x + o.w && l.units[i].y < o.y + o.h));
      if (!held.length) return null;
      plain(rng.pick(held));
    }
    const most = Math.ceil(l.units.length * C.pressure.rescueShare);
    const pool = free(marked).filter((i) => out[i] > 0 && out[i] <= most * 2);
    if (!pool.length) return null;
    const i = rng.pick(pool);
    l.units[i] = { ...l.units[i], role: 'timer', seconds: 1 };
    l.units[i].seconds = secs(i);
  }
  return l;
}

/** changes tried on one layout, and how many in a row may fail to bring it nearer: more on one that is nearly there */
const STEPS = 240;
const PATIENCE = 18;
const PATIENCE_NEAR = 70;
const NEAR = 4;
/** times the level as it is gets repaired, each time with other small changes, before a new board is tried */
const MENDS = 8;

function craft(n: number, used: Set<number>, seen: Map<Mechanic, number>): { found: Found | null; why: Map<string, number>; tries: number; mended: boolean } {
  const L = lineOf(n);
  const why = new Map<string, number>();
  const no = (s: string): void => {
    why.set(s, (why.get(s) ?? 0) + 1);
  };
  const until = worked() + SECONDS * 1000;
  const hard = kindOf(n) === 'hard';
  const dig = kindOf(n) === 'teach' ? 3 : 4;
  let tries = 0;
  // the level as it is comes first: most faults go away with a few small changes, and the board stays the one it was
  const before = existsSync(fileOf(n)) ? read(n) : null;
  const own = before && !before.copyOf && before.source ? MENDS : 0;
  for (let t = 0; worked() < until; t++) {
    calm();
    const rng = new Rng(n * 100003 + t * 31 + 7);
    let want = wanted(n, seen, L, new Rng(n * 7717 + 100 + t));
    let from: { source: number; how: string; win: number[] };
    let s: State | null = null;
    if (before?.source && t < own) {
      want = new Set((before.has ?? []) as Mechanic[]);
      from = { source: before.source.level, how: before.source.flip ?? '', win: before.source.cut ?? [] };
      const { cols, rows, units, obstacles, overlays } = before;
      s = weigh(n, copy({ cols, rows, units, obstacles, overlays }), L, Infinity);
      if (!s) {
        t = own - 1;
        continue;
      }
    } else {
      const source = ORDER[(n * 131 + t * 17) % ORDER.length];
      if (used.has(source)) continue;
      const units = rng.rangeI(L.units[0], L.units[1]);
      const how = rng.pick(['', 'x', 'y', 'xy']);
      const noBump = n < C.bumpLesson;
      const plan0 = designOf(n, L, want, rng);
      const laid = layOut({ source, how, units, want, easy: noBump, hard, tries: [6, 0] }, rng, () => plan0);
      if (typeof laid === 'string') {
        no(`layout: ${laid.replace(/source \d+: /, '').replace(/~\d+/, '')}`);
        continue;
      }
      from = { source, how, win: laid.win };
      for (let d = 0; d < 4 && !s; d++) {
        const made = design(copy(laid.layout), { ...plan0, bombs: 0 }, n * 977 + t * 41 + d);
        if (typeof made === 'string') no(`design: ${made.replace(/\d+/g, '#')}`);
        else s = weigh(n, made.layout, L, Infinity);
      }
      if (!s) continue;
      // a choice of whom to bump needs bumps: a layout that clears nearly without any holds none
      if (bumpsIn(s) < Math.max(L.choices, L.moments[0] - 1)) {
        no('layout: clears almost without a bump');
        continue;
      }
      // bombs and countdowns only take ways away: a layout with several first taps that already lose hardly gets rid of them
      const first = losingOpenings(Game.from(s.l));
      if (first.exits > 1 || first.bumps > L.openings + 1) {
        no('layout: first taps already lose');
        continue;
      }
    }
    for (let step = 0, idleSteps = 0; s.off > 0 && step < STEPS && idleSteps < (s.off <= NEAR ? PATIENCE_NEAR : PATIENCE) && worked() < until; step++) {
      const l = change(s, L, dig, rng);
      idleSteps++;
      if (!l) continue;
      tries++;
      const next: State | null = weigh(n, l, L, s.off);
      if (!next || next.off > s.off) continue;
      if (next.off < s.off) idleSteps = 0;
      s = next;
      // on its lines at a first look: once more with as many games as the last word takes, and on from there
      if (s.off === 0) s = weigh(n, s.l, L, Infinity, 100, 20) ?? s;
    }
    if (process.env.VERBOSE) console.log(`  ${n} t${t} off ${s.off.toFixed(1)} bumps ${bumpsIn(s)} ${s.why}`);
    if (s.off > 0) {
      no(s.why);
      continue;
    }
    const done = finish(n, s, want, from);
    if (typeof done === 'string') {
      no(done);
      if (process.env.VERBOSE) console.log(`    ${done}`);
      continue;
    }
    // every obstacle asks something of the player (twin.ts), or finds another place where it does
    if (!silent(done.level, n, 30).length) return { found: done, why, tries, mended: t < own };
    const m = mend(done.level, n, n * 31 + t, (l) => weigh(n, copy(l), L, 0.5, 40)?.off === 0, () => worked() >= until);
    const last = m ? finish(n, m, new Set(Array.from(want).filter((k) => !m.left.map(mechanicOf).includes(k))), from) : 'an obstacle that asks nothing';
    if (typeof last === 'string') {
      no(last);
      continue;
    }
    return { found: last, why, tries, mended: t < own };
  }
  return { found: null, why, tries, mended: false };
}

/** other ways through a hard level is looked at on */
const WAYS = 5;

const twinKindOf = (m: Mechanic): TwinKind => (m === 'duck' ? 'block' : (m as TwinKind));
/** a player who slips one tap in ten still wins at least this share of a lesson and of the level after it */
const LESSON_SLIP = 0.9;
const mechanicOf = (k: TwinKind): Mechanic => (k === 'block' ? 'duck' : k);

/** how far a level that keeps its place may move when its obstacles get another place (owner 2026-12-23: 「难度不要乱改」) */
const NEARLY = 0.2;

/** the level with its obstacles in places where they ask something of the player, everything else as it is; or why not */
function obstacles(n: number, b: BoardLevel): { found: Found; moved: string[]; left: string[] } | string {
  if (!b.source) return 'no source';
  const was = readLevel(n, b);
  if (was.plan) was.moments = look(Game.from(b), was.plan);
  if (!was.plan) return 'no way through at a thinking pace';
  const hard = kindOf(n) === 'hard';
  const S = stayOf(n);
  // the level that shows a piece first and the one after it: that piece has to ask something, and it stays easy
  const fresh = introOf(n) ?? introOf(n - 1);
  const lesson = fresh && fresh !== 'large' ? twinKindOf(fresh) : '';
  const real = (ms: Moment[]): number => ms.filter((m) => m.seen).length;
  /** the same level for everybody: `slack` for the few games of a first look */
  const far = (r: Read, slack = 0): string[] => {
    const out: string[] = [];
    if (!lesson && r.thoughtless > (hard ? S.thoughtless : was.thoughtless + NEARLY) + slack) out.push(`easier: won without thinking ${Math.round(r.thoughtless * 100)}%`);
    if (!hard && r.thoughtless < was.thoughtless - (lesson ? 0.3 : NEARLY) - slack) out.push(`harder: won without thinking ${Math.round(r.thoughtless * 100)}%`);
    if (r.slip < (lesson ? LESSON_SLIP : was.slip - NEARLY) - slack) out.push(`harder: a slip leaves ${Math.round(r.slip * 100)}%`);
    if (r.open.exits || r.open.bumps > S.openings) out.push('an opening that loses');
    if (r.moments.length > real(r.moments)) out.push('a guess');
    if (hard && real(r.moments) < Math.min(real(was.moments), lineOf(n).moments[0])) out.push('fewer key moments');
    return out;
  };
  const until = worked() + SECONDS * 1000;
  let why = '';
  for (let t = 0; t < 60 && worked() < until; t++) {
    calm();
    const m = mend(b, n, n * 31 + t, (l, plan) => {
      const g = Game.from(l);
      const r: Read = { plan, thoughtless: thoughtlessShare(g, n, 30).share, best: '', slip: slipShare(g, n, plan, 10), moments: moments(g, plan).filter((m) => m.seen), open: { exits: 0, bumps: 0, of: 0 } };
      let bad = far(r, 0.05);
      // the slow question last
      if (!bad.length) bad = far({ ...r, open: openings(g) }, 0.05);
      if (bad.length && process.env.VERBOSE) console.log(`      ${n}: ${bad.join('; ')}`);
      return !bad.length;
    }, () => worked() >= until, lesson);
    if (!m) {
      why ||= 'no place for an obstacle that asks something and leaves the level as hard as it is';
      continue;
    }
    if (!m.moved.length && !m.left.length) return 'as it is';
    const found = finish(n, m, new Set(), { source: b.source.level, how: b.source.flip ?? '', win: b.source.cut ?? [] }, (r) => far(r));
    if (typeof found !== 'string') return { found, moved: m.moved, left: m.left };
    why = found;
  }
  return why;
}

/** the level file of a candidate on its lines, or why it does not pass the checks every level passes */
function finish(n: number, s: Pick<State, 'l' | 'plan'>, want: Set<Mechanic>, from: { source: number; how: string; win: number[] }, wrong = (r: Read): string[] => broken(n, r)): Found | string {
  const l = s.l;
  let m = measure({ level: n, ...l }, s.plan.taps);
  if (!m.difficulty) return 'the reference play does not win';
  // ducks nobody ever runs into go
  const lazy = new Set(idle(l, m.solution).map((x) => /^block (\d+) never/.exec(x)).filter((x) => x !== null).map((x) => Number((x as RegExpExecArray)[1])));
  if (lazy.size) {
    l.obstacles = l.obstacles.filter((_, k) => !lazy.has(k));
    pruneBlocks(l);
    m = measure({ level: n, ...l }, m.solution);
    if (!m.difficulty) return 'the reference play needs an idle duck';
  }
  const has = MECHANICS.filter((k) => present(l)[k] > 0);
  const lost = Array.from(want).filter((k) => !has.includes(k));
  if (lost.length) return `lost its ${lost.join(', ')}`;
  if (n === C.bumpLesson && (m.difficulty.bumps < 1 || m.difficulty.bumps > 3)) return 'bump lesson: 1-3 bumps';
  const level: BoardLevel = {
    format: FORMAT,
    level: n,
    cols: l.cols,
    rows: l.rows,
    tier: C.hard.includes(n) ? 'hard' : 'normal',
    ...(introOf(n) ? { teaches: introOf(n) } : n === C.bumpLesson ? { teaches: 'bump' } : {}),
    has,
    difficulty: m.difficulty,
    solution: m.solution,
    source: { set: 'littlejoy-board/1', level: from.source, ...(from.how ? { flip: from.how } : {}), cut: from.win },
    units: l.units,
    obstacles: l.obstacles,
    overlays: l.overlays,
  };
  const bad = checkLevel(level, n);
  if (bad.length) return `check: ${bad[0].replace(/\d+/g, '#')}`;
  const read = readLevel(n, level);
  if (read.plan) read.moments = look(Game.from(level), read.plan);
  read.open = openings(Game.from(level));
  const lines = wrong(read);
  if (lines.length) return `second look: ${lines.map((x) => x.replace(/\d+%?/g, '#')).join(' + ')}`;
  const L = lineOf(n);
  if (L.anyWay && fewestMoments(Game.from(level), WAYS, new Rng(n)) < L.anyWay) return 'another way through misses the key moments';
  return { level, read };
}

const line = (n: number, b: BoardLevel, r: Read): string =>
  `${String(n).padStart(3)} ${kindOf(n).padEnd(6)} ${String(b.units.length).padStart(2)} pieces, ${String(r.plan?.taps.length ?? 0).padStart(2)} taps, thoughtless ${Math.round(r.thoughtless * 100)}%, slip ${Math.round(r.slip * 100)}%, moments ${say(r.moments)}`;

if (args.includes('--obstacles')) {
  for (const n of list) {
    const b = read(n);
    const t0 = Date.now();
    const m = obstacles(n, b);
    const secs = Math.round((Date.now() - t0) / 1000);
    if (typeof m === 'string') {
      console.log(`${m === 'as it is' ? '=' : '✗'} ${n} ${kindOf(n)}: ${m}, ${secs} s`);
      continue;
    }
    writeFileSync(fileOf(n), write(m.found.level));
    const w = readLevel(n, b);
    console.log(`✓ ${line(n, m.found.level, m.found.read)} (before ${Math.round(w.thoughtless * 100)}%, ${Math.round(w.slip * 100)}%, ${say(w.moments)}), has ${(m.found.level.has ?? []).join(',')}, moved ${m.moved.join(',') || '-'}, left out ${m.left.join(',') || '-'}, ${secs} s`);
  }
} else if (args.includes('--check')) {
  let bad = 0;
  for (const n of list) {
    const b = read(n);
    const r = readLevel(n, b, true);
    const lines = [...faults(n, b, r), ...(n > 10 ? silent(b, n, 60).map((k) => `the ${mechanicOf(k)} asks nothing`) : [])];
    if (lines.length) bad++;
    console.log(`${lines.length ? '✗' : '✓'} ${line(n, b, r)}${lines.length ? `  <- ${lines.join('; ')}` : ''}`);
  }
  console.log(`${list.length - bad} of ${list.length} levels stay as they are`);
} else {
  const used = new Set<number>();
  const seen = new Map<Mechanic, number>();
  const load = (): void => {
    used.clear();
    for (let n = 1; n <= 200; n++) if (existsSync(fileOf(n))) used.add(read(n).source?.level ?? 0);
  };
  load();
  for (const n of list) {
    seen.clear();
    for (let k = 1; k < n; k++) if (existsSync(fileOf(k))) for (const m of read(k).has ?? []) seen.set(m as Mechanic, k);
    const t0 = Date.now();
    const { found, why, tries, mended } = craft(n, used, seen);
    const secs = Math.round((Date.now() - t0) / 1000);
    if (!found) {
      const top = Array.from(why).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${v}x ${k}`).join(' | ');
      console.log(`✗ ${n} ${kindOf(n)}: nothing in ${tries} designs, ${secs} s: ${top}`);
      continue;
    }
    writeFileSync(fileOf(n), write(found.level));
    used.add(found.level.source?.level ?? 0);
    console.log(`✓ ${line(n, found.level, found.read)}, ${mended ? 'repaired' : 'new board'}, has ${(found.level.has ?? []).join(',')}, ${tries} designs, ${secs} s`);
  }
}
