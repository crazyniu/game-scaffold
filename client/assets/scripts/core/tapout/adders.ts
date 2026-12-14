/**
 * Putting mechanics onto any layout without moving a unit (boards/tapout/README.md "Making levels"): a duck on an empty
 * cell in someone's way, mud with a clearer, a cage over units, three small units that exactly fill 2 × 3 merged into a
 * large one, a unit with room along its axis turned into a patrol, a straight line of units turned into a train. And the
 * reverse: taking out pieces of mechanics a level should not have. The level tools check every result with the solver.
 */
import { Rng } from '../rng/rng';
import { BoardObstacle, BoardUnit, DIRS, dirOf, DX, DY, Facing } from './board';
import { laneCells, Layout, pruneBlocks } from './layout';
import { aimedTaps, INSIDE, largeWorks, onRim, openAhead, quickOut } from './matters';

export type Mechanic = 'duck' | 'large' | 'timer' | 'bomb' | 'rope' | 'patrol' | 'sleeper' | 'mud' | 'turner' | 'train' | 'cage';
export const MECHANICS: readonly Mechanic[] = ['duck', 'large', 'timer', 'bomb', 'rope', 'patrol', 'sleeper', 'mud', 'turner', 'train', 'cage'];

interface Occ {
  unit: Map<number, number>;
  /** cells with a block or an overlay */
  taken: Set<number>;
}

function occ(l: Layout): Occ {
  const unit = new Map<number, number>();
  l.units.forEach((u, i) => {
    for (let y = u.y; y < u.y + u.h; y++) for (let x = u.x; x < u.x + u.w; x++) unit.set(y * l.cols + x, i);
  });
  const taken = new Set<number>();
  for (const o of l.obstacles) taken.add(o.y * l.cols + o.x);
  for (const o of l.overlays) for (let y = o.y; y < o.y + o.h; y++) for (let x = o.x; x < o.x + o.w; x++) taken.add(y * l.cols + x);
  // a patrol's road is kept clear
  for (const u of l.units) {
    if (u.role !== 'patrol' || !u.path) continue;
    const [[ax, ay], [bx, by]] = [u.path[0], u.path[u.path.length - 1]];
    for (let y = Math.min(ay, by); y <= Math.max(ay, by); y++) for (let x = Math.min(ax, bx); x <= Math.max(ax, bx); x++) taken.add(y * l.cols + x);
  }
  return { unit, taken };
}

const empty = (o: Occ, c: number): boolean => !o.unit.has(c) && !o.taken.has(c);

/** cell → units whose lane runs through it */
function laneOwners(l: Layout): Map<number, number[]> {
  const out = new Map<number, number[]>();
  l.units.forEach((u, i) => {
    if (u.role === 'patrol' || u.role === 'follower') return;
    for (const c of laneCells(l, u)) {
      const a = out.get(c);
      if (a) a.push(i);
      else out.set(c, [i]);
    }
  });
  return out;
}

function shuffled<T>(rng: Rng, arr: T[]): T[] {
  const a = arr.slice();
  rng.shuffle(a);
  return a;
}

function caged(l: Layout, u: BoardUnit): boolean {
  return l.overlays.some((o) => o.type === 'cage' && u.x >= o.x && u.y >= o.y && u.x + u.w <= o.x + o.w && u.y + u.h <= o.y + o.h);
}

/** plain small units outside cages: the ones a mechanic may be put on */
function plainSmall(l: Layout): number[] {
  const out: number[] = [];
  l.units.forEach((u, i) => {
    if (u.size === 'small' && u.role === 'plain' && !caged(l, u)) out.push(i);
  });
  return out;
}

/**
 * k ducks on empty cells right in front of some unit (the first thing it would run into), each with a heading whose
 * line is not free and faces nothing head-on
 */
export function addDucks(l: Layout, k: number, rng: Rng): number {
  let placed = 0;
  const o = occ(l);
  // one at a time: a duck changes what is right in front of whom
  for (let more = true; more && placed < k; ) {
    more = false;
    for (const c of shuffled(rng, Array.from(openAhead(l).keys()))) {
      if (!empty(o, c)) continue;
      const x = c % l.cols;
      const y = Math.floor(c / l.cols);
      if (onRim(l, x, y)) continue;
      // not right next to another duck: ducks in a heap read as one thing
      if (l.obstacles.some((b) => Math.abs(b.x - x) + Math.abs(b.y - y) <= 1)) continue;
      const nb = duckAt(l, o, c, rng);
      if (!nb) continue;
      l.obstacles.push(nb);
      o.taken.add(c);
      placed++;
      more = true;
      break;
    }
  }
  return placed;
}

