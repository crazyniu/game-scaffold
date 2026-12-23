// Shelf gameplay rules (boards/shelf/README.md "Rules"). The state is changed in place and every step returns the events it caused;
// the view animates from the events only and never works rules out by itself.
import { NONE, neighbours } from './types';
import type { ShelfLevel, ShelfRules } from './types';
import { Rng } from '../rng/rng';

export enum Status {
  Playing = 0,
  Won = 1,
  Lost = 2,
}

export enum LoseReason {
  None = 0,
  /** The tray is full */
  Tray = 1,
}

/** One order on screen: what it wants and how many it has. `kind` NONE = the place is empty (no orders left) */
export interface Box {
  kind: number;
  have: number;
}

export type GameEvent =
  /**
   * An item left `cell` for order `box` or, with box NONE, for tray slot `slot`. `depth` = how far behind the front it
   * stood (0 = the front item; the magnet also pulls from behind). `next` = the kind now in front of the cell
   */
  | { t: 'take'; cell: number; kind: number; box: number; slot: number; depth: number; next: number; pulled: boolean }
  /** Covers broke on these cells */
  | { t: 'open'; cells: number[] }
  | { t: 'arm'; cell: number }
  | { t: 'launch'; cell: number; target: number }
  | { t: 'magic' }
  /** A waiting item (tray slot `slot`, or the bag when `bag`) went to order `box` */
  | { t: 'claim'; kind: number; box: number; slot: number; bag: boolean }
  /** Order `box` is complete and leaves; `done` orders are finished now */
  | { t: 'done'; box: number; kind: number; done: number }
  /** A new order of `kind` arrived at `box`; NONE = nothing arrives, the place stays empty */
  | { t: 'order'; box: number; kind: number }
  /** The Shuffle booster re-dealt these open cells; `stacks` = what each holds now, the front item first */
  | { t: 'shuffle'; cells: number[]; stacks: number[][] }
  /** The tray was swept into the bag (continue after a loss) */
  | { t: 'sweep'; kinds: number[] }
  | { t: 'win' }
  | { t: 'lose'; reason: LoseReason };

export class GameState {
  readonly cols: number;
  readonly rows: number;
  /** Per cell the items left, the front one first; empty for gaps and emptied cells */
  stacks: number[][];
  /** Per cell: no cell here */
  readonly gap: boolean[];
  /** Per cell: still covered */
  cover: boolean[];
  readonly frost: boolean[];
  /** Per cell: finished orders at which its ice thaws; 0 = no ice, or ice of an old level that a neighbour opens */
  readonly thaw: number[];
  readonly chainIce: boolean;
  /** The cells lie as a heap (types.ts `pile`) */
  readonly pile?: 1 | -1;
  readonly mystery: boolean[];
  readonly sides: number;
  readonly magic: number;
  readonly launchCell: number;
  rocket = NONE;
  boxes: Box[];
  /** Orders not on screen yet, the next one first */
  queue: number[];
  /** Kinds in the tray, oldest first */
  tray: number[];
  /** Items swept out of the tray; they go to orders like tray items and take no slot */
  bag: number[];
  done = 0;
  readonly total: number;
  status = Status.Playing;
  loseReason = LoseReason.None;
  /** Times the player continued after a loss */
  revived = 0;
  /** Items the player took by tapping */
  taps = 0;
  /** Times the shelf was shuffled: a shuffled cell no longer holds its items in the level's order */
  shuffles = 0;
  readonly need: number;
  readonly baseTraySize: number;
  readonly trayLimit: number;
  trayRewards = 0;
  get traySize(): number {
    return this.baseTraySize + this.trayRewards;
  }

