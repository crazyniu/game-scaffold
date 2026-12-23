// The shared shelf set on a game's own shelf (boards/shelf; ~/.claude/rules/levels.md §1b): a base is a set of stacks, orders and obstacles. Its
// stacks may stand anywhere as long as nothing opens by a neighbour: only paper ties a base to its places, and then it has to be measured again.
//   shapes()  neat shelves with so many cells
//   seat()    the stacks of a base on such a shelf: ice blocks touch, obstacles stand mirrored where they can
//   place()   the level file
import type { LevelKind, ShelfLevel } from '../../assets/scripts/core/shelf/types';
import type { Rng } from '../../assets/scripts/core/rng/rng';
import type { Got, Tier } from './steps';

export interface Base {
  id: number;
  tier: Tier;
  /** places with a key step */
  steps: number;
  level: ShelfLevel;
}
/** What not every shelf game has */
export interface Pieces {
  sides?: 2;
  rocket?: number;
  magic?: number;
  chainIce?: true;
  cuts?: number[];
}
/** One level made from a base */
export interface Fit extends Pieces {
  id: number;
  tier: Tier;
  label: LevelKind;
  base: number;
  set: string;
  cols: number;
  rows: number;
  /** Per cell the cell of the base whose stack stands there, -1 = no cell */
  seats: number[];
  /** Obstacles put on or taken off, by cell of this level: `x` paper, `o` open, `?` a hidden second item, 1-9 ice with that number */
  marks?: Record<string, string>;
  /** the route of the measured way; not given = the base's own */
  ref?: number[];
  got?: Got;
}

export interface Shape {
  cols: number;
  rows: number;
  sides?: 2;
  /** true = a cell */
  on: boolean[];
}

/** Rows that look the same from both sides, by columns */
const ROWS: Record<number, string[]> = {
  4: ['oooo', '.oo.', 'o..o'],
  5: ['ooooo', 'oo.oo', '.ooo.', 'o.o.o'],
  6: ['oooooo', '.oooo.', 'oo..oo'],
  7: ['ooooooo', '.ooooo.', 'ooo.ooo'],
};
/** How good a face looks: well filled, the same from above and below, few cells standing alone, not seven small columns */
function looks(rows: string[]): number {
  const all = rows.join('');
  const full = [...all].filter((c) => c === 'o').length / all.length;
  const mirrored = rows.every((r, i) => r === rows[rows.length - 1 - i]);
  return full + (mirrored ? 0.1 : 0) - rows.filter((r) => r === 'o.o.o' || r === 'o..o').length * 0.06 - (rows[0].length === 7 ? 0.2 : 0);
}
/** The best looking shelves with `n` cells; `wide` = six or seven columns (boards cut in two) */
export function shapes(n: number, sides: 1 | 2 = 1, wide = false): Shape[] {
  const faces = (cells: number, cols: number, rows: number): string[][] => {
    const out: string[][] = [];
    const go = (list: string[], left: number): void => {
      if (left < 0) return;
      if (list.length === rows) {
        // something stands at the edge, or the shelf is wider than it looks
        if (!left && list.filter((r) => r[0] === 'o').length * 2 >= rows) out.push(list);
        return;
      }
      for (const r of ROWS[cols]) go([...list, r], left - [...r].filter((c) => c === 'o').length);
    };
    go([], cells);
    return out;
  };
  const all: { shape: Shape; v: number }[] = [];
  const on = (rows: string[]): boolean[] => [...rows.join('')].map((c) => c === 'o');
  for (const cols of wide ? [6, 7] : [4, 5, 6, 7]) for (const rows of sides === 2 ? [2, 3] : [3, 4, 5]) {
    if (sides === 1) for (const f of faces(n, cols, rows)) all.push({ shape: { cols, rows, on: on(f) }, v: looks(f) });
    // the first face is the fuller one
    else for (const a of faces(Math.ceil(n / 2), cols, rows)) for (const b of faces(Math.floor(n / 2), cols, rows)) all.push({ shape: { cols, rows, sides, on: [...on(a), ...on(b)] }, v: (looks(a) + looks(b)) / 2 });
  }
  const best = Math.max(...all.map((x) => x.v));
  return all.filter((x) => x.v >= best - 0.12).map((x) => x.shape);
}

/** What stands in front of a stack of the base: `x` paper, a number = ice, `?` a hidden second item, `o` nothing */
const markOf = (base: ShelfLevel, i: number): string => {
  const ice = base.frost?.indexOf(i) ?? -1;
  if (ice >= 0) return String(base.thaw?.[ice] ?? 0);
  return base.cover?.includes(i) ? 'x' : base.mystery?.includes(i) ? '?' : 'o';
};

