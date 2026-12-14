/**
 * Every piece does its job (boards/tapout/README.md "Every piece matters", owner 2026-12-14: a large animal at the edge
 * that leaves with one tap is no obstacle at all):
 *  - a large unit, bomb, timer, turner, clearer or train leader cannot leave with the very first tap;
 *  - a large unit is, at the start, the first thing in front of at least one other unit;
 *  - a duck, a patrol and the mud are, at some point while the level is played the reference way, the first thing in
 *    front of a unit still on the board (a duck also passes pruneBlocks);
 *  - a cage holds at least one unit.
 * The level tools use the parts on their own while they place pieces; checkLevel runs `idle()` on every file.
 */
import { BoardUnit } from './board';
import { Layout } from './layout';
import { Game } from './rules';

/** roles (and the large size) that must not be able to leave with the first tap */
export function mustWait(u: BoardUnit): boolean {
  return u.size === 'large' || u.role === 'bomb' || u.role === 'timer' || u.role === 'turner' || u.role === 'clearer' || u.role === 'leader';
}

/** units that can leave with the very first tap */
export function quickOut(l: Layout): Set<number> {
  const g = Game.from(l);
  const out = new Set<number>();
  l.units.forEach((_, i) => {
    if (g.canExit(i)) out.add(i);
  });
  return out;
}

/** units that are, at the start, the first thing in front of some other tappable unit */
export function blockingAtStart(l: Layout): Set<number> {
  const g = Game.from(l);
  const out = new Set<number>();
  l.units.forEach((_, j) => {
    if (g.refusal(j)) return;
    const r = g.reach(j);
    if (r.hit >= 0 && r.hit !== j) out.add(r.hit);
  });
  return out;
}

/**
 * cell → tappable units whose straight run passes it before they hit anything (or leave), at the start: something put
 * on such a cell is at once the first thing in front of those units
 */
export function openAhead(l: Layout): Map<number, number[]> {
  const g = Game.from(l);
  const out = new Map<number, number[]>();
  l.units.forEach((_, j) => {
    if (g.refusal(j)) return;
    const r = g.reach(j);
    for (let s = 0; s < r.steps; s++) {
      for (const c of front(g, j, s)) {
        const a = out.get(c);
        if (a) a.push(j);
        else out.set(c, [j]);
      }
    }
  });
  return out;
}

/** a countdown, bomb or large unit needs at least this many aimed taps to get out (or a bump): it sits inside */
export const INSIDE = 3;

/**
 * Whether a piece at x, y (w × h) lies on or outside the rim of the herd: the frame round all units. Countdowns, bombs,
 * large units, ducks, mud, sleepers, tied units and train leaders stay off it (owner 2026-12-14: "obstacles, small ones too, must sit inside; on the
 * outside they are out at once"; a piece on the outer ring looks outside even when it takes taps to get out).
 */
export function onRim(l: Pick<Layout, 'units'>, x: number, y: number, w = 1, h = 1): boolean {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const u of l.units) {
    if (u.role === 'patrol') continue;
    x0 = Math.min(x0, u.x);
    y0 = Math.min(y0, u.y);
    x1 = Math.max(x1, u.x + u.w - 1);
    y1 = Math.max(y1, u.y + u.h - 1);
  }
  return x <= x0 || y <= y0 || x + w - 1 >= x1 || y + h - 1 >= y1;
}

/**
 * How many taps a player needs to get unit i out when aiming only at it, without a single bump: tap what stands first
 * in its way if that can leave, else free that one the same way, and so on (a duck in the way: free its line). Chain
 * run-outs and trains count as one tap, as in the game. Infinity when it can't be done without a bump (or it is caged,
 * asleep, behind mud): the piece sits deep in the puzzle. Owner 2026-12-14: a large animal that is out after two taps
 * "has no meaning".
 */
export function aimedTaps(l: Layout, i: number): number {
  const g = Game.from(l);
  let taps = 0;
  const busy = new Set<string>();
  const lead = (j: number): number => (g.units[j].role === 'follower' ? g.trains[g.units[j].train][0] : j);
  const firstIn = (x: number, y: number, d: number): { unit: number; block: number } | null => {
    for (let cx = x + dx(d), cy = y + dy(d); cx >= 0 && cy >= 0 && cx < g.cols && cy < g.rows; cx += dx(d), cy += dy(d)) {
      const c = cy * g.cols + cx;
      const v = g.grid[c];
      if (v > 0) return { unit: lead(v - 1), block: -1 };
      if (v < 0) return { unit: -1, block: -v - 1 };
      if (g.hazard[c] !== 0 || g.cageAt[c] !== 0) return { unit: -1, block: -1 };
    }
    return null;
  };
  const clearBlock = (k: number): boolean => {
    const key = `b${k}`;
    if (busy.has(key)) return false;
    busy.add(key);
    for (let guard = 0; guard < 200 && !g.blocks[k].gone && g.status === 'play'; guard++) {
      const b = g.blocks[k];
      const f = firstIn(b.x, b.y, b.dir);
      if (!f) break; // free line: it leaves after the next tap anyway
      if (f.unit >= 0 ? !out(f.unit) : f.block >= 0 ? !clearBlock(f.block) : true) break;
    }
    busy.delete(key);
    return g.blocks[k].gone || firstIn(g.blocks[k].x, g.blocks[k].y, g.blocks[k].dir) === null;
  };
  const out = (j: number): boolean => {
    const key = `u${j}`;
    if (busy.has(key)) return false;
    busy.add(key);
    for (let guard = 0; guard < 200 && !g.units[j].gone && g.status === 'play'; guard++) {
      if (g.refusal(j)) break;
      const r = g.reach(j);
      if (r.out) {
        g.tap(j);
        g.elapse(2);
        taps++;
        continue;
      }
      if (r.hit >= 0 ? !out(lead(r.hit)) : r.block >= 0 ? !clearBlock(r.block) : true) break;
      if (r.block >= 0 && !g.blocks[r.block].gone) {
        // its line is free now: the block leaves with the next tap; that tap is the aimed one
        const before = g.taps;
        g.tap(j);
        g.elapse(2);
        if (g.taps > before) taps++;
      }
    }
    busy.delete(key);
    return g.units[j].gone;
  };
  return out(lead(i)) ? taps : Infinity;
}