/** a duck on cell c with a heading whose line is not free, facing nothing head-on, that pruneBlocks keeps; or null */
function duckAt(l: Layout, o: Occ, c: number, rng: Rng): BoardObstacle | null {
  const x = c % l.cols;
  const y = Math.floor(c / l.cols);
  for (const f of shuffled(rng, DIRS.slice())) {
    const line = laneCells(l, { x, y, w: 1, h: 1, facing: f });
    if (line.every((d) => empty(o, d))) continue;
    const headOn = line.some((d) => {
      const j = o.unit.get(d);
      return j !== undefined && l.units[j].role !== 'patrol' && laneCells(l, l.units[j]).includes(c);
    });
    if (headOn) continue;
    const nb: BoardObstacle = { type: 'block', x, y, w: 1, h: 1, facing: f };
    const test: Layout = { ...l, obstacles: l.obstacles.concat([nb]) };
    pruneBlocks(test);
    if (test.obstacles.length === l.obstacles.length + 1) return nb;
  }
  return null;
}

/**
 * mud: one patch of `cells` empty cells in a row in one unit's lane, at least one of them right in front of somebody
 * else; that unit becomes the clearer, and it must not be able to leave with the first tap (else one tap wipes the mud
 * and it was never there)
 */
export function addMud(l: Layout, cells: number, rng: Rng): boolean {
  const owners = laneOwners(l);
  const ahead = openAhead(l);
  const o = occ(l);
  const quick = quickOut(l);
  for (const i of shuffled(rng, plainSmall(l))) {
    if (quick.has(i)) continue;
    // one patch: `cells` empty cells one after the other along the lane (a 1-wide lane: one cell per step), crossed by
    // somebody else's lane, at least one of them right in front of somebody
    const lane = laneCells(l, l.units[i]);
    const runs: number[][] = [];
    for (let k = 0; k + cells <= lane.length; k++) {
      const run = lane.slice(k, k + cells);
      if (!run.every((c) => empty(o, c) && !onRim(l, c % l.cols, Math.floor(c / l.cols)))) continue;
      if (!run.some((c) => (owners.get(c) ?? []).some((j) => j !== i))) continue;
      if (!run.some((c) => (ahead.get(c) ?? []).some((j) => j !== i))) continue;
      runs.push(run);
    }
    if (runs.length === 0) continue;
    const pick = rng.pick(runs);
    for (const c of pick) l.overlays.push({ type: 'hazard', x: c % l.cols, y: Math.floor(c / l.cols), w: 1, h: 1 });
    l.units[i].role = 'clearer';
    return true;
  }
  return false;
}

/** a cage over one small unit or two side by side, opening after `durability` outs */
export function addCage(l: Layout, durability: number, rng: Rng): boolean {
  const free = plainSmall(l);
  const o = occ(l);
  const cands: { x: number; y: number; w: number; h: number }[] = [];
  for (const i of free) {
    const u = l.units[i];
    if (u.y === 0 || u.x === 0) continue;
    cands.push({ x: u.x, y: u.y, w: u.w, h: u.h });
    // a partner side by side, same shape: a 2 × 2 cage
    const nx = u.w === 1 ? u.x + 1 : u.x;
    const ny = u.w === 1 ? u.y : u.y + 1;
    const j = o.unit.get(ny * l.cols + nx);
    if (j !== undefined && free.includes(j) && l.units[j].x === nx && l.units[j].y === ny && l.units[j].w === u.w) cands.push({ x: u.x, y: u.y, w: 2, h: 2 });
  }
  for (const c of shuffled(rng, cands)) {
    let clash = false;
    for (let y = c.y; y < c.y + c.h; y++) for (let x = c.x; x < c.x + c.w; x++) if (o.taken.has(y * l.cols + x)) clash = true;
    if (clash) continue;
    l.overlays.push({ type: 'cage', ...c, durability });
    return true;
  }
  return false;
}