/** Which stacks stand on the first of two faces: `n` of them, chosen so that the base's route turns the shelf as seldom as it can */
function firstFace(base: ShelfLevel, n: number, rng: Rng, chain: boolean): Set<number> {
  const stacks = base.cells.flatMap((c, i) => (c ? [i] : []));
  const turns = (on: Set<number>): number => {
    let v = base.ref.filter((c, i) => i > 0 && on.has(c) !== on.has(base.ref[i - 1])).length;
    // ice with one number stays on one face
    if (chain) for (const t of new Set(base.thaw)) if (new Set(base.frost!.filter((_, k) => base.thaw![k] === t).map((c) => on.has(c))).size > 1) v += 9;
    return v;
  };
  let best = new Set<number>();
  let least = Infinity;
  for (let start = 0; start < 4; start++) {
    rng.shuffle(stacks);
    let on = new Set(stacks.slice(0, n));
    let now = turns(on);
    for (let k = 0; k < 600; k++) {
      const [a, b] = [rng.pick([...on]), rng.pick(stacks.filter((x) => !on.has(x)))];
      const next = new Set(on);
      next.delete(a);
      next.add(b);
      const v = turns(next);
      if (v <= now) [on, now] = [next, v];
    }
    if (now < least) [best, least] = [on, now];
  }
  return best;
}

/** A block of ice is drawn as one picture: a rectangle, at most four cells wide and two high, with one number (game/ice.ts) */
export function blocky(cols: number, group: readonly number[], number: (i: number) => string | number | undefined): boolean {
  const [x, y] = [group.map((i) => i % cols), group.map((i) => Math.floor(i / cols))];
  const [w, h] = [x, y].map((l) => Math.max(...l) - Math.min(...l) + 1);
  return group.length === w * h && w <= 4 && h <= 2 && new Set(group.map(number)).size === 1;
}

/** How so many cells of ice with one number are cut into blocks, the best looking cut first: [wide, high] */
const CUTS: Record<number, [number, number][][]> = {
  1: [[[1, 1]]], 2: [[[2, 1]], [[1, 2]]], 3: [[[3, 1]]], 4: [[[4, 1]], [[2, 2]], [[2, 1], [2, 1]]], 5: [[[3, 1], [2, 1]], [[2, 2], [1, 1]]], 6: [[[3, 2]], [[2, 2], [2, 1]], [[3, 1], [3, 1]], [[4, 1], [2, 1]]],
};
/** Cells for the ice blocks of a base, number by number; null = no room */
function blocks(base: ShelfLevel, shape: Shape, rng: Rng, first: Set<number> | null): Map<string, number[]> | null {
  const { cols, rows, on } = shape;
  const numbers = [...new Set(base.thaw!)];
  let best: Map<string, number[]> | null = null;
  let least = Infinity;
  for (let k = 0; k < 200; k++) {
    const taken = new Map<number, number>();
    const out = new Map<string, number[]>();
    let v = 0;
    let ok = true;
    for (const t of numbers) {
      const stacks = base.frost!.filter((_, i) => base.thaw![i] === t);
      const list = CUTS[stacks.length] ?? [];
      if (!list.length) return null;
      const n = Math.min(list.length - 1, Math.floor(k / 40));
      const face = first ? Number(!first.has(stacks[0])) : 0;
      const mine: number[] = [];
      for (const [w, h] of list[n]) {
        const free = on.flatMap((_, i) => {
          const [c, r] = [i % cols, Math.floor(i / cols)];
          if (c + w > cols || Math.floor(r / rows) !== face || (r % rows) + h > rows) return [];
          const cells = Array.from({ length: w * h }, (_, j) => i + (j % w) + Math.floor(j / w) * cols);
          const near = (x: number): boolean => [x, ...[x % cols ? x - 1 : x, x % cols < cols - 1 ? x + 1 : x, x - cols, x + cols]].some((y) => taken.has(y));
          return cells.every((x) => on[x] && !near(x)) ? [cells] : [];
        });
        if (!free.length) {
          ok = false;
          break;
        }
        // in the middle, or anywhere if that is taken
        const middle = free.filter((cells) => (cells[0] % cols) + (cells[cells.length - 1] % cols) === cols - 1);
        const cells = middle.length && rng.randf() < 0.7 ? rng.pick(middle) : rng.pick(free);
        cells.forEach((x) => taken.set(x, t));
        mine.push(...cells);
      }
      if (!ok) break;
      v += n;
      out.set(String(t), mine);
    }
    if (!ok) continue;
    const twin = (i: number): number => Math.floor(i / cols) * cols + cols - 1 - (i % cols);
    for (const i of taken.keys()) if (!taken.has(twin(i))) v++;
    if (v < least) [best, least] = [out, v];
  }
  return best;
}