/** a large unit doing its job: blocked at the start and in somebody's way at the start */
export function largeWorks(l: Layout, i: number): boolean {
  return !quickOut(l).has(i) && blockingAtStart(l).has(i);
}

export interface Stoppers {
  units: Set<number>;
  blocks: Set<number>;
  mud: boolean;
}

/** what stands first in front of a unit (or a duck) still on the board, before each tap of `taps` and at the start */
export function stoppers(l: Layout, taps: number[]): Stoppers {
  const g = Game.from(l);
  const s: Stoppers = { units: new Set(), blocks: new Set(), mud: false };
  const look = (): void => {
    g.units.forEach((u, j) => {
      if (u.gone || u.role === 'patrol' || u.role === 'follower') return;
      const r = g.reach(j);
      if (r.out) return;
      if (r.hit >= 0 && r.hit !== j) s.units.add(r.hit);
      else if (r.block >= 0) s.blocks.add(r.block);
      else if (front(g, j, r.steps).some((c) => g.hazard[c] !== 0)) s.mud = true;
    });
    // a duck waiting behind another duck
    g.blocks.forEach((b) => {
      if (b.gone) return;
      for (let x = b.x + dx(b.dir), y = b.y + dy(b.dir); x >= 0 && y >= 0 && x < g.cols && y < g.rows; x += dx(b.dir), y += dy(b.dir)) {
        const v = g.grid[y * g.cols + x];
        if (v < 0) s.blocks.add(-v - 1);
        if (v !== 0 || g.hazard[y * g.cols + x] !== 0 || g.cageAt[y * g.cols + x] !== 0) break;
      }
    });
  };
  look();
  for (const i of taps) {
    if (g.status !== 'play') break;
    g.tap(i);
    g.elapse(2);
    look();
  }
  return s;
}

const dx = (d: number): number => (d === 1 ? 1 : d === 3 ? -1 : 0);
const dy = (d: number): number => (d === 2 ? 1 : d === 0 ? -1 : 0);

/** the cells just in front of unit j after it has gone `steps` cells */
function front(g: Game, j: number, steps: number): number[] {
  const u = g.units[j];
  const d = u.dir;
  const out: number[] = [];
  if (d === 1 || d === 3) {
    const x = d === 1 ? u.x + u.w + steps : u.x - 1 - steps;
    for (let k = 0; k < u.h; k++) out.push((u.y + k) * g.cols + x);
  } else {
    const y = d === 2 ? u.y + u.h + steps : u.y - 1 - steps;
    for (let k = 0; k < u.w; k++) out.push(y * g.cols + u.x + k);
  }
  return out;
}

/** every piece that does not do its job, as messages (empty: all fine) */
export function idle(l: Layout, taps: number[]): string[] {
  const bad: string[] = [];
  const quick = quickOut(l);
  const atStart = blockingAtStart(l);
  l.units.forEach((u, i) => {
    if (mustWait(u) && quick.has(i)) bad.push(`unit ${i} (${u.size === 'large' ? 'large' : u.role}) leaves with the first tap`);
    if (u.size === 'large' && !atStart.has(i)) bad.push(`unit ${i} (large) stands in nobody's way at the start`);
  });
  const s = stoppers(l, taps);
  l.obstacles.forEach((_, k) => {
    if (!s.blocks.has(k)) bad.push(`block ${k} never stops anybody`);
  });
  l.units.forEach((u, i) => {
    if (u.role === 'patrol' && !s.units.has(i)) bad.push(`unit ${i} (patrol) never stops anybody`);
  });
  if (l.overlays.some((o) => o.type === 'hazard') && !s.mud) bad.push('the mud never stops anybody');
  l.overlays.forEach((o, k) => {
    if (o.type !== 'cage') return;
    const inside = l.units.some((u) => u.x >= o.x && u.y >= o.y && u.x + u.w <= o.x + o.w && u.y + u.h <= o.y + o.h);
    if (!inside) bad.push(`overlay ${k} (cage) holds nobody`);
  });
  return bad;
}