  constructor(lv: ShelfLevel, rules: ShelfRules) {
    this.cols = lv.cols;
    this.rows = lv.rows;
    this.sides = lv.sides ?? 1;
    this.magic = lv.magic ?? 0;
    this.launchCell = lv.rocket ?? NONE;
    this.stacks = lv.cells.map((c) => (c ? c.slice() : []));
    this.gap = lv.cells.map((c) => c === null);
    this.chainIce = !!lv.chainIce;
    this.pile = lv.pile;
    this.frost = lv.cells.map((c, i) => !!c && !!lv.frost?.includes(i));
    this.thaw = lv.cells.map(() => 0);
    lv.frost?.forEach((i, k) => {
      if (this.frost[i]) this.thaw[i] = lv.thaw?.[k] ?? 0;
    });
    this.mystery = lv.cells.map((c, i) => !!c && !!lv.mystery?.includes(i));
    this.cover = this.frost.slice();
    for (const i of lv.cover ?? []) if (i >= 0 && i < this.cover.length && !this.gap[i]) this.cover[i] = true;
    this.total = lv.orders.length;
    this.need = rules.need;
    this.baseTraySize = rules.tray;
    const videos = rules.trayVideos;
    this.trayLimit = rules.tray + (videos === 1 || videos === 2 ? videos : 0);
    this.queue = lv.orders.slice();
    this.boxes = [];
    this.tray = [];
    this.bag = [];
    for (let i = 0; i < rules.boxes; i++) this.boxes.push({ kind: this.queue.length > 0 ? (this.queue.shift() as number) : NONE, have: 0 });
  }

  clone(): GameState {
    const c = Object.create(GameState.prototype) as GameState;
    Object.assign(c, this);
    c.stacks = this.stacks.map((s) => s.slice());
    c.cover = this.cover.slice();
    c.boxes = this.boxes.map((b) => ({ kind: b.kind, have: b.have }));
    c.queue = this.queue.slice();
    c.tray = this.tray.slice();
    c.bag = this.bag.slice();
    return c;
  }
}

/** Commit exactly one completed video to the same still-locked slot. Ignore stale/duplicate callbacks. */
export function rewardTraySlot(s: GameState, slot: number, completed: boolean): boolean {
  if (!completed || s.status !== Status.Playing || slot !== s.traySize || s.traySize >= s.trayLimit) return false;
  s.trayRewards++;
  return true;
}

/** The kind in front of a cell, NONE when it is empty */
export function front(s: GameState, cell: number): number {
  const st = s.stacks[cell];
  return st !== undefined && st.length > 0 ? st[0] : NONE;
}

/** The next visible item on an open stack. Deeper items are always hidden. */
export function behind(s: GameState, cell: number): number {
  if (s.mystery[cell] || s.cover[cell] || cell === s.rocket) return NONE;
  const st = s.stacks[cell];
  return st !== undefined && st.length > 1 ? st[1] : NONE;
}

export function canTap(s: GameState, cell: number): boolean {
  return s.status === Status.Playing && cell >= 0 && cell < s.stacks.length && !s.cover[cell] && s.stacks[cell].length > 0;
}

/** The order that takes an item of `kind`: the fullest one that wants it, the leftmost among equals. NONE = no order wants it */
export function boxFor(s: GameState, kind: number): number {
  if (kind === NONE) return NONE;
  let best = NONE;
  for (let i = 0; i < s.boxes.length; i++) {
    const b = s.boxes[i];
    if (b.kind !== kind || b.have >= s.need) continue;
    if (best === NONE || b.have > s.boxes[best].have) best = i;
  }
  return best;
}

/** The number on the ice of `cell`: orders still to finish until it thaws; 0 = no ice there, or ice without a number */
export function iceLeft(s: GameState, cell: number): number {
  return s.cover[cell] && s.thaw[cell] ? Math.max(1, s.thaw[cell] - s.done) : 0;
}

/** Does taking an item next to `cell` open it? True for paper (and the ice of old levels), never for ice with a number */
export function opensByNeighbour(s: GameState, cell: number): boolean {
  return s.cover[cell] && !s.thaw[cell];
}

/** The cells touching `cell` */
export function around(s: GameState, cell: number): number[] {
  return neighbours(s.cols, s.rows, cell, s.pile);
}

/** Cells the player can tap now */
export function tappable(s: GameState): number[] {
  const out: number[] = [];
  if (s.status !== Status.Playing) return out;
  for (let i = 0; i < s.stacks.length; i++) if (!s.cover[i] && s.stacks[i].length > 0) out.push(i);
  return out;
}

