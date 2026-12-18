// Shelf gameplay: data of a level and of its parameters (boards/shelf/README.md). Pure data; the rules are in rules.ts,
// level making in level.ts, the measuring robot in bot.ts.

export type LevelKind = 'normal' | 'hard' | 'boss';

/** No item / no order */
export const NONE = -1;

/** One level (boards/shelf/levels/level_XXXX.json) */
interface ShelfFeatures {
  /** Two faces share the tray. Cell indices on B start at rows * cols. */
  sides?: 2;
  /** Cell where the optional starting rocket sits. */
  rocket?: number;
  /** Orders needed to fire a single Magic Box. */
  magic?: number;
  /** Adjacent ice thaws together on this face. */
  chainIce?: true;
}

export interface ShelfLevel extends ShelfFeatures {
  id: number;
  kind: LevelKind;
  cols: number;
  rows: number;
  /**
   * One entry per cell, row by row from the top left. `null` = no cell there (a gap in the shelf).
   * A cell is its stack of item kinds, the front one first.
   */
  cells: (number[] | null)[];
  /** Cells that start covered (indices into `cells`); not given = none */
  cover?: number[];
  /** Visible but locked until a neighbouring item leaves. */
  frost?: number[];
  /** Cells with a mystery marker while another item is behind the front one. */
  mystery?: number[];
  /** The orders in the order they arrive (item kind of each). `orders.length * need` items are on the shelf */
  orders: number[];
  /** Item set: kind k is drawn as `items/<set>/<k>` */
  set: string;
  /** How many kinds of the set this level uses */
  kinds: number;
  /** Columns after which every shelf board is cut; not given = whole rows */
  cuts?: number[];
  /** Reference solution: the cells to tap, in order. Replaying it wins without ever filling the tray */
  ref: number[];
}

/** Numbers every level shares (curriculum.json `rules`) */
export interface ShelfRules {
  /** Orders shown at once */
  boxes: number;
  /** Items one order takes */
  need: number;
  /** Tray slots; the level is lost when the last one fills */
  tray: number;
  /** Optional video-earned slots per run. Legacy levels play with only the base tray. */
  trayVideos?: 0 | 1 | 2;
}

/**
 * Parameters a level is made from (curriculum.json `fixed`).
 * Map rows of face A followed by B. o open, x wrapped, f icy, ? mystery stack, . gap.
 * Not given = a full `cols` x `rows` shelf with nothing covered.
 */
export interface LevelParams extends ShelfFeatures {
  id: number;
  kind?: LevelKind;
  cols: number;
  rows: number;
  map?: string[];
  /** Prefer a short run on one face before switching the reference route to the other. */
  sideRun?: number;
  /**
   * Items per cell: one number for every cell, or one per row, or per row one per board (boards are the parts of a
   * row between `cuts`)
   */
  depth: number | (number | number[])[];
  cuts?: number[];
  set: string;
  kinds: number;
  /**
   * How much of the tray the reference solution uses: `rate` = chance that a step of it sends an item to the tray,
   * `peak` = most tray slots it holds at once. Not given = it never uses the tray
   */
  dig?: { rate: number; peak: number };
  /** Explicit seed of a playtested deal. Omit for a fresh candidate search. */
  seed?: number;
  /** Robot pass rate wanted, [low, high] in 0..1 (bot.ts); closest to the midpoint wins. Tutorial levels only */
  pass?: [number, number];
  /** Difficulty tier, an index into curriculum.json `tiers` (boards/shelf/README.md "Difficulty"). Not given = a tutorial level */
  tier?: number;
  /** Tight decisions wanted, [low, high], inside the tier's band; `shelf-build pick` finds a deal that has them */
  tight?: [number, number];
  /** What the solver measured on the picked deal (written by `shelf-build pick` / `shelf-build measure`, checked by the tests) */
  got?: Measured;
}

/** The solver's numbers of one deal (solve.ts `measure`) and the deal they belong to */
export interface Measured {
  /** Times the best route has to put an item on the tray */
  parks: number;
  /** Of those, the decisions where at most a third of the choices still win */
  tight: number;
  /** Of those, the decisions with one winning choice */
  forced: number;
  /** Checksum of the dealt shelf and orders, so a stale measure is noticed */
  sum: string;
}

/** Orthogonal neighbours stay on their own face, even at the seam between A and B. */
export function neighbours(cols: number, rows: number, cell: number): number[] {
  const r = Math.floor(cell / cols) % rows;
  const c = cell % cols;
  const out: number[] = [];
  if (r > 0) out.push(cell - cols);
  if (c > 0) out.push(cell - 1);
  if (c < cols - 1) out.push(cell + 1);
  if (r < rows - 1) out.push(cell + cols);
  return out;
}

/** How levels are picked among candidates (curriculum.json `pick`) */
export interface PickConfig {
  /** Candidates tried per level */
  tries: number;
  /** Robot games per candidate */
  games: number;
  /** Chance per step that the robot taps at random */
  slip: number;
  /** Offline difficulty model only. Chance to look one item ahead during a run. */
  peek: number;
}

/** curriculum.json */
export interface ShelfLevelsConfig {
  /** Version of the board's rules and level format (boards/shelf/README.md "Versions") */
  format?: string;
  /** Levels that have a level file */
  total: number;
  rules: ShelfRules;
  pick: PickConfig;
  /** Parameters level by level */
  fixed: LevelParams[];
  /** Estimated seconds per tap and cap per level kind, for the pace check */
  pace: { tapSec: number; normal: number; hard: number; boss: number };
  /**
   * The difficulty tiers, easiest first (boards/shelf/README.md "Difficulty"): the band of tight decisions a level of the tier has.
   * Tier 0 is the tutorial. The ruler is the solver (solve.ts), never a robot's win rate
   */
  tiers: { name: string; tight: [number, number] }[];
  /** Levels that bring in a mechanic or a booster; they sit at the low end of their tier */
  intro: number[];
  /**
   * Levels after `to` are not dealt again: each is a board of `from`-`to` in turn, flipped, drawn with another item
   * set of `sets` and with the pictures dealt round (level.ts copyPlan; boards/shelf/README.md "Copies"). The easy
   * levels before `from` are never copied. Not given = every level has its own parameters in `fixed`
   */
  copies?: { from: number; to: number; sets: string[] };
}

/** The boards of a row: [first column, last column] of each run of cells, cut at `cuts` and at gaps */
export function boardsOf(cols: number, rowCells: readonly boolean[], cuts: readonly number[] = []): [number, number][] {
  const out: [number, number][] = [];
  let start = -1;
  for (let c = 0; c < cols; c++) {
    if (!rowCells[c]) {
      start = -1;
      continue;
    }
    if (start < 0) start = c;
    if (c === cols - 1 || !rowCells[c + 1] || cuts.indexOf(c) >= 0) {
      out.push([start, c]);
      start = -1;
    }
  }
  return out;
}

export function levelFileName(id: number): string {
  return `level_${String(id).padStart(4, '0')}`;
}
