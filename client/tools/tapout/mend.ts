// Obstacles that ask nothing of the player get another place or count on the same board (owner 2026-12-23: 「障碍物一定是要有门槛的」,
// boards/tapout/README.md "The twin test"): a cage opens later and holds a piece wanted early, a small animal, mud or a patrol
// goes where somebody needs the way, a bomb loses its spare bumps. What finds no place is left out. The rest of the
// board stays as it is, and so does how hard the level is (`fits`, given by the caller).
import { Rng } from '../../assets/scripts/core/rng/rng';
import { addDucks, addMud, makePatrol } from '../../assets/scripts/core/tapout/adders';
import { BoardUnit } from '../../assets/scripts/core/tapout/board';
import { Layout } from '../../assets/scripts/core/tapout/layout';
import { blockingAtStart } from '../../assets/scripts/core/tapout/matters';
import { losingOpenings, Moment, moments } from '../../assets/scripts/core/tapout/moments';
import { Plan, planFrom } from '../../assets/scripts/core/tapout/players';
import { candidates } from '../../assets/scripts/core/tapout/roles';
import { Game } from '../../assets/scripts/core/tapout/rules';
import { C, copy } from './make';
import { BACK, deepIn, lures, trace } from './parts';
import { asks, opening, TwinKind, TWINS } from './twin';

/** kinds that get another place; a train is part of the layout itself */
const PLACED: readonly TwinKind[] = ['cage', 'mud', 'patrol', 'turner', 'block', 'bomb', 'timer'];

const has = (l: Layout, kind: TwinKind): boolean => {
  if (kind === 'block') return l.obstacles.length > 0;
  if (kind === 'cage' || kind === 'mud') return l.overlays.some((o) => o.type === (kind === 'cage' ? 'cage' : 'hazard'));
  if (kind === 'bomb') return l.units.some((u) => u.bumps !== undefined);
  if (kind === 'timer') return l.units.some((u) => u.seconds !== undefined);
  return l.units.some((u) => u.role === (kind === 'train' ? 'leader' : kind));
};

function plain(u: BoardUnit): BoardUnit {
  const { bumps: _b, seconds: _s, path: _p, ...rest } = u;
  void _b;
  void _s;
  void _p;
  return { ...rest, role: u.role === 'sleeper' ? 'sleeper' : 'plain' };
}

/** the board without the kind */
export function without(l: Layout, kind: TwinKind): Layout {
  const o = copy(l);
  if (kind === 'block') o.obstacles = [];
  else if (kind === 'cage') o.overlays = o.overlays.filter((x) => x.type !== 'cage');
  else if (kind === 'mud') {
    o.overlays = o.overlays.filter((x) => x.type !== 'hazard');
    o.units = o.units.map((u) => (u.role === 'clearer' ? plain(u) : u));
  } else if (kind === 'patrol') o.units = o.units.filter((u) => u.role !== 'patrol');
  // a turner leaves the other way in the end: as a plain piece it faces there from the start
  else if (kind === 'turner') o.units = o.units.map((u) => (u.role === 'turner' ? { ...plain(u), facing: BACK[u.facing] as BoardUnit['facing'] } : u));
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
export function again(l: Layout, kind: TwinKind, rng: Rng): Layout | null {
  const o = place(l, kind, rng);
  return o && kind !== 'timer' && kind !== 'bomb' ? retime(o) : o;
}

function place(l: Layout, kind: TwinKind, rng: Rng): Layout | null {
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

/** key moments; what looks like a guess to the short search is looked at once more with the long one, which proves a loss */
export function look(g: Game, plan: Plan): Moment[] {
  const quick = moments(g, plan);
  return quick.every((m) => m.seen) ? quick : moments(g, plan, true);
}

/** first taps that lose, proved by the long search when the short one says so */
export function openings(g: Game): { exits: number; bumps: number; of: number } {
  const quick = losingOpenings(g);
  return quick.exits || quick.bumps ? losingOpenings(g, true) : quick;
}

/** kinds on the board that ask nothing of the player */
export function silent(l: Layout, n: number, games: number): TwinKind[] {
  return TWINS.filter((k) => has(l, k) && !asks(l, n, k, games));
}

/** a cage gets a place where at most this share of the games has it open before anybody was stopped by it */
const AWAITED = 0.5;

export interface Mended {
  l: Layout;
  plan: Plan;
  /** kinds that got another place or count, and kinds that were left out */
  moved: TwinKind[];
  left: TwinKind[];
}

/**
 * Every kind on the board asks something of the player, or is gone; null when that does not go with `fits` (the caller's
 * word on how hard the level is) before `out()` says the time is over. `lesson`: the kind this level or the one before it shows
 * first; it has to stay, and other kinds that do nothing go rather than make the lesson harder.
 */
export function mend(from: Layout, n: number, seed: number, fits: (l: Layout, plan: Plan) => boolean, out: () => boolean, lesson: TwinKind | '' = '', tries = 120): Mended | null {
  let l = copy(from);
  const moved = new Set<TwinKind>();
  const left = new Set<TwinKind>();
  const rng = new Rng(seed);
  const no = (s: string): null => {
    if (process.env.VERBOSE) console.log(`    mend ${n}: ${s}`);
    return null;
  };
  // moving one may take the point away from another: a few rounds
  for (let round = 0; round < 4; round++) {
    const bad = silent(l, n, 30);
    if (!bad.length) {
      const plan = planFrom(Game.from(l));
      if (plan && lesson && !fits(l, plan)) return no('no lesson');
      return plan ? { l, plan, moved: Array.from(moved).filter((k) => !left.has(k)), left: Array.from(left) } : null;
    }
    // in a lesson the others go first, then the new piece finds its place on what is left
    if (lesson) bad.sort((a, b) => Number(a === lesson) - Number(b === lesson));
    for (const kind of bad) {
      if (!has(l, kind) || asks(l, n, kind, 15)) continue;
      if (!PLACED.includes(kind)) return no(`the ${kind} asks nothing`);
      let done = false;
      for (let k = 0; k < tries && !done && !out() && (!lesson || kind === lesson); k++) {
        const next = again(l, kind, rng);
        if (!next) continue;
        const g = Game.from(next);
        const plan = planFrom(g);
        if (!plan || !asks(next, n, kind, 15) || (kind === 'cage' && opening(g, kind, n, 10).free > AWAITED) || !fits(next, plan) || look(g, plan).some((m) => !m.seen)) continue;
        l = next;
        moved.add(kind);
        done = true;
      }
      if (done) continue;
      if (kind === lesson) return no(`no place for the ${kind} of the lesson`);
      const next = without(l, kind);
      const plan = planFrom(Game.from(next));
      if (!plan) return no(`no way through without the ${kind}`);
      if (!lesson && !fits(next, plan)) return no(`another level without the ${kind}`);
      l = next;
      left.add(kind);
    }
    if (out()) return no('time');
  }
  return no('one takes the point away from the other');
}
