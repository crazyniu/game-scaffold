// ./run.sh board-mend <levels, e.g. 11-50,62> [--seconds 90] [--dry]: a tap-out level whose key steps have a named fault (steps.ts `faults`) is
// mended on its own board: the piece that causes no key step gets another place or count, everything else stays. Two tries;
// after that the useless piece is left out. `--take 153,163`: the first of these levels that fits, flipped, stands there instead (`--less`: also without one or two of its kinds, `--out sleeper,timer`: without these). The number and the tier stay (~/.claude/rules/levels.md, boards/tapout/README.md
// "Key steps").
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Rng } from '../../assets/scripts/core/rng/rng';
import { addDucks, addMud, makePatrol, Mechanic, MECHANICS, present } from '../../assets/scripts/core/tapout/adders';
import { BoardLevel, BoardUnit, FORMAT } from '../../assets/scripts/core/tapout/board';
import { flip, Layout, pruneBlocks } from '../../assets/scripts/core/tapout/layout';
import { blockingAtStart, idle as lazyOf } from '../../assets/scripts/core/tapout/matters';
import { checkLevel } from '../../assets/scripts/core/tapout/check';
import { measure } from '../../assets/scripts/core/tapout/metrics';
import { Plan, planFrom, playPlanner } from '../../assets/scripts/core/tapout/players';
import { Cause } from '../../assets/scripts/core/tapout/steps';
import { candidates } from '../../assets/scripts/core/tapout/roles';
import { Game } from '../../assets/scripts/core/tapout/rules';
import { C, copy, ROOT } from './make';
import { BACK, deepIn, lures, trace } from './parts';
import { faults, introOf, lessonOf, stepsOf, StepsRead, tell } from './steps';
import { write } from './write';

/** kinds that get another place; a train is part of the layout itself */
const PLACED: readonly Cause[] = ['cage', 'mud', 'patrol', 'turner', 'block', 'sleeper', 'bomb', 'timer'];

const has = (l: Layout, kind: Cause): boolean => {
  if (kind === 'block') return l.obstacles.length > 0;
  if (kind === 'cage' || kind === 'mud') return l.overlays.some((o) => o.type === (kind === 'cage' ? 'cage' : 'hazard'));
  if (kind === 'bomb') return l.units.some((u) => u.bumps !== undefined);
  if (kind === 'timer') return l.units.some((u) => u.seconds !== undefined);
  return l.units.some((u) => u.role === (kind === 'train' ? 'leader' : kind));
};

function plain(u: BoardUnit): BoardUnit {
  const rest = { ...u };
  delete rest.bumps;
  delete rest.seconds;
  delete rest.path;
  delete rest.train;
  return { ...rest, role: u.role === 'sleeper' ? 'sleeper' : 'plain' };
}

/** a sleeper awake: what it carries stays with it */
const woken = (u: BoardUnit): BoardUnit => ({ ...u, role: u.seconds !== undefined ? 'timer' : u.bumps !== undefined ? 'bomb' : 'plain' });

/** the board without the kind */
export function without(l: Layout, kind: Cause): Layout {
  const o = copy(l);
  if (kind === 'block') o.obstacles = [];
  else if (kind === 'cage') o.overlays = o.overlays.filter((x) => x.type !== 'cage');
  else if (kind === 'mud') {
    o.overlays = o.overlays.filter((x) => x.type !== 'hazard');
    o.units = o.units.map((u) => (u.role === 'clearer' ? plain(u) : u));
  } else if (kind === 'patrol') o.units = o.units.filter((u) => u.role !== 'patrol');
  // a turner leaves the other way in the end: as a plain piece it faces there from the start
  else if (kind === 'turner') o.units = o.units.map((u) => (u.role === 'turner' ? { ...plain(u), facing: BACK[u.facing] as BoardUnit['facing'] } : u));
  // its pieces are too small to stand alone
  else if (kind === 'train') o.units = o.units.filter((u) => u.train === undefined);
  else if (kind === 'sleeper') o.units = o.units.map((u) => (u.role === 'sleeper' ? woken(u) : u));
  else if (kind === 'bomb') o.units = o.units.map((u) => (u.bumps !== undefined ? plain(u) : u));
  else if (kind === 'timer') o.units = o.units.map((u) => (u.seconds !== undefined ? plain(u) : u));
  return o;
}