/** three small plain units that exactly fill a 2 × 3 (or 3 × 2) box become one large unit */
export function makeLarge(l: Layout, rng: Rng): boolean {
  const o = occ(l);
  const free = new Set(plainSmall(l));
  const spots: { x: number; y: number; w: number; h: number; parts: number[] }[] = [];
  for (const [w, h] of [[2, 3], [3, 2]]) {
    for (let y = 0; y + h <= l.rows; y++) {
      for (let x = 0; x + w <= l.cols; x++) {
        const parts = new Set<number>();
        let ok = true;
        for (let yy = y; yy < y + h && ok; yy++) {
          for (let xx = x; xx < x + w && ok; xx++) {
            const j = o.unit.get(yy * l.cols + xx);
            if (j === undefined || !free.has(j)) ok = false;
            else parts.add(j);
          }
        }
        if (!ok || parts.size !== 3) continue;
        const ids = Array.from(parts);
        if (!ids.every((j) => l.units[j].x >= x && l.units[j].y >= y && l.units[j].x + l.units[j].w <= x + w && l.units[j].y + l.units[j].h <= y + h)) continue;
        spots.push({ x, y, w, h, parts: ids });
      }
    }
  }
  // a spot where the large unit is blocked at the start and stands right in front of somebody: not at the edge facing
  // out, not off to the side where nobody runs into it, and inside (INSIDE aimed taps or a bump to get out)
  for (const s of shuffled(rng, spots)) {
    const axis = s.h > s.w ? [0, 2] : [1, 3];
    const votes = s.parts.map((j) => dirOf(l.units[j].facing)).filter((d) => axis.includes(d));
    for (const d of votes.length > 0 ? [votes[0], votes[0] ^ 2] : shuffled(rng, axis)) {
      const big: BoardUnit = { size: 'large', role: 'plain', x: s.x, y: s.y, w: s.w, h: s.h, facing: DIRS[d] };
      const units = l.units.filter((_, j) => !s.parts.includes(j)).concat([big]);
      if (onRim(l, s.x, s.y, s.w, s.h) || !largeWorks({ ...l, units }, units.length - 1) || aimedTaps({ ...l, units }, units.length - 1) < INSIDE) continue;
      l.units = units;
      return true;
    }
  }
  return false;
}

/** a small plain unit with at least two empty cells along its axis becomes a patrol driving there; its road crosses a lane */
export function makePatrol(l: Layout, rng: Rng): boolean {
  const o = occ(l);
  const owners = laneOwners(l);
  for (const i of shuffled(rng, plainSmall(l))) {
    const u = l.units[i];
    const d = dirOf(u.facing);
    const sideways = d % 2 === 1;
    const len = sideways ? u.w : u.h;
    const at = (p: number): number => (sideways ? u.y * l.cols + p : p * l.cols + u.x);
    let lo = sideways ? u.x : u.y;
    let hi = lo + len - 1;
    const max = (sideways ? l.cols : l.rows) - 1;
    while (lo - 1 >= 0 && empty(o, at(lo - 1))) lo--;
    while (hi + 1 <= max && empty(o, at(hi + 1))) hi++;
    if (hi - lo + 1 - len < 2) continue;
    let crosses = false;
    for (let p = lo; p <= hi; p++) if ((owners.get(at(p)) ?? []).some((j) => j !== i)) crosses = true;
    if (!crosses) continue;
    const end = (p: number): number[] => (sideways ? [p, u.y] : [u.x, p]);
    u.role = 'patrol';
    u.path = [end(lo), end(hi)];
    return true;
  }
  return false;
}