/** Tappable cells whose front item an order wants (idle hint, robot) */
export function wanted(s: GameState): number[] {
  return tappable(s).filter((i) => i !== s.rocket && boxFor(s, s.stacks[i][0]) !== NONE);
}

/** Tray slots still free */
export function trayFree(s: GameState): number {
  return s.traySize - s.tray.length;
}

export type Mechanic = 'stack' | 'cover' | 'ice' | 'mystery' | 'sides' | 'magic' | 'block';
/** What this position uses, for the level's intro tips. Ice without a number (a run saved before rules 5) has no card */
export function mechanics(s: GameState): Mechanic[] {
  const out: Mechanic[] = [];
  if (s.stacks.some((st) => st.length > 1)) out.push('stack');
  if (s.cover.some((c, i) => c && !s.frost[i])) out.push('cover');
  if (s.cover.some((c, i) => c && s.thaw[i] > 0)) out.push(s.chainIce ? 'block' : 'ice');
  if (s.mystery.some((m, i) => m && s.stacks[i].length > 1)) out.push('mystery');
  if (s.sides > 1) out.push('sides');
  if (s.done < s.magic) out.push('magic');
  return out;
}

/** The firework is an extra tap. It never replaces an item or consumes a tray slot. */
export function armRocket(s: GameState): GameEvent[] {
  if (s.rocket !== NONE || s.taps || s.done || !canTap(s, s.launchCell) || !s.cover.includes(true)) return [];
  s.rocket = s.launchCell;
  return [{ t: 'arm', cell: s.rocket }];
}

// Clear each cell once. Only linked ice propagates, using the same face-local neighbours as a tap.
function unlock(s: GameState, cells: number[], ev: GameEvent[]): void {
  if (!cells.length) return;
  for (const i of cells) s.cover[i] = false;
  if (s.chainIce) {
    for (let at = 0; at < cells.length; at++) {
      if (!s.frost[cells[at]]) continue;
      for (const n of around(s, cells[at])) {
        if (!s.cover[n] || !s.frost[n]) continue;
        s.cover[n] = false;
        cells.push(n);
      }
    }
  }
  ev.push({ t: 'open', cells });
}

// An order was finished: ice whose number is reached thaws, on both faces
function melt(s: GameState, ev: GameEvent[]): void {
  const cells: number[] = [];
  for (let i = 0; i < s.cover.length; i++) if (s.cover[i] && s.thaw[i] > 0 && s.thaw[i] <= s.done) cells.push(i);
  unlock(s, cells, ev);
}

// Ice never ends a game: when nothing is left to tap, the ice with the lowest number thaws at once. Levels are made so
// that this needs items in the bag (level.ts iceTooLate); without it a player who used the bag often could be stuck
function rescue(s: GameState, ev: GameEvent[]): void {
  if (s.status !== Status.Playing) return;
  let low = Infinity;
  for (let i = 0; i < s.cover.length; i++) {
    if (!s.cover[i] && s.stacks[i].length > 0) return;
    if (s.cover[i] && s.thaw[i] > 0) low = Math.min(low, s.thaw[i]);
  }
  const cells: number[] = [];
  for (let i = 0; i < s.cover.length; i++) if (s.cover[i] && s.thaw[i] === low) cells.push(i);
  unlock(s, cells, ev);
}

/** The charged Magic Box opens the busiest row. Ties keep the first row. */
function breakRow(s: GameState, ev: GameEvent[]): void {
  let cells: number[] = [];
  for (let start = 0; start < s.stacks.length; start += s.cols) {
    const locked: number[] = [];
    for (let i = start; i < start + s.cols; i++) if (s.cover[i]) locked.push(i);
    if (locked.length > cells.length) cells = locked;
  }
  unlock(s, cells, ev);
}

/** The cells a shuffle re-deals: open, not empty, not under the armed firework (both sides of a two-sided shelf) */
function shuffled(s: GameState): number[] {
  const out: number[] = [];
  for (let i = 0; i < s.stacks.length; i++) if (!s.cover[i] && i !== s.rocket && s.stacks[i].length > 0) out.push(i);
  return out;
}