/** pieces out after each tap of the plan, and after how many of them piece i leaves */
function outs(l: Layout, taps: number[]): number[] {
  const g = Game.from(l);
  const at = l.units.map(() => -1);
  for (const t of taps) {
    g.tap(t);
    g.elapse(C.pressure.pace);
    g.units.forEach((u, i) => {
      if (u.gone && at[i] < 0) at[i] = g.outs;
    });
  }
  return at;
}

/** countdowns that a new obstacle holds up get the time the way through needs now, never less than they had */
function retime(l: Layout): Layout | null {
  if (!l.units.some((u) => u.seconds !== undefined)) return l;
  const slow = copy(l);
  for (const u of slow.units) if (u.seconds !== undefined) u.seconds += 200;
  const plan = planFrom(Game.from(slow));
  if (!plan) return null;
  const { out } = trace(slow, plan.taps);
  for (const [i, u] of l.units.entries()) if (u.seconds !== undefined && out[i] > 0) u.seconds = Math.max(u.seconds, Math.ceil((out[i] * C.pressure.pace + SPARE) / 5) * 5);
  return l;
}
const SPARE = 20;

/** the same kind once more on the board, somewhere else or with another count; null when this try finds no place */
export function again(l: Layout, kind: Cause, rng: Rng): Layout | null {
  const o = place(l, kind, rng);
  return o && kind !== 'timer' && kind !== 'bomb' ? retime(o) : o;
}

