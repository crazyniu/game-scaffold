/**
 * Tap-Out board (format `littlejoy-board/2`): the level file every "tap a piece, it moves straight out" game shares.
 * Rules: boards/tapout/README.md. This file is only the data shape and small helpers; the rules are in rules.ts.
 */

export const FORMAT = 'littlejoy-board/2';

export type Facing = 'up' | 'right' | 'down' | 'left';
export type Size = 'small' | 'large' | 'tiny';
export type Role = 'plain' | 'bomb' | 'timer' | 'sleeper' | 'turner' | 'clearer' | 'patrol' | 'leader' | 'follower';
export type Tier = 'normal' | 'hard';

export interface BoardUnit {
  size: Size;
  role: Role;
  x: number;
  y: number;
  w: number;
  h: number;
  facing: Facing;
  /** bomb: bumps it takes before it explodes (1–3) */
  bumps?: number;
  /** timer: seconds from the first tap */
  seconds?: number;
  /** leader / follower: train number */
  train?: number;
  /** patrol: the far end of its straight road, as [x, y] of its front cell */
  path?: number[][];
}

export interface BoardObstacle {
  type: 'block';
  x: number;
  y: number;
  w: number;
  h: number;
  facing: Facing;
}

export interface BoardOverlay {
  type: 'hazard' | 'cage';
  x: number;
  y: number;
  w: number;
  h: number;
  /** cage: outs needed before it opens */
  durability?: number;
}

/** Measured by tools/tapout (metrics.ts); grade 1 (easiest) … 10 */
export interface Difficulty {
  grade: number;
  score: number;
  /** taps in the reference solution */
  taps: number;
  /** bumps the reference solution needs */
  bumps: number;
  /** rounds of a peel: each round every piece that can leave leaves; a round with none needs a bump from the solver */
  depth: number;
  /** average number of pieces that can leave right now, before each tap of the solution */
  choice: number;
  /** share of casual playthroughs that lose (bomb, timer) or lock themselves */
  trap: number;
}

export interface BoardLevel {
  format: typeof FORMAT;
  level: number;
  cols: number;
  rows: number;
  tier: Tier;
  /** the mechanic this level shows for the first time (or `tap`, `bump` for the first lessons) */
  teaches?: string;
  /** the mechanics on this level (duck, large, timer, bomb, patrol, sleeper, mud, turner, train, cage) */
  has?: string[];
  difficulty: Difficulty;
  /** reference solution (unit indices, in order) */
  solution: number[];
  /** where the layout came from */
  source?: { set: string; level: number; flip?: string; cut?: number[] };
  units: BoardUnit[];
  obstacles: BoardObstacle[];
  overlays: BoardOverlay[];
}

/** 0 up, 1 right, 2 down, 3 left */
export const DIRS: readonly Facing[] = ['up', 'right', 'down', 'left'];
export const DX = [0, 1, 0, -1];
export const DY = [-1, 0, 1, 0];

export function dirOf(f: string): number {
  const d = DIRS.indexOf(f as Facing);
  if (d < 0) throw new Error(`bad facing ${f}`);
  return d;
}

/** Footprint of a size facing d: small 1 × 2, large 2 × 3, tiny 1 × 1 (long side along the facing) */
export function footprint(size: Size, d: number): { w: number; h: number } {
  const [a, b] = size === 'large' ? [2, 3] : size === 'small' ? [1, 2] : [1, 1];
  return d % 2 === 0 ? { w: a, h: b } : { w: b, h: a };
}