/** A shuffle changes something when at least two cells are open and they hold more than one kind */
export function canShuffle(s: GameState): boolean {
  if (s.status !== Status.Playing) return false;
  const cells = shuffled(s);
  if (cells.length < 2) return false;
  const first = s.stacks[cells[0]][0];
  return cells.some((c) => s.stacks[c].some((k) => k !== first));
}

/**
 * Shuffle (boards/shelf/GAMEPLAY.md §4): the items of every open cell are dealt again. Each cell keeps its number of items; what the
 * orders on screen still miss comes to the fronts first, one order after the other, on side `side` before the other
 * side; the rest is dealt at random. Returns [] when there is nothing to shuffle
 */
export function useShuffle(s: GameState, side = 0): GameEvent[] {
  if (!canShuffle(s)) return [];
  const cells = shuffled(s);
  const per = s.cols * s.rows;
  const onSide = (c: number): boolean => Math.floor(c / per) === side;
  const before = cells.map((c) => s.stacks[c].join(','));
  let seed = (s.taps * 7919 + s.done * 104729 + s.shuffles * 15485863 + s.tray.length * 31) >>> 0;
  for (const c of cells) for (const k of s.stacks[c]) seed = (Math.imul(seed, 33) + k + c) >>> 0;
  let stacks: number[][] = [];
  // A deal that happens to put everything back where it was is dealt again; the last tries drop the wishes
  for (let attempt = 0; attempt < 16; attempt++) {
    const rng = new Rng(seed + attempt);
    const pool: number[] = [];
    for (const c of cells) pool.push(...s.stacks[c]);
    rng.shuffle(pool);
    const fronts: number[] = [];
    if (attempt < 4) {
      for (let round = 0; round < s.need; round++) {
        for (const b of s.boxes) {
          if (b.kind === NONE || s.need - b.have <= round || fronts.length >= cells.length) continue;
          const at = pool.indexOf(b.kind);
          if (at >= 0) fronts.push(pool.splice(at, 1)[0]);
        }
      }
    }
    const mixed = cells.slice();
    rng.shuffle(mixed);
    const order = attempt < 4 ? mixed.filter(onSide).concat(mixed.filter((c) => !onSide(c))) : mixed;
    const next: number[][] = s.stacks.map(() => []);
    for (const c of order) next[c].push((fronts.length > 0 ? fronts.shift() : pool.pop()) as number);
    for (const c of order) while (next[c].length < s.stacks[c].length) next[c].push(pool.pop() as number);
    stacks = cells.map((c) => next[c]);
    if (stacks.some((st, i) => st.join(',') !== before[i])) break;
  }
  cells.forEach((c, i) => {
    s.stacks[c] = stacks[i];
  });
  s.shuffles++;
  return [{ t: 'shuffle', cells, stacks: stacks.map((st) => st.slice()) }];
}

// An item left `cell`: the paper around it tears, and its own cover goes if the cell is empty now
function opened(s: GameState, cell: number, ev: GameEvent[]): void {
  const cells = around(s, cell).filter((n) => opensByNeighbour(s, n));
  if (s.cover[cell] && !s.stacks[cell].length) cells.push(cell);
  unlock(s, cells, ev);
}

// Order `box` just got an item: when full it leaves, the next order arrives and takes what waits for it; repeats while orders complete
function settle(s: GameState, box: number, ev: GameEvent[]): void {
  let b = s.boxes[box];
  while (b.kind !== NONE && b.have >= s.need) {
    s.done++;
    ev.push({ t: 'done', box, kind: b.kind, done: s.done });
    melt(s, ev);
    if (s.magic === s.done) {
      ev.push({ t: 'magic' });
      breakRow(s, ev);
    }
    const kind = s.queue.length > 0 ? (s.queue.shift() as number) : NONE;
    b = { kind, have: 0 };
    s.boxes[box] = b;
    ev.push({ t: 'order', box, kind });
    if (kind === NONE) break;
    for (let i = 0; i < s.tray.length && b.have < s.need; ) {
      if (s.tray[i] !== kind) {
        i++;
        continue;
      }
      // the slot reported is the one the item sat in before the tray closed up
      ev.push({ t: 'claim', kind, box, slot: i, bag: false });
      s.tray.splice(i, 1);
      b.have++;
    }
    for (let i = 0; i < s.bag.length && b.have < s.need; ) {
      if (s.bag[i] !== kind) {
        i++;
        continue;
      }
      ev.push({ t: 'claim', kind, box, slot: i, bag: true });
      s.bag.splice(i, 1);
      b.have++;
    }
  }
}

