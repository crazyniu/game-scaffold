/**
 * Making version-2 layouts from the source layouts (boards/tapout/source, `littlejoy-board/1`): convert the roles,
 * cut out a window, flip. Positions never change other than by the flip; pieces outside a window are dropped whole.
 */
import { BoardObstacle, BoardOverlay, BoardUnit, DIRS, dirOf, Facing } from './board';

export interface Layout {
  cols: number;
  rows: number;
  units: BoardUnit[];
  obstacles: BoardObstacle[];
  overlays: BoardOverlay[];
}

/** roles that belong to the layout (they need their own pieces or overlays); every other role is set per level */
export const LAYOUT_ROLES = new Set(['clearer', 'patrol', 'leader', 'follower']);

/** Version 1 → version 2: tethered / slow / bomb / timer / sleeper / turner become plain, popups go */
export function fromSource(src: { cols: number; rows: number; units: BoardUnit[]; obstacles: { type: string }[]; overlays: BoardOverlay[] }): Layout {
  return {
    cols: src.cols,
    rows: src.rows,
    units: src.units.map((u) => {
      const v: BoardUnit = { size: u.size, role: LAYOUT_ROLES.has(u.role) ? u.role : 'plain', x: u.x, y: u.y, w: u.w, h: u.h, facing: u.facing };
      if (u.train !== undefined) v.train = u.train;
      if (u.path) v.path = u.path.map((p) => [p[0], p[1]]);
      return v;
    }),
    obstacles: src.obstacles.filter((o): o is BoardObstacle => o.type === 'block').map((o) => ({ ...o })),
    overlays: src.overlays.map((o) => ({ ...o })),
  };
}

function inside(r: { x: number; y: number; w: number; h: number }, win: number[]): boolean {
  const [x0, y0, x1, y1] = win;
  return r.x >= x0 && r.y >= y0 && r.x + r.w - 1 <= x1 && r.y + r.h - 1 <= y1;
}

/**
 * Keep only what lies wholly inside the window [x0, y0, x1, y1] (inclusive); the board keeps its size.
 * A train, cage or hazard group is kept only whole; a patrol only with its whole road; a clearer without a hazard
 * left in its lane becomes plain.
 */
export function cut(l: Layout, win: number[]): Layout {
  const roadIn = (u: BoardUnit): boolean => inside(u, win) && (u.path ?? []).every(([x, y]) => inside({ x, y, w: 1, h: 1 }, win));
  const trainsOut = new Set<number>();
  for (const u of l.units) if (u.train !== undefined && !inside(u, win)) trainsOut.add(u.train);
  const cages = l.overlays.filter((o) => o.type === 'cage');
  const cageOk = (o: BoardOverlay): boolean => inside(o, win);
  const inCage = (u: BoardUnit): BoardOverlay | undefined => cages.find((c) => inside(u, [c.x, c.y, c.x + c.w - 1, c.y + c.h - 1]));
  const units = l.units.filter((u) => {
    if (u.role === 'patrol') return roadIn(u);
    if (u.train !== undefined && trainsOut.has(u.train)) return false;
    const c = inCage(u);
    if (c && !cageOk(c)) return false;
    return inside(u, win);
  });
  const out: Layout = {
    cols: l.cols,
    rows: l.rows,
    units: units.map((u) => ({ ...u })),
    obstacles: l.obstacles.filter((o) => inside(o, win)).map((o) => ({ ...o })),
    overlays: l.overlays.filter((o) => inside(o, win)).map((o) => ({ ...o })),
  };
  return tidy(out);
}

/** a clearer with no hazard in its lane is plain; a cage with nobody inside goes */
export function tidy(l: Layout): Layout {
  const hz = new Set(l.overlays.filter((o) => o.type === 'hazard').map((o) => o.y * l.cols + o.x));
  for (const u of l.units) {
    if (u.role !== 'clearer') continue;
    if (!laneCells(l, u).some((c) => hz.has(c))) u.role = 'plain';
  }
  l.overlays = l.overlays.filter((o) => o.type !== 'cage' || l.units.some((u) => inside(u, [o.x, o.y, o.x + o.w - 1, o.y + o.h - 1])));
  return l;
}

/** every cell from the unit's front to the edge */
export function laneCells(l: { cols: number; rows: number }, u: { x: number; y: number; w: number; h: number; facing: Facing }): number[] {
  const d = dirOf(u.facing);
  const out: number[] = [];
  if (d === 1 || d === 3) {
    for (let x = d === 1 ? u.x + u.w : u.x - 1; x >= 0 && x < l.cols; x += d === 1 ? 1 : -1) for (let y = u.y; y < u.y + u.h; y++) out.push(y * l.cols + x);
  } else {
    for (let y = d === 2 ? u.y + u.h : u.y - 1; y >= 0 && y < l.rows; y += d === 2 ? 1 : -1) for (let x = u.x; x < u.x + u.w; x++) out.push(y * l.cols + x);
  }
  return out;
}

