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