/** The stacks of `base` on a shelf. `chain`: ice with one number touches and forms blocks. null = no neat way found */
export function seat(base: ShelfLevel, shape: Shape, rng: Rng, chain = false): number[] | null {
  const { cols, rows, on } = shape;
  const cells = on.flatMap((x, i) => (x ? [i] : []));
  const stacks = base.cells.flatMap((c, i) => (c ? [i] : []));
  if (cells.length !== stacks.length) throw new Error(`${stacks.length} stacks for ${cells.length} cells`);
  const face = (i: number): number => Math.floor(i / (cols * rows));
  const first = shape.sides ? firstFace(base, cells.filter((i) => !face(i)).length, rng, chain) : null;
  const twin = (i: number): number => Math.floor(i / cols) * cols + cols - 1 - (i % cols);
  const mark = (s: number): string => (s < 0 ? '.' : markOf(base, s));
  // linked ice first: its blocks have their pictures, everything else fits in around them
  const ice = chain ? blocks(base, shape, rng, first) : new Map<string, number[]>();
  if (!ice) return null;
  const fixed = new Set([...ice.values()].flat());
  const seats = on.map(() => -1);
  for (const [t, at] of ice) {
    const mine = stacks.filter((s) => mark(s) === t);
    rng.shuffle(mine);
    mine.forEach((s, i) => (seats[at[i]] = s));
  }
  const rest = stacks.filter((s) => !seats.includes(s));
  rng.shuffle(rest);
  if (first) rest.sort((a, b) => Number(first.has(b)) - Number(first.has(a)));
  const free = cells.filter((i) => !fixed.has(i));
  rest.forEach((s, i) => (seats[free[i]] = s));
  // obstacles stand in pairs, mirrored left to right, as far as they can
  const cost = (): number => {
    const m = seats.map(mark);
    return cells.filter((i) => m[i] !== m[twin(i)]).length;
  };
  let now = cost();
  for (let n = 0; n < 2000 && now > 0; n++) {
    const [a, b] = [rng.pick(free), rng.pick(free)];
    if (face(a) !== face(b) || mark(seats[a]) === mark(seats[b])) continue;
    [seats[a], seats[b]] = [seats[b], seats[a]];
    const v = cost();
    if (v <= now) now = v;
    else [seats[a], seats[b]] = [seats[b], seats[a]];
  }
  return seats;
}

/** The level file: the stacks of the base at their new places, orders and kinds as they are */
export function place(base: ShelfLevel, f: Fit): ShelfLevel {
  const at = new Map(f.seats.map((s, i) => [s, i]));
  const cells = f.seats.map((s) => (s < 0 ? null : (base.cells[s] as number[]).slice()));
  const what = new Map<number, string>();
  base.cover?.forEach((c) => what.set(at.get(c)!, 'x'));
  base.mystery?.forEach((c) => what.set(at.get(c)!, '?'));
  base.frost?.forEach((c, i) => what.set(at.get(c)!, String(base.thaw![i])));
  for (const [i, m] of Object.entries(f.marks ?? {})) what.set(Number(i), m);
  const list = (test: (m: string) => boolean): number[] => [...what].filter(([, m]) => test(m)).map(([i]) => i).sort((a, b) => a - b);
  const [cover, frost, mystery] = [list((m) => m === 'x'), list((m) => /^\d/.test(m)), list((m) => m === '?')];
  return {
    id: f.id, kind: f.label, cols: f.cols, rows: f.rows,
    ...(f.sides ? { sides: f.sides } : {}), ...(f.rocket !== undefined ? { rocket: f.rocket } : {}), ...(f.magic ? { magic: f.magic } : {}), ...(f.chainIce ? { chainIce: f.chainIce } : {}),
    cells, orders: base.orders.slice(), set: f.set, kinds: base.kinds, ref: f.ref?.slice() ?? base.ref.map((c) => at.get(c)!),
    ...(cover.length ? { cover } : {}), ...(frost.length ? { frost, thaw: frost.map((i) => Number(what.get(i))) } : {}),
    ...(mystery.length ? { mystery } : {}), ...(f.cuts ? { cuts: f.cuts.slice() } : {}),
  };
}