/** a straight line of 2–3 small plain units, one right behind the other with the same facing, becomes a train */
export function makeTrain(l: Layout, units: number, rng: Rng): boolean {
  const o = occ(l);
  const free = new Set(plainSmall(l));
  for (const i of shuffled(rng, Array.from(free))) {
    const run = [i];
    for (;;) {
      const last = l.units[run[run.length - 1]];
      const d = dirOf(last.facing);
      // the cell right behind its back
      const bx = d === 1 ? last.x - 1 : d === 3 ? last.x + last.w : last.x;
      const by = d === 2 ? last.y - 1 : d === 0 ? last.y + last.h : last.y;
      const j = o.unit.get(by * l.cols + bx);
      if (j === undefined || !free.has(j) || run.includes(j) || l.units[j].facing !== last.facing) break;
      const v = l.units[j];
      if ((d % 2 === 0 && v.x !== last.x) || (d % 2 === 1 && v.y !== last.y)) break;
      run.push(j);
      if (run.length >= units) break;
    }
    if (run.length < 2) continue;
    const f = l.units[i].facing;
    const d = dirOf(f);
    // the cells from the front backwards
    const cells: number[][] = [];
    for (const j of run) {
      const v = l.units[j];
      const part: number[][] = [];
      for (let y = v.y; y < v.y + v.h; y++) for (let x = v.x; x < v.x + v.w; x++) part.push([x, y]);
      part.sort((a, b) => (a[0] - b[0]) * DX[d] + (a[1] - b[1]) * DY[d]).reverse();
      cells.push(...part);
    }
    const train = Math.max(0, ...l.units.map((u) => u.train ?? 0)) + 1;
    const tiny: BoardUnit[] = cells.map(([x, y], k) => ({ size: 'tiny', role: k === 0 ? 'leader' : 'follower', x, y, w: 1, h: 1, facing: f, train }));
    const next = l.units.filter((_, j) => !run.includes(j)).concat(tiny);
    // a train that leaves with the first tap is just a long unit
    if (quickOut({ ...l, units: next }).has(next.length - tiny.length)) continue;
    l.units = next;
    return true;
  }
  return false;
}

/** what a layout already has of each layout mechanic */
export function present(l: Layout): Record<Mechanic, number> {
  const n = { duck: 0, large: 0, timer: 0, bomb: 0, rope: 0, patrol: 0, sleeper: 0, mud: 0, turner: 0, train: 0, cage: 0 };
  n.duck = l.obstacles.length;
  for (const u of l.units) {
    if (u.size === 'large') n.large++;
    if (u.role === 'patrol') n.patrol++;
    if (u.role === 'leader') n.train++;
    if (u.role === 'clearer') n.mud++;
    if (u.role === 'bomb' || (u.bumps !== undefined && (u.role === 'sleeper' || u.role === 'tied'))) n.bomb++;
    if (u.role === 'timer' || (u.seconds !== undefined && (u.role === 'sleeper' || u.role === 'tied'))) n.timer++;
    if (u.role === 'sleeper') n.sleeper++;
    if (u.role === 'tied') n.rope++;
    if (u.role === 'turner') n.turner++;
  }
  n.cage = l.overlays.filter((o) => o.type === 'cage').length;
  return n;
}

/**
 * Take out every layout mechanic not in `keep`, and extra pieces above `max`: units of a removed kind go (a patrol
 * becomes a plain unit; trains and large units are deleted), ducks, mud and cages are lifted.
 */
export function strip(l: Layout, keep: Set<Mechanic>, max: Partial<Record<Mechanic, number>>, rng: Rng): void {
  const limit = (m: Mechanic): number => (keep.has(m) ? (max[m] ?? 99) : 0);
  // ducks
  l.obstacles = shuffled(rng, l.obstacles).slice(0, limit('duck'));
  // large
  const larges = shuffled(rng, l.units.filter((u) => u.size === 'large'));
  const dropLarge = new Set(larges.slice(limit('large')));
  // patrols: extra ones drive no more
  const patrols = shuffled(rng, l.units.filter((u) => u.role === 'patrol'));
  for (const p of patrols.slice(limit('patrol'))) {
    p.role = 'plain';
    delete p.path;
  }
  // trains
  const trains = shuffled(rng, Array.from(new Set(l.units.filter((u) => u.train !== undefined).map((u) => u.train ?? 0))));
  const dropTrain = new Set(trains.slice(limit('train')));
  l.units = l.units.filter((u) => !dropLarge.has(u) && !(u.train !== undefined && dropTrain.has(u.train)));
  // mud: all or nothing
  if (limit('mud') === 0) {
    l.overlays = l.overlays.filter((o) => o.type !== 'hazard');
    for (const u of l.units) if (u.role === 'clearer') u.role = 'plain';
  }
  const cages = shuffled(rng, l.overlays.filter((o) => o.type === 'cage'));
  const dropCage = new Set(cages.slice(limit('cage')));
  l.overlays = l.overlays.filter((o) => !dropCage.has(o));
}

export function facingOf(d: number): Facing {
  return DIRS[d];
}