function place(l: Layout, kind: Cause, rng: Rng): Layout | null {
  if (kind === 'cage') {
    const cages = l.overlays.filter((o) => o.type === 'cage');
    const o = without(l, kind);
    const plan = planFrom(Game.from(o));
    if (!plan) return null;
    const at = outs(o, plan.taps);
    const blocks = blockingAtStart(o);
    for (const c of cages) {
      // on a piece the way through wants early and others wait for, opening when a third to a half of all have left (its
      // opening is awaited); now and then the cage stays where it is and only counts later
      const stay = rng.randf() < 0.3;
      const held = o.units.findIndex((u) => u.x >= c.x && u.y >= c.y && u.x + u.w <= c.x + c.w && u.y + u.h <= c.y + c.h);
      const pool = candidates(o).filter((i) => at[i] > 0 && at[i] < o.units.length / 3 && blocks.has(i) && deepIn(o, i, 2) && !o.overlays.some((x) => x.type === 'cage' && x.x === o.units[i].x && x.y === o.units[i].y));
      const i = stay && held >= 0 ? held : pool.length ? rng.pick(pool) : -1;
      if (i < 0) return null;
      const u = o.units[i];
      const durability = rng.rangeI(Math.ceil(o.units.length * C.cageOpens[0]), Math.floor(o.units.length * C.cageOpens[1]));
      // over two side by side it shuts more ways
      const pair = candidates(o).filter((j) => o.units[j].w === u.w && (u.w === 1 ? o.units[j].y === u.y && Math.abs(o.units[j].x - u.x) === 1 : o.units[j].x === u.x && Math.abs(o.units[j].y - u.y) === 1));
      const v = !stay && pair.length && rng.randf() < 0.5 ? o.units[rng.pick(pair)] : u;
      const box = { x: Math.min(u.x, v.x), y: Math.min(u.y, v.y), w: v === u ? u.w : 2, h: v === u ? u.h : 2 };
      o.overlays.push(stay ? { ...c, durability } : { type: 'cage', ...box, durability });
    }
    return o;
  }
  if (kind === 'mud') {
    const cells = l.overlays.filter((o) => o.type === 'hazard').length;
    const o = without(l, kind);
    return addMud(o, cells, rng) || addMud(o, 2, rng) ? o : null;
  }
  if (kind === 'patrol') {
    const o = copy(l);
    o.units = o.units.map((u) => (u.role === 'patrol' ? plain(u) : u));
    return makePatrol(o, rng) ? o : null;
  }
  if (kind === 'turner') {
    const o = without(l, kind);
    const pool = candidates(o).filter((i) => BACK[o.units[i].facing] && deepIn(o, i, 2));
    if (!pool.length) return null;
    const i = rng.pick(pool);
    // facing the way it cannot go: only a bump on purpose turns it to the way out
    const facing = (rng.randf() < 0.6 ? BACK[o.units[i].facing] : o.units[i].facing) as BoardUnit['facing'];
    o.units[i] = { ...o.units[i], role: 'turner', facing };
    return o;
  }
  if (kind === 'sleeper') {
    const o = without(l, kind);
    const pool = candidates(o).filter((i) => deepIn(o, i, 2));
    if (!pool.length) return null;
    const i = rng.pick(pool);
    o.units[i] = { ...o.units[i], role: 'sleeper' };
    return o;
  }
  if (kind === 'block') {
    const o = copy(l);
    const k = o.obstacles.length;
    // some stay where they are
    o.obstacles = o.obstacles.filter(() => rng.randf() < 0.4);
    const more = k - o.obstacles.length;
    return more > 0 && addDucks(o, more, rng) > 0 ? o : null;
  }
  const o = copy(l);
  const plan = planFrom(Game.from(kind === 'bomb' ? without(o, 'bomb') : o));
  if (!plan) return null;
  if (kind === 'bomb') {
    const bombs = o.units.map((u, i) => (u.bumps !== undefined ? i : -1)).filter((i) => i >= 0);
    const { hits, chained } = trace(without(o, 'bomb'), plan.taps);
    const lure = lures(without(o, 'bomb'), plan.taps);
    for (const i of bombs) {
      const move = rng.randf() < 0.5 && o.units[i].role === 'bomb';
      let j = i;
      if (move) {
        o.units[i] = plain(o.units[i]);
        const pool = candidates(o).filter((x) => hits[x] > 0 && hits[x] < 5 && !chained.has(x) && deepIn(o, x, 3));
        const first = pool.filter((x) => lure.includes(x));
        if (!pool.length) return null;
        j = rng.pick(first.length ? first : pool);
        o.units[j] = { ...o.units[j], role: 'bomb' };
      }
      o.units[j].bumps = Math.max(1, Math.min(5, hits[j] + (rng.randf() < 0.75 ? 1 : 2)));
    }
    return o;
  }
  const { out } = trace(o, plan.taps);
  for (const [i, u] of o.units.entries()) if (u.seconds !== undefined && out[i] > 0) u.seconds = Math.max(15, Math.ceil((out[i] * C.pressure.pace + rng.pick([5, 10, 15, 20])) / 5) * 5);
  return o;
}


const DIR = join(ROOT, 'levels');
const fileOf = (n: number): string => join(DIR, `level_${String(n).padStart(4, '0')}.json`);
/** a lesson forgives a slip: a player who slips one tap in ten still gets through this share of SLIPS games */
const FORGIVES = 0.85;
const SLIPS = 20;
const NOISE = 0.1;

const slipping = (n: number, g: Game, plan: Plan): number => {
  let won = 0;
  for (let k = 0; k < SLIPS; k++) if (playPlanner(g, new Rng(n * 1000 + k), 0.1, plan) === 'won') won++;
  return won / SLIPS;
};

interface State {
  l: Layout;
  plan: Plan;
  r: StepsRead;
  off: number;
}

function look(n: number, l: Layout, ways: number, was: number): State | null {
  const g = Game.from(l);
  const plan = planFrom(g);
  if (!plan) return null;
  const r = stepsOf(g, n, plan, ways);
  return { l, plan, r, off: faults(n, r, was).reduce((s, f) => s + f.weight, 0) };
}

