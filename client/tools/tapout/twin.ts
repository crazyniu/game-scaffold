// ./run.sh board-twin [from] [to] [--dir <levels folder>] [--games N] [--json]: does an obstacle ask anything of the player, or does it go away
// by itself while he plays on as he would have anyway? (owner 2026-12-23: 「障碍物一定是要有门槛的」, boards/tapout/README.md
// "The twin test"). For every kind of piece in a level the same level is played without that kind (its twin; what was in
// or under it stays as a plain piece) and compared:
//  - won: the thoughtless ways of tapping, the same games on both;
//  - moments: key moments on several sensible ways through;
//  - blind: ways through the twin, followed on the real level by somebody who does not see the obstacle and only comes
//    back to a piece that would not go. Still through = the obstacle changed nothing in what he had to do;
//  - free: how often it was gone before anybody was stopped by it; gate: how often it was all that kept the last way
//    out shut.
import { readFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { Rng } from '../../assets/scripts/core/rng/rng';
import { BoardLevel, BoardUnit } from '../../assets/scripts/core/tapout/board';
import { moments, otherWay } from '../../assets/scripts/core/tapout/moments';
import { FAST, HEARTS, HEARTS_FROM, Plan, planFrom, playThoughtless, THINK, THOUGHTLESS, thoughtlessTap } from '../../assets/scripts/core/tapout/players';
import { Game } from '../../assets/scripts/core/tapout/rules';
import { exits } from '../../assets/scripts/core/tapout/solver';

export const TWINS = ['block', 'cage', 'sleeper', 'patrol', 'mud', 'turner', 'train', 'bomb', 'timer'] as const;
export type TwinKind = (typeof TWINS)[number];
/** kinds that stand in the way until something opens them */
const OPENS: readonly TwinKind[] = ['block', 'cage', 'sleeper', 'patrol', 'mud'];

type Board = Pick<BoardLevel, 'cols' | 'rows' | 'units' | 'obstacles' | 'overlays'>;

export interface Twin {
  g: Game;
  /** unit of the twin -> unit of the level */
  id: number[];
}

/** the level without one kind of piece, or null when it has none */
export function twinOf(b: Board, kind: TwinKind): Twin | null {
  const id: number[] = [];
  const units: BoardUnit[] = [];
  let found = false;
  b.units.forEach((u, i) => {
    if (kind === 'patrol' && u.role === 'patrol') {
      found = true;
      return;
    }
    let v: BoardUnit = { ...u };
    const plain = (): void => {
      found = true;
      const { bumps: _b, seconds: _s, train: _t, ...rest } = v;
      v = { ...rest, role: 'plain' };
    };
    if (kind === 'sleeper' && u.role === 'sleeper') {
      found = true;
      const { bumps, seconds, ...rest } = v;
      v = seconds !== undefined ? { ...rest, role: 'timer', seconds } : bumps !== undefined ? { ...rest, role: 'bomb', bumps } : { ...rest, role: 'plain' };
    } else if (kind === 'turner' && u.role === 'turner') plain();
    else if (kind === 'mud' && u.role === 'clearer') plain();
    else if (kind === 'train' && (u.role === 'leader' || u.role === 'follower')) plain();
    else if (kind === 'bomb' && u.role === 'bomb') plain();
    else if (kind === 'timer' && u.role === 'timer') plain();
    else if (kind === 'bomb' && u.role === 'sleeper' && u.bumps !== undefined) {
      found = true;
      delete v.bumps;
    } else if (kind === 'timer' && u.role === 'sleeper' && u.seconds !== undefined) {
      found = true;
      delete v.seconds;
    }
    id.push(i);
    units.push(v);
  });
  const obstacles = kind === 'block' ? [] : b.obstacles;
  const gone = kind === 'cage' ? 'cage' : kind === 'mud' ? 'hazard' : '';
  const overlays = b.overlays.filter((o) => o.type !== gone);
  if (obstacles.length < b.obstacles.length || overlays.length < b.overlays.length) found = true;
  return found ? { g: Game.from({ cols: b.cols, rows: b.rows, units, obstacles, overlays }), id } : null;
}

/**
 * Follows a way through the twin on the real level without looking at the obstacle: a piece that will not leave although
 * it should is tried again after every tap, everything else goes on as planned. True when that clears the level.
 */
export function blind(level: Game, twin: Twin, plan: Plan): boolean {
  const g = level.clone();
  const t = twin.g.clone();
  const late: number[] = [];
  const tap = (i: number): boolean => {
    g.tap(i);
    g.elapse(THINK);
    return g.status === 'play';
  };
  const again = (): boolean => {
    for (let k = 0; k < late.length; ) {
      if (g.units[late[k]].gone) late.splice(k, 1);
      else if (g.canExit(late[k])) {
        const [i] = late.splice(k, 1);
        if (!tap(i)) return false;
        k = 0;
      } else k++;
    }
    return true;
  };
  for (const k of plan.taps) {
    const leaves = t.canExit(k);
    t.tap(k);
    const i = twin.id[k];
    if (g.units[i].gone) continue;
    if (leaves ? g.canExit(i) : g.refusal(i) === null) {
      if (!tap(i)) return g.status === 'won';
    } else if (leaves) late.push(i);
    if (!again()) return g.status === 'won';
  }
  for (let e = exits(g); e.length && g.status === 'play'; e = exits(g)) tap(e[0]);
  return g.status === 'won';
}

/** the obstacles of a kind that still stand; `off` takes one away for a look */
function standing(g: Game, kind: TwinKind): { key: string; off: (t: Game) => void }[] {
  if (kind === 'block') {
    return g.blocks.flatMap((b, k) => (b.gone ? [] : [{ key: `${k}`, off: (t: Game): void => {
      t.blocks[k].gone = true;
      t.grid[b.y * t.cols + b.x] = 0;
    } }]));
  }
  if (kind === 'cage') {
    return g.cages.flatMap((c, k) => (c.open ? [] : [{ key: `${k}`, off: (t: Game): void => {
      t.cages[k].open = true;
      for (const x of c.cells) t.cageAt[x] = 0;
      for (const u of t.units) if (u.cage === k) u.cage = -1;
    } }]));
  }
  if (kind === 'sleeper') return g.units.flatMap((u, k) => (u.gone || !u.asleep ? [] : [{ key: `${k}`, off: (t: Game): void => void (t.units[k].asleep = false) }]));
  if (kind === 'patrol') {
    return g.units.flatMap((u, k) => (u.gone || u.role !== 'patrol' ? [] : [{ key: `${k}`, off: (t: Game): void => {
      for (const c of t.cellsOf(t.units[k])) t.grid[c] = 0;
      t.units[k].gone = true;
    } }]));
  }
  return g.hazard.some((h) => h !== 0) ? [{ key: '0', off: (t: Game): void => void t.hazard.fill(0) }] : [];
}

export interface Opening {
  /** share gone before anybody was stopped by it */
  free: number;
  /** share that was, at least once, all that kept the last way out shut */
  gate: number;
  /** how far into the level it went, 0-1 (1 = it stood to the end) */
  at: number;
}

/** how the obstacles of a kind go away while somebody plays who takes what is free */
export function opening(level: Game, kind: TwinKind, n: number, games: number): Opening {
  let all = 0;
  let free = 0;
  let gate = 0;
  let at = 0;
  for (let k = 0; k < games; k++) {
    const g = level.clone();
    const seen = new Map<string, { stop: boolean; gate: boolean; last: number }>();
    const rng = new Rng(n * 1000 + k);
    const limit = g.units.length * 3;
    let taps = 0;
    for (; taps < limit && g.status === 'play' && !g.stuck(); taps++) {
      const now = exits(g).length;
      for (const o of standing(g, kind)) {
        const s = seen.get(o.key) ?? { stop: false, gate: false, last: 0 };
        s.last = taps + 1;
        if (!s.gate && (!s.stop || now === 0)) {
          const t = g.clone();
          o.off(t);
          if (exits(t).length > now) {
            s.stop = true;
            if (now === 0) s.gate = true;
          }
        }
        seen.set(o.key, s);
      }
      const i = thoughtlessTap(g, k % 2 ? 'glance' : 'near', rng);
      if (i < 0) break;
      g.tap(i);
      if (g.status === 'play') g.elapse(FAST);
    }
    for (const s of seen.values()) {
      all++;
      if (!s.stop) free++;
      if (s.gate) gate++;
      at += Math.min(1, s.last / Math.max(1, taps));
    }
  }
  return all ? { free: free / all, gate: gate / all, at: at / all } : { free: 1, gate: 0, at: 0 };
}

export interface Side {
  /** share of the thoughtless games won, all ways together */
  won: number;
  games: number;
  /** key moments, the mean over the ways through */
  moments: number;
  ways: number;
}

export function waysThrough(g: Game, count: number, seed: number): Plan[] {
  const out: Plan[] = [];
  const first = planFrom(g);
  if (first) out.push(first);
  for (let k = 1; first && k < count; k++) {
    const w = otherWay(g, new Rng(seed + k));
    if (w) out.push(w);
  }
  return out;
}

export function side(g: Game, n: number, ways: Plan[], games: number, looks: number): Side {
  const hearts = n >= HEARTS_FROM ? HEARTS : 0;
  let won = 0;
  for (const who of THOUGHTLESS) for (let k = 0; k < games; k++) if (playThoughtless(g, who, new Rng(n * 1000 + k), hearts) === 'won') won++;
  const few = ways.slice(0, looks);
  const met = few.map((w) => moments(g, w).filter((m) => m.seen).length);
  return { won: won / (games * THOUGHTLESS.length), games: games * THOUGHTLESS.length, moments: met.length ? met.reduce((a, b) => a + b, 0) / met.length : 0, ways: few.length };
}

export interface Verdict {
  kind: TwinKind;
  /** level minus twin: negative = the obstacle makes it harder for people who do not think */
  won: number;
  /** two standard errors of it */
  noise: number;
  moments: number;
  /** ways through the twin that still clear the level when nobody looks at the obstacle, of `ways` */
  blind: number;
  ways: number;
  open: Opening | null;
  /** it asks something of the player */
  bites: boolean;
}

/** a difference below this is noise, however many games were played */
const LEAST = 0.08;

/** blind ways that still win at most this share: the obstacle changed what had to be done */
const FAIL = 0.6;
/** kinds that also open a way: without them there may be none through, and then they are what the level is about */
const NEEDED: readonly TwinKind[] = ['turner', 'train'];

/** the same question as `compare` and only the answer, the cheapest look first */
export function asks(b: Board, n: number, kind: TwinKind, games: number): boolean {
  const twin = twinOf(b, kind);
  if (!twin) return true;
  const level = Game.from(b);
  const plans = waysThrough(twin.g, 5, n * 100);
  if (!plans.length) return NEEDED.includes(kind);
  if (plans.filter((p) => blind(level, twin, p)).length <= plans.length * FAIL) return true;
  const other = side(twin.g, n, plans, games, 3);
  const real = side(level, n, waysThrough(level, 3, n * 100), games, 3);
  if (real.moments - other.moments >= 1) return true;
  const noise = 2 * Math.sqrt((real.won * (1 - real.won) + other.won * (1 - other.won)) / real.games);
  return real.won - other.won < -Math.max(noise, LEAST);
}

export function compare(b: Board, n: number, kind: TwinKind, real: Side, level: Game, games: number, ways: number, looks: number): Verdict | null {
  const twin = twinOf(b, kind);
  if (!twin) return null;
  const plans = waysThrough(twin.g, ways, n * 100);
  const other = side(twin.g, n, plans, games, looks);
  const won = real.won - other.won;
  const noise = 2 * Math.sqrt((real.won * (1 - real.won) + other.won * (1 - other.won)) / real.games);
  const more = real.moments - other.moments;
  const through = plans.filter((p) => blind(level, twin, p)).length;
  const harder = won < -Math.max(noise, LEAST);
  const bites = harder || more >= 1 || (plans.length ? through <= plans.length * FAIL : NEEDED.includes(kind));
  return { kind, won, noise, moments: more, blind: through, ways: plans.length, open: OPENS.includes(kind) ? opening(level, kind, n, Math.min(20, games)) : null, bites };
}

/** waits while the machine is busy with other work (LOAD_MAX, this process left out) */
function calm(): void {
  const max = Number(process.env.LOAD_MAX ?? 0);
  while (max > 0 && loadavg()[0] - 1 >= max) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5000);
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const flag = (n: string, d: string): string => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
  const nums = args.filter((a, i) => /^\d+$/.test(a) && !String(args[i - 1] ?? '').startsWith('--')).map(Number);
  const [from, to] = [nums[0] ?? 1, nums[1] ?? nums[0] ?? 100];
  const DIR = flag('--dir', join(__dirname, '../../../boards/tapout/levels'));
  const GAMES = Number(flag('--games', '60'));
  const [WAYS, LOOKS] = [5, 3];
  const pct = (x: number): string => `${Math.round(x * 100)}%`;
  for (let n = from; n <= to; n++) {
    calm();
    const b = JSON.parse(readFileSync(join(DIR, `level_${String(n).padStart(4, '0')}.json`), 'utf8')) as BoardLevel;
    const g = Game.from(b);
    const real = side(g, n, waysThrough(g, WAYS, n * 100), GAMES, LOOKS);
    const all = TWINS.map((k) => compare(b, n, k, real, g, GAMES, WAYS, LOOKS)).filter((v): v is Verdict => v !== null);
    if (args.includes('--json')) console.log(JSON.stringify({ n, tier: b.tier, real, all }));
    else {
      console.log(`${String(n).padStart(3)} ${b.tier}: thoughtless ${pct(real.won)} of ${real.games}, key moments ${real.moments.toFixed(1)}`);
      for (const v of all) {
        const o = v.open ? `  gone unnoticed ${pct(v.open.free)}, the last way out ${pct(v.open.gate)}, stands for ${pct(v.open.at)}` : '';
        console.log(`    ${v.bites ? '✓' : '✗'} ${v.kind.padEnd(8)} won ${v.won > 0 ? '+' : ''}${pct(v.won)} (noise ${pct(v.noise)})  moments ${v.moments > 0 ? '+' : ''}${v.moments.toFixed(1)}  blind ${v.blind}/${v.ways}${o}`);
      }
    }
  }
}