function finish(s: GameState, ev: GameEvent[]): void {
  if (s.status !== Status.Playing) return;
  if (s.rocket !== NONE && (!s.stacks[s.rocket].length || !s.cover.includes(true))) {
    ev.push({ t: 'launch', cell: s.rocket, target: NONE });
    s.rocket = NONE;
  }
  if (s.done >= s.total) {
    s.status = Status.Won;
    ev.push({ t: 'win' });
  } else if (s.tray.length >= s.traySize) {
    s.status = Status.Lost;
    s.loseReason = LoseReason.Tray;
    ev.push({ t: 'lose', reason: LoseReason.Tray });
  }
  rescue(s, ev);
}

/** A rocket with no blocked neighbour opens the nearest blocked cell on its own face, else the nearest anywhere */
function rocketFallback(s: GameState, cell: number): number {
  const per = s.cols * s.rows;
  const face = Math.floor(cell / per);
  let best = NONE;
  let bestD = Infinity;
  for (let i = 0; i < s.cover.length; i++) {
    if (!s.cover[i]) continue;
    const d = (Math.floor(i / per) === face ? 0 : 1e6) + Math.abs((i % per) % s.cols - (cell % per) % s.cols) + Math.abs(Math.floor((i % per) / s.cols) - Math.floor((cell % per) / s.cols));
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

/** Tap a cell: its front item goes to the order that wants it, else to the tray. Returns [] when the cell can't be tapped */
export function tap(s: GameState, cell: number): GameEvent[] {
  if (!canTap(s, cell)) return [];
  if (cell === s.rocket) {
    const target = around(s, cell).find((i) => s.cover[i]) ?? rocketFallback(s, cell);
    s.rocket = NONE;
    s.taps++;
    const ev: GameEvent[] = [{ t: 'launch', cell, target }];
    unlock(s, [target], ev);
    return ev;
  }
  const ev: GameEvent[] = [];
  const kind = s.stacks[cell].shift() as number;
  s.taps++;
  const box = boxFor(s, kind);
  if (box === NONE) {
    s.tray.push(kind);
    ev.push({ t: 'take', cell, kind, box: NONE, slot: s.tray.length - 1, depth: 0, next: front(s, cell), pulled: false });
    opened(s, cell, ev);
  } else {
    s.boxes[box].have++;
    ev.push({ t: 'take', cell, kind, box, slot: s.boxes[box].have - 1, depth: 0, next: front(s, cell), pulled: false });
    opened(s, cell, ev);
    settle(s, box, ev);
  }
  finish(s, ev);
  return ev;
}

/** The order the magnet completes: the leftmost one on screen; NONE = none */
export function magnetBox(s: GameState): number {
  if (s.status !== Status.Playing) return NONE;
  for (let i = 0; i < s.boxes.length; i++) if (s.boxes[i].kind !== NONE) return i;
  return NONE;
}

/**
 * Magnet: completes one order by pulling the items it still needs off the shelf, wherever they are: front items
 * of open cells first, then items behind, then covered cells. Returns [] when there is no order
 */
export function useMagnet(s: GameState): GameEvent[] {
  const box = magnetBox(s);
  if (box === NONE) return [];
  const ev: GameEvent[] = [];
  const kind = s.boxes[box].kind;
  const b = s.boxes[box];
  while (b.have < s.need) {
    const at = findItem(s, kind);
    if (at === null) break;
    s.stacks[at.cell].splice(at.depth, 1);
    b.have++;
    ev.push({ t: 'take', cell: at.cell, kind, box, slot: b.have - 1, depth: at.depth, next: front(s, at.cell), pulled: true });
    opened(s, at.cell, ev);
  }
  settle(s, box, ev);
  finish(s, ev);
  return ev;
}

function findItem(s: GameState, kind: number): { cell: number; depth: number } | null {
  let best: { cell: number; depth: number } | null = null;
  let bestRank = Infinity;
  for (let cell = 0; cell < s.stacks.length; cell++) {
    const depth = s.stacks[cell].indexOf(kind);
    if (depth < 0) continue;
    const rank = (s.cover[cell] ? 1000 : 0) + depth;
    if (rank < bestRank) {
      bestRank = rank;
      best = { cell, depth };
    }
  }
  return best;
}

/** Continue after a loss: the tray is swept into the bag and play goes on. Returns [] when the level is not lost */
export function revive(s: GameState): GameEvent[] {
  if (s.status !== Status.Lost) return [];
  s.status = Status.Playing;
  s.loseReason = LoseReason.None;
  s.revived++;
  const ev = useBag(s);
  rescue(s, ev);
  return ev;
}

/** The in-level bag is a voluntary sweep and does not count as a continue. */
export function useBag(s: GameState): GameEvent[] {
  if (s.status !== Status.Playing || !s.tray.length) return [];
  const kinds = s.tray;
  s.bag.push(...kinds);
  s.tray = [];
  return [{ t: 'sweep', kinds }];
}

/** The cell a careful player taps when an order wants something in view: one that completes an order first. NONE = nothing wanted */
export function hint(s: GameState): number {
  let best = NONE;
  let bestHave = -1;
  for (const cell of wanted(s)) {
    const have = s.boxes[boxFor(s, s.stacks[cell][0])].have;
    if (have > bestHave) {
      bestHave = have;
      best = cell;
    }
  }
  return best;
}

/** What a saved run holds (services/run.ts) */
export interface SavedState {
  trayRewards?: number;
  rocket?: number;
  stacks: number[][];
  cover: number[];
  boxes: [number, number][];
  queue: number[];
  tray: number[];
  bag: number[];
  done: number;
  revived: number;
  taps: number;
  shuffles?: number;
}

export function saveState(s: GameState): SavedState {
  const cover: number[] = [];
  s.cover.forEach((c, i) => {
    if (c) cover.push(i);
  });
  return {
    rocket: s.rocket,
    stacks: s.stacks.map((st) => st.slice()),
    cover,
    boxes: s.boxes.map((b) => [b.kind, b.have] as [number, number]),
    queue: s.queue.slice(),
    tray: s.tray.slice(),
    trayRewards: s.trayRewards,
    bag: s.bag.slice(),
    done: s.done,
    revived: s.revived,
    taps: s.taps,
    shuffles: s.shuffles,
  };
}

/** Rebuild a position saved from this level; null when the save does not fit it (the level changed since) */
export function loadState(lv: ShelfLevel, rules: ShelfRules, d: SavedState | null | undefined): GameState | null {
  if (!d || !Array.isArray(d.stacks) || d.stacks.length !== lv.cells.length || !Array.isArray(d.boxes) || d.boxes.length !== rules.boxes) return null;
  // A damaged save must come back as null, never throw: every nested list is checked for its shape first
  const ints = (a: unknown): boolean => Array.isArray(a) && a.every(Number.isInteger);
  if (!d.stacks.every(ints) || d.boxes.some((b) => !ints(b) || b.length !== 2)) return null;
  if ([d.cover, d.queue, d.tray, d.bag].some((a) => a != null && !ints(a))) return null;
  if ([d.rocket, d.trayRewards, d.done, d.revived, d.taps, d.shuffles].some((n) => n != null && !Number.isInteger(n))) return null;
  const s = new GameState(lv, rules);
  s.stacks = d.stacks.map((st) => st.slice());
  s.cover = lv.cells.map(() => false);
  for (const i of d.cover ?? []) {
    if (!s.stacks[i]?.length || (!lv.cover?.includes(i) && !lv.frost?.includes(i))) return null;
    s.cover[i] = true;
  }
  s.rocket = d.rocket ?? NONE;
  if (s.rocket !== NONE && (s.rocket !== s.launchCell || !canTap(s, s.rocket) || !s.cover.includes(true))) return null;
  s.boxes = d.boxes.map((b) => ({ kind: b[0], have: b[1] }));
  s.queue = (d.queue ?? []).slice();
  s.trayRewards = d.trayRewards ?? 0;
  if (!Number.isInteger(s.trayRewards) || s.trayRewards < 0 || s.traySize > s.trayLimit) return null;
  s.tray = (d.tray ?? []).slice();
  // Resuming a full tray must restore the pending continue offer, never a fresh board.
  if (s.tray.length === s.traySize) {
    s.status = Status.Lost;
    s.loseReason = LoseReason.Tray;
  }
  s.bag = (d.bag ?? []).slice();
  s.done = d.done ?? 0;
  s.revived = d.revived ?? 0;
  s.taps = d.taps ?? 0;
  s.shuffles = d.shuffles ?? 0;
  if (s.shuffles < 0) return null;
  // Ice still there although its number is reached: not a position of this level
  if (s.cover.some((c, i) => c && s.thaw[i] > 0 && s.thaw[i] <= s.done)) return null;
  return fitsLevel(lv, s) ? s : null;
}

/**
 * A position belongs to this level when each cell holds what is left of the level's cell (in the same order; after a
 * shuffle only no more items than the level put there), the orders still to come are the end of the level's list, and
 * every item is accounted for by exactly one order
 */
export function fitsLevel(lv: ShelfLevel, s: GameState): boolean {
  if (s.stacks.length !== lv.cells.length || s.tray.length > s.traySize || (s.tray.length === s.traySize && s.status !== Status.Lost)) return false;
  for (let i = 0; i < lv.cells.length; i++) {
    const full = lv.cells[i] ?? [];
    if (s.stacks[i].length > full.length) return false;
    if (s.shuffles > 0) continue;
    let at = 0;
    for (const k of s.stacks[i]) {
      at = full.indexOf(k, at) + 1;
      if (at === 0) return false;
    }
  }
  const tail = lv.orders.slice(lv.orders.length - s.queue.length);
  if (s.queue.length > lv.orders.length || s.queue.some((k, i) => k !== tail[i])) return false;
  const count = new Map<number, number>();
  const add = (k: number, n: number): void => {
    count.set(k, (count.get(k) ?? 0) + n);
  };
  for (const st of s.stacks) for (const k of st) add(k, 1);
  for (const k of s.tray) add(k, 1);
  for (const k of s.bag) add(k, 1);
  let open = 0;
  for (const b of s.boxes) {
    if (b.kind === NONE) continue;
    if (b.have < 0 || b.have >= s.need) return false;
    add(b.kind, b.have - s.need);
    open++;
  }
  for (const k of s.queue) add(k, -s.need);
  if (s.done + open + s.queue.length !== lv.orders.length) return false;
  for (const n of Array.from(count.values())) if (n !== 0) return false;
  return true;
}

/** Position key for search memo (positions reached by taps only: the magnet takes items from behind, which the key does not see) */
export function key(s: GameState): string {
  const shelf = s.stacks.map((st) => st.length).join('.');
  const cover = s.cover.map((c) => (c ? 1 : 0)).join('');
  const boxes = s.boxes.map((b) => `${b.kind}:${b.have}`).join(',');
  const tray = s.tray.slice().sort((a, b) => a - b).join(',');
  return `${shelf}|${cover}|${boxes}|${s.traySize}:${tray}|${s.bag.length}|${s.rocket}`;
}

/** Replay a list of taps; returns the final state and the most tray slots held at once */
export function replay(lv: ShelfLevel, rules: ShelfRules, taps: readonly number[]): { s: GameState; peak: number; ok: boolean } {
  const s = new GameState(lv, rules);
  let peak = 0;
  for (const cell of taps) {
    if (tap(s, cell).length === 0) return { s, peak, ok: false };
    peak = Math.max(peak, s.tray.length);
  }
  return { s, peak, ok: s.status === Status.Won };
}