/** the file of a mended level, or why it does not pass the checks every level passes */
function finish(n: number, b: BoardLevel, s: State, was: number, slip: number): BoardLevel | string {
  const l = copy(s.l);
  let m = measure({ level: n, ...l }, s.plan.taps);
  if (!m.difficulty) return 'the reference play does not win';
  // small animals nobody ever runs into go
  const lazy = new Set(lazyOf(l, m.solution).map((x) => /^block (\d+) never/.exec(x)).filter((x) => x !== null).map((x) => Number((x as RegExpExecArray)[1])));
  if (lazy.size) {
    l.obstacles = l.obstacles.filter((_, k) => !lazy.has(k));
    pruneBlocks(l);
    m = measure({ level: n, ...l }, m.solution);
    if (!m.difficulty || look(n, l, 4, was)?.off !== 0) return 'needs an idle small animal';
  }
  const level: BoardLevel = {
    format: FORMAT,
    level: n,
    cols: l.cols,
    rows: l.rows,
    tier: b.tier,
    ...(b.teaches ? { teaches: b.teaches } : {}),
    has: MECHANICS.filter((k) => present(l)[k] > 0),
    difficulty: m.difficulty,
    solution: m.solution,
    ...(b.source ? { source: b.source } : {}),
    units: l.units,
    obstacles: l.obstacles,
    overlays: l.overlays,
  };
  const bad = checkLevel(level, n);
  if (bad.length) return `check: ${bad[0]}`;
  if (lessonOf(n) && slipping(n, Game.from(l), s.plan) < slip) return 'the lesson does not forgive a slip';
  return level;
}

/** two tries of `seconds` each, then what is useless goes */
function mend(n: number, b: BoardLevel, seconds: number): { level: BoardLevel; how: string; r: StepsRead } | string {
  const start = look(n, b, 4, 0);
  if (!start) return 'no way through at a thinking pace';
  if (!start.off) return '';
  const slip = lessonOf(n) ? Math.min(FORGIVES, slipping(n, Game.from(b), start.plan)) - NOISE : 0;
  let best = start;
  let why = '';
  for (let t = 0; t < 2; t++) {
    const rng = new Rng(n * 31 + t);
    const end = Date.now() + seconds * 1000;
    let s = start;
    while (Date.now() < end) {
      const on = PLACED.filter((k) => has(s.l, k));
      const idle = on.filter((k) => s.r.idle.includes(k));
      if (!on.length) break;
      const next = again(s.l, rng.pick(idle.length && rng.randf() < 0.8 ? idle : on), rng);
      let x = next && look(n, next, 2, start.r.count);
      if (!x || x.off > s.off) continue;
      if (x.off === 0 || x.off < best.off) x = look(n, x.l, 4, start.r.count) as State;
      if (x.off > s.off) continue;
      s = x;
      if (s.off < best.off) best = s;
      if (s.off) continue;
      const level = finish(n, b, s, start.r.count, slip);
      if (typeof level !== 'string') return { level, how: 'placed anew', r: s.r };
      why = level;
      s = start;
    }
  }
  // what still causes no key step is left out; the piece a level shows first stays
  const shows = introOf(n) ? lessonOf(n) : undefined;
  const out: Cause[] = [];
  let s = best;
  for (let k = 0; k < 6 && s.off; k++) {
    const kind = s.r.idle.find((x) => x !== shows && !out.includes(x));
    if (!kind) break;
    out.push(kind);
    const x = look(n, without(s.l, kind), 4, start.r.count);
    if (x) s = x;
  }
  const left = faults(n, s.r, start.r.count);
  if (left.length) return `${left.map((f) => f.what).join('; ')}${why ? ` (${why})` : ''}`;
  const level = finish(n, b, s, start.r.count, slip);
  return typeof level === 'string' ? level : { level, how: `left out ${out.join(', ')}`, r: s.r };
}

