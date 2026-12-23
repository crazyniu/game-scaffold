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
  /** Touching ice on a face is one block with one number: whatever opens a part opens all of it. */
  chainIce?: true;
  /**
   * The cells lie as a heap (Bubble Fish), not as a grid: every other row is moved half a cell sideways and a cell's
   * neighbours are the (up to six) cells touching it. 1 = the first row is moved right, -1 = left. Not given = a grid
   */
  pile?: 1 | -1;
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
  /** Ice: the front item is visible but locked */
  frost?: number[];
  /**
   * Per ice cell of `frost`: orders to finish, counted from the start of the level, until it thaws (boards/shelf/README.md "Rules").
   * Not given = a level of rules version 4 or older, still met in a saved run: that ice breaks when a neighbour is taken
   */
  thaw?: number[];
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
 * Map rows of face A followed by B. o open, x wrapped, 1-9 ice that thaws after so many orders, ? mystery stack, . gap.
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
  /** Tight decisions wanted, [low, high], inside the tier's band; `level-pick` finds a deal that has them */
  tight?: [number, number];
  /** What the solver measured on the picked deal (written by `level-pick` / `level-measure`, checked by the tests) */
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

/**
 * The cells touching `cell`: up, left, right, down on a shelf; in a heap (`pile`) also the two that the sideways shift
 * brings into touch. They stay on their own face, even at the seam between A and B.
 */
export function neighbours(cols: number, rows: number, cell: number, pile?: 1 | -1): number[] {
  const r = Math.floor(cell / cols) % rows;
  const c = cell % cols;
  const out: number[] = [];
  // the row above and the row below are both shifted the other way, so the second touching cell is on the same side
  const lean = pile ? (r % 2 ? -pile : pile) : 0;
  const second = lean !== 0 && c + lean >= 0 && c + lean < cols;
  if (r > 0) out.push(cell - cols);
  if (r > 0 && second) out.push(cell - cols + lean);
  if (c > 0) out.push(cell - 1);
  if (c < cols - 1) out.push(cell + 1);
  if (r < rows - 1) out.push(cell + cols);
  if (r < rows - 1 && second) out.push(cell + cols + lean);
  return out;
}

/** Blocks of ice: every frozen cell alone, or (`linked`) touching ones together. Cells of a block are in reading order */
export function iceGroups(cols: number, rows: number, frozen: readonly boolean[], linked: boolean, pile?: 1 | -1): number[][] {
  const out: number[][] = [];
  const seen = new Set<number>();
  frozen.forEach((on, first) => {
    if (!on || seen.has(first)) return;
    const cells = [first];
    seen.add(first);
    if (linked) {
      for (let at = 0; at < cells.length; at++) for (const n of neighbours(cols, rows, cells[at], pile)) {
        if (!frozen[n] || seen.has(n)) continue;
        seen.add(n);
        cells.push(n);
      }
    }
    out.push(cells.sort((a, b) => a - b));
  });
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
  /** Levels that have a level file */
  total: number;
  rules: ShelfRules;
  pick: PickConfig;
  /** Parameters level by level */
  fixed: LevelParams[];
  /** Label and reward of the levels that are not normal */
  labels: Record<string, LevelKind>;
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
   * Levels from `from` on are not made again (owner 2026-12-23, boards/shelf/README.md "Levels after 50"): level from + n is the base `order[n]` (a level before `from`),
   * mirrored left to right every other time, with other items each time (level.ts copyPlan). `./run.sh shelf-build arrange` writes the order.
   * Not given = there are no copies
   */
  copies?: { from: number; order: number[]; sets: string[] };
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