/** mirror left↔right (x), top↔bottom (y) or both (xy) */
export function flip(l: Layout, how: string): Layout {
  const fx = how.includes('x');
  const fy = how.includes('y');
  const face = (f: Facing): Facing => {
    const d = dirOf(f);
    if (fx && (d === 1 || d === 3)) return DIRS[4 - d];
    if (fy && (d === 0 || d === 2)) return DIRS[2 - d];
    return f;
  };
  const mx = (x: number, w: number): number => (fx ? l.cols - x - w : x);
  const my = (y: number, h: number): number => (fy ? l.rows - y - h : y);
  return {
    cols: l.cols,
    rows: l.rows,
    units: l.units.map((u) => {
      const v: BoardUnit = { ...u, x: mx(u.x, u.w), y: my(u.y, u.h), facing: face(u.facing) };
      if (u.path) v.path = u.path.map(([x, y]) => [mx(x, 1), my(y, 1)]);
      return v;
    }),
    obstacles: l.obstacles.map((o) => ({ ...o, x: mx(o.x, o.w), y: my(o.y, o.h), facing: face(o.facing) })),
    overlays: l.overlays.map((o) => ({ ...o, x: mx(o.x, o.w), y: my(o.y, o.h) })),
  };
}

/**
 * Take out blocks that cannot matter (README "Every piece matters"): in no unit's lane, line free from the start, or
 * waiting only for units that can leave with the very first tap. Repeats until nothing changes.
 */
export function pruneBlocks(l: Layout): Layout {
  for (let changed = true; changed; ) {
    changed = false;
    const occ = new Map<number, number>();
    l.units.forEach((u, i) => {
      for (let y = u.y; y < u.y + u.h; y++) for (let x = u.x; x < u.x + u.w; x++) occ.set(y * l.cols + x, i);
    });
    const blockAt = new Set(l.obstacles.map((o) => o.y * l.cols + o.x));
    const walls = new Set<number>(blockAt);
    for (const o of l.overlays) for (let y = o.y; y < o.y + o.h; y++) for (let x = o.x; x < o.x + o.w; x++) walls.add(y * l.cols + x);
    const lanes = new Set<number>();
    for (const u of l.units) if (u.role !== 'patrol' && u.role !== 'follower') for (const c of laneCells(l, u)) lanes.add(c);
    const freeAtStart = (i: number): boolean => {
      const u = l.units[i];
      if (u.role === 'patrol' || u.role === 'follower') return false;
      return laneCells(l, u).every((c) => !occ.has(c) && !walls.has(c));
    };
    const keep = l.obstacles.filter((o) => {
      const c0 = o.y * l.cols + o.x;
      if (!lanes.has(c0)) return false;
      const line = laneCells(l, o).filter((c) => occ.has(c) || walls.has(c));
      if (line.length === 0) return false;
      const onlyQuick = line.every((c) => occ.has(c) && freeAtStart(occ.get(c) ?? -1));
      return !onlyQuick;
    });
    if (keep.length !== l.obstacles.length) {
      l.obstacles = keep;
      changed = true;
    }
  }
  return l;
}

/** move everything by dx, dy (a cut-out window is centred on the board this way; nothing blocks anything differently) */
export function shift(l: Layout, dx: number, dy: number): Layout {
  return {
    cols: l.cols,
    rows: l.rows,
    units: l.units.map((u) => {
      const v: BoardUnit = { ...u, x: u.x + dx, y: u.y + dy };
      if (u.path) v.path = u.path.map(([x, y]) => [x + dx, y + dy]);
      return v;
    }),
    obstacles: l.obstacles.map((o) => ({ ...o, x: o.x + dx, y: o.y + dy })),
    overlays: l.overlays.map((o) => ({ ...o, x: o.x + dx, y: o.y + dy })),
  };
}

/** the smallest box around every piece: [x0, y0, x1, y1] */
export function bounds(l: Layout): number[] {
  const all = [...l.units, ...l.obstacles, ...l.overlays];
  if (all.length === 0) return [0, 0, l.cols - 1, l.rows - 1];
  return [Math.min(...all.map((p) => p.x)), Math.min(...all.map((p) => p.y)), Math.max(...all.map((p) => p.x + p.w - 1)), Math.max(...all.map((p) => p.y + p.h - 1))];
}

/** centre the pieces on the board */
export function centre(l: Layout): Layout {
  const [x0, y0, x1, y1] = bounds(l);
  return shift(l, Math.floor((l.cols - (x1 - x0 + 1)) / 2) - x0, Math.floor((l.rows - (y1 - y0 + 1)) / 2) - y0);
}