/** a good level from further on, flipped, in the place of level n; its own place gets a look of it (copies.ts) */
function take(n: number, b: BoardLevel, from: BoardLevel, how: string, ease: number, out: readonly Cause[] = []): { level: BoardLevel; how: string; r: StepsRead } | string {
  let l: Layout = flip({ cols: from.cols, rows: from.rows, units: from.units, obstacles: from.obstacles, overlays: from.overlays }, how);
  for (const k of out) l = without(l, k);
  for (const u of l.units) if (u.seconds !== undefined) u.seconds += ease;
  const s = look(n, l, 4, 0);
  if (!s) return 'no way through at a thinking pace';
  const why = faults(n, s.r).map((f) => f.what);
  const now = MECHANICS.filter((k) => present(l)[k] > 0);
  const early = now.filter((m) => C.intro[m] > n);
  if (early.length) why.push(`shows ${early.join(', ')} too early`);
  if (b.teaches && b.teaches !== 'bump' && !now.includes(b.teaches as Mechanic)) why.push(`does not show ${b.teaches}`);
  const slip = lessonOf(n) ? slipping(n, Game.from(l), s.plan) : 1;
  if (slip < FORGIVES - NOISE) why.push(`a slip leaves ${Math.round(slip * 100)}%`);
  if (why.length) return why.join('; ');
  const level = finish(n, { ...b, source: from.source }, s, 0, 0);
  return typeof level === 'string' ? level : { level, how: `level ${from.level}${how ? ` flipped ${how}` : ''}${out.length ? ` without ${out.join(', ')}` : ''}${ease ? `, countdowns ${ease} s longer` : ''}`, r: s.r };
}

const args = process.argv.slice(2);
const seconds = Number(args.includes('--seconds') ? args[args.indexOf('--seconds') + 1] : 90);
for (const part of (args[0] ?? '11-50').split(',')) {
  const [from, to] = part.split('-').map(Number);
  for (let n = from; n <= (to || from); n++) {
    const b = JSON.parse(readFileSync(fileOf(n), 'utf8')) as BoardLevel;
    const t0 = Date.now();
    let m: ReturnType<typeof mend> = 'nothing fits';
    if (args.includes('--take')) {
      for (const f of args[args.indexOf('--take') + 1].split(',').map(Number)) {
        const o = JSON.parse(readFileSync(fileOf(f), 'utf8')) as BoardLevel;
        const on = PLACED.concat('train').filter((k) => has(o, k) && k !== lessonOf(n));
        // --less: also without one or two of its kinds
        const less: Cause[][] = args.includes('--out') ? [args[args.indexOf('--out') + 1].split(',') as Cause[]] : [[]];
        if (args.includes('--less')) for (const k of on) less.push([k], ...on.slice(on.indexOf(k) + 1).map((q) => [k, q]));
        less.sort((p, q) => p.length - q.length);
        for (const out of less) {
          // a lesson gets time to look
          for (const ease of lessonOf(n) ? [0, 15, 30, 45] : args.includes('--less') ? [0, -10, 15] : [0]) {
            const t = take(n, b, o, f === n ? '' : 'x', ease, out);
            if (typeof t !== 'string') {
              m = t;
              break;
            }
            console.log(`    ${n}: not level ${f}${out.length ? ` without ${out.join(', ')}` : ''}+${ease}: ${t}`);
          }
          if (typeof m !== 'string') break;
        }
        if (typeof m !== 'string') break;
      }
    } else m = mend(n, b, seconds);
    const secs = Math.round((Date.now() - t0) / 1000);
    if (typeof m === 'string') {
      console.log(`${m ? '✗' : '='} ${n} ${b.tier}${introOf(n) ? ` (${introOf(n)})` : ''}: ${m || 'no fault'}, ${secs} s`);
      continue;
    }
    if (!args.includes('--dry')) writeFileSync(fileOf(n), write(m.level));
    console.log(`✓ ${n} ${b.tier}: ${m.how}, ${m.r.count} key steps: ${m.r.ways[0].map(tell).join('  ')}, has ${(m.level.has ?? []).join(',')}, ${secs} s`);
  }
}
