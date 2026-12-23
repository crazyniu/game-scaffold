// Making levels (boards/shelf/README.md): a level is built from its solution. First a legal order of taking every item off the
// shelf is laid out, then the kinds are dealt along that order so that each item goes straight into an order (or,
// where the parameters ask for it, waits in the tray for an order that comes later). Tapping in that order always
// wins, so no solver is needed.
import { Rng } from '../rng/rng';
import { NONE, boardsOf, neighbours } from './types';
import type { LevelKind, LevelParams, ShelfLevel, ShelfLevelsConfig, ShelfRules } from './types';
import { replay } from './rules';
import { botOptions, passRate } from './bot';

/** The shelf before any item is dealt: which cells exist, which are covered, how many items each holds */
export interface Frame {
  cols: number;
  rows: number;
  pile?: 1 | -1;
  gap: boolean[];
  cover: boolean[];
  frost: number[];
  /** Per cell of `frost`: finished orders at which it thaws */
  thaw: number[];
  mystery: number[];
  depth: number[];
  items: number;
}

export function paramsFor(cfg: ShelfLevelsConfig, id: number): LevelParams {
  const p = cfg.fixed.find((x) => x.id === id);
  if (!p) throw new Error(`curriculum.json has no parameters for level ${id}`);
  return p;
}

/** The base level `id` is made from; NONE = a level of its own */
export function sourceOf(cfg: ShelfLevelsConfig, id: number): number {
  const c = cfg.copies;
  return !c || id < c.from ? NONE : c.order[(id - c.from) % c.order.length];
}

export function kindOf(cfg: ShelfLevelsConfig, id: number): LevelKind {
  const c = cfg.copies;
  return cfg.labels[c && id >= c.from ? c.from + ((id - c.from) % c.order.length) : id] ?? 'normal';
}

/** How a level made from a base differs from it (curriculum.json `copies`) */
export interface CopyPlan {
  source: number;
  /** Left-right mirror */
  flipX: boolean;
  /** Upside down (each face on its own); not used */
  flipY: boolean;
  /** Item set of the copy */
  set: string;
  /** Pictures dealt round: kind k of the source is drawn as kind (k + shift) mod kinds */
  shift: number;
}

/** Level `id` from `copies.from` on: which base it is and how it differs (null = a level of its own); `src` = the base's item set and kinds */
export function copyPlan(cfg: ShelfLevelsConfig, id: number, src: { set: string; kinds: number }): CopyPlan | null {
  const source = sourceOf(cfg, id);
  const c = cfg.copies;
  if (!c || source === NONE) return null;
  let turn = 0;
  for (let i = c.from; i <= id; i++) if (sourceOf(cfg, i) === source) turn++;
  // the first time mirrored, then in turn; each time the next item set, and after every round of the sets the pictures move on by one
  const set = c.sets[(Math.max(0, c.sets.indexOf(src.set)) + turn) % c.sets.length];
  return { source, flipX: turn % 2 === 1, flipY: false, set, shift: Math.ceil(turn / c.sets.length) % src.kinds };
}

/** Where cell `i` of the source lands in the copy */
function copyCell(cols: number, rows: number, plan: CopyPlan, i: number): number {
  const face = Math.floor(i / (cols * rows));
  const r = Math.floor(i / cols) % rows;
  const c = i % cols;
  return face * cols * rows + (plan.flipY ? rows - 1 - r : r) * cols + (plan.flipX ? cols - 1 - c : c);
}

/** The lean of a mirrored heap: a left-right mirror turns it, and so does turning an even number of rows upside down */
function copyPile(pile: 1 | -1, rows: number, plan: CopyPlan): 1 | -1 {
  return plan.flipX !== (plan.flipY && rows % 2 === 0) ? (pile === 1 ? -1 : 1) : pile;
}

/** The source level moved to its copy's cells: same stacks, orders and solution, so it plays exactly as well */
export function copyLevel(src: ShelfLevel, plan: CopyPlan, id: number, label: LevelKind = src.kind): ShelfLevel {
  const at = (i: number): number => copyCell(src.cols, src.rows, plan, i);
  const list = (l?: number[]): number[] | undefined => (l ? l.map(at).sort((a, b) => a - b) : undefined);
  const cells: (number[] | null)[] = new Array<number[] | null>(src.cells.length).fill(null);
  src.cells.forEach((c, i) => (cells[at(i)] = c ? c.slice() : null));
  const kind = (k: number): number => (k + plan.shift) % src.kinds;
  cells.forEach((c) => c?.forEach((k, i) => (c[i] = kind(k))));
  const out: ShelfLevel = { ...src, id, kind: label, cells, orders: src.orders.map(kind), set: plan.set, ref: src.ref.map(at) };
  const cover = list(src.cover);
  // each number stays with its ice
  const ice = (src.frost ?? []).map((c, i) => [at(c), src.thaw?.[i] ?? 0]).sort((a, b) => a[0] - b[0]);
  const mystery = list(src.mystery);
  if (cover) out.cover = cover;
  if (src.frost) out.frost = ice.map((x) => x[0]);
  if (src.thaw) out.thaw = ice.map((x) => x[1]);
  if (mystery) out.mystery = mystery;
  if (src.cuts && plan.flipX) out.cuts = src.cuts.map((c) => src.cols - 2 - c).sort((a, b) => a - b);
  if (src.rocket !== undefined) out.rocket = at(src.rocket);
  if (src.pile) out.pile = copyPile(src.pile, src.rows, plan);
  return out;
}

export function frameOf(p: LevelParams): Frame {
  const rows = p.rows * (p.sides ?? 1);
  const n = p.cols * rows;
  const gap: boolean[] = [];
  const cover: boolean[] = [];
  const frost: number[] = [];
  const thaw: number[] = [];
  const mystery: number[] = [];
  if (p.map && p.map.length > rows) throw new Error(`level ${p.id}: too many rows`);
  for (let r = 0; r < rows; r++) {
    const line = p.map ? p.map[r] : undefined;
    if (p.map && (line === undefined || line.length !== p.cols)) throw new Error(`level ${p.id}: map row ${r} must have ${p.cols} characters`);
    for (let c = 0; c < p.cols; c++) {
      const ch = line ? line[c] : 'o';
      const ice = ch >= '1' && ch <= '9';
      if (!ice && !'ox?.'.includes(ch)) throw new Error(`level ${p.id}: map character "${ch}"`);
      if (ice) {
        frost.push(gap.length);
        thaw.push(Number(ch));
      }
      if (ch === '?') mystery.push(gap.length);
      gap.push(ch === '.');
      cover.push(ch === 'x' || ice);
    }
  }
  const depth: number[] = new Array<number>(n).fill(0);
  for (let r = 0; r < rows; r++) {
    const rowCells: boolean[] = [];
    for (let c = 0; c < p.cols; c++) rowCells.push(!gap[r * p.cols + c]);
    const boards = boardsOf(p.cols, rowCells, p.cuts);
    const rowDepth = typeof p.depth === 'number' ? p.depth : p.depth[r];
    if (rowDepth === undefined) throw new Error(`level ${p.id}: depth has no row ${r}`);
    boards.forEach(([from, to], b) => {
      const d = typeof rowDepth === 'number' ? rowDepth : rowDepth[b];
      if (!Number.isInteger(d) || d < 1) throw new Error(`level ${p.id}: depth of row ${r} board ${b}`);
      for (let c = from; c <= to; c++) depth[r * p.cols + c] = d;
    });
  }
  let items = 0;
  for (const d of depth) items += d;
  if (mystery.some(i => depth[i] < 2)) throw new Error(`level ${p.id}: mystery needs a second item`);
  if (p.chainIce) {
    const pairs = frost.flatMap((i, a) => neighbours(p.cols, p.rows, i, p.pile).map((n) => [a, frost.indexOf(n)])).filter((x) => x[1] >= 0);
    if (!pairs.length) throw new Error(`level ${p.id}: linked ice needs an adjacent pair`);
    if (pairs.some(([a, b]) => thaw[a] !== thaw[b])) throw new Error(`level ${p.id}: linked ice needs one number per block`);
  }
  if (p.rocket !== undefined && (!depth[p.rocket] || cover[p.rocket] || !cover.includes(true)))
    throw new Error(`level ${p.id}: rocket needs an open spot and a locked target`);
  if (p.magic !== undefined && (!Number.isInteger(p.magic) || p.magic <= 0 || !cover.includes(true)))
    throw new Error(`level ${p.id}: invalid magic box`);
  for (let first = 0; first < n; first += p.cols * p.rows) {
    if (!depth.slice(first, first + p.cols * p.rows).some(Boolean)) throw new Error(`level ${p.id}: empty side`);
  }
  return { cols: p.cols, rows: p.rows, pile: p.pile, gap, cover, frost, thaw, mystery, depth, items };
}

/**
 * The ice that could leave a player with nothing to tap (boards/shelf/README.md "Rules"); NONE = no such ice. Until ice N thaws at most
 * N - 1 orders are finished, the ones on screen lack an item each and the tray, both video places included, has one place
 * free. While the shelf offers more items than all that holds, something is left to tap; only the bag can hold more
 */
export function iceTooLate(f: Frame, rules: ShelfRules): number {
  const hold = rules.boxes * (rules.need - 1) + rules.tray + (rules.trayVideos ?? 0) - 1;
  for (let k = 0; k < f.frost.length; k++) {
    // what can be reached without this ice and any that thaws later
    const shut = f.cover.slice();
    f.frost.forEach((i, j) => (shut[i] = f.thaw[j] >= f.thaw[k]));
    const reach: number[] = [];
    for (let i = 0; i < f.depth.length; i++) if (f.depth[i] > 0 && !shut[i]) reach.push(i);
    let items = 0;
    for (let at = 0; at < reach.length; at++) {
      items += f.depth[reach[at]];
      for (const n of neighbours(f.cols, f.rows, reach[at], f.pile)) {
        if (!shut[n] || f.frost.includes(n)) continue;
        shut[n] = false;
        reach.push(n);
      }
    }
    if (items <= (f.thaw[k] - 1) * rules.need + hold) return f.frost[k];
  }
  return NONE;
}

/** Picks the cells of a solution one by one, opening covers as the rules do; the picker gives NONE when nothing is open */
function picker(f: Frame, rng: Rng, sideRun?: number): (done: number) => number {
  const left = f.depth.slice();
  const cover = f.cover.slice();
  let steps = 0;
  return (done) => {
    f.frost.forEach((i, k) => {
      if (f.thaw[k] <= done) cover[i] = false;
    });
    const open: number[] = [];
    for (let i = 0; i < left.length; i++) if (left[i] > 0 && !cover[i]) open.push(i);
    if (open.length === 0) return NONE;
    // Avoid a solution that needs to turn the shelf after every other tap.
    const side = sideRun ? Math.floor(steps / sideRun) % 2 : 0;
    const local = sideRun ? open.filter(i => Math.floor(i / (f.rows * f.cols)) === side) : open;
    const cell = rng.pick(local.length ? local : open);
    left[cell]--;
    steps++;
    for (const n of neighbours(f.cols, f.rows, cell, f.pile)) if (!f.frost.includes(n)) cover[n] = false;
    return cell;
  };
}

interface Dealt {
  cells: (number[] | null)[];
  orders: number[];
  ref: number[];
}

/**
 * Deal the kinds along a solution (see the top of the file); null when the parameters can't be met. `next` gives the cell
 * of each step, told how many orders are finished by then
 */
function deal(f: Frame, next: (done: number) => number, p: LevelParams, rules: ShelfRules, rng: Rng): Dealt | null {
  if (f.items % rules.need !== 0) throw new Error(`level ${p.id}: ${f.items} items is not a multiple of ${rules.need}`);
  const total = f.items / rules.need;
  if (p.kinds > total) throw new Error(`level ${p.id}: ${p.kinds} kinds but only ${total} orders`);
  // orders not out yet, per kind: as even as the numbers allow, the extra ones on random kinds
  const waiting: number[] = new Array<number>(p.kinds).fill(Math.floor(total / p.kinds));
  const kindIds: number[] = [];
  for (let k = 0; k < p.kinds; k++) kindIds.push(k);
  rng.shuffle(kindIds);
  for (let i = 0; i < total % p.kinds; i++) waiting[kindIds[i]]++;

  const boxes: { kind: number; have: number }[] = [];
  const tray: number[] = [];
  const orders: number[] = [];
  const ref: number[] = [];
  let done = 0;
  const cells: (number[] | null)[] = f.gap.map((g) => (g ? null : []));

  const inTray = (k: number): number => tray.filter((x) => x === k).length;
  const active = (k: number): boolean => boxes.some((b) => b.kind === k);
  const nextOrder = (): number => {
    const left: number[] = [];
    for (let k = 0; k < p.kinds; k++) if (waiting[k] > 0) left.push(k);
    if (left.length === 0) return NONE;
    // an order whose items wait in the tray comes first most of the time, then kinds not on screen
    const held = left.filter((k) => inTray(k) > 0);
    const fresh = left.filter((k) => !active(k));
    const from = held.length > 0 && rng.randf() < 0.75 ? held : fresh.length > 0 ? fresh : left;
    const k = rng.pick(from);
    waiting[k]--;
    orders.push(k);
    return k;
  };
  const settle = (i: number): void => {
    while (boxes[i].kind !== NONE && boxes[i].have >= rules.need) {
      done++;
      const kind = nextOrder();
      boxes[i] = { kind, have: 0 };
      if (kind === NONE) return;
      for (let t = 0; t < tray.length && boxes[i].have < rules.need; ) {
        if (tray[t] === kind) {
          tray.splice(t, 1);
          boxes[i].have++;
        } else t++;
      }
    }
  };
  for (let i = 0; i < rules.boxes; i++) boxes.push({ kind: nextOrder(), have: 0 });

  while (ref.length < f.items) {
    const cell = next(done);
    ref.push(cell);
    const stack = cells[cell];
    if (!stack) return null;
    // kinds that may wait in the tray: an order of theirs is still to come and holds fewer than one order's worth
    const diggable: number[] = [];
    if (p.dig && tray.length < p.dig.peak && rng.randf() < p.dig.rate) {
      for (let k = 0; k < p.kinds; k++) if (waiting[k] > 0 && !active(k) && inTray(k) < rules.need - 1) diggable.push(k);
    }
    if (diggable.length > 0) {
      const k = rng.pick(diggable);
      tray.push(k);
      stack.push(k);
      continue;
    }
    const want: number[] = [];
    for (const b of boxes) if (b.kind !== NONE && b.have < rules.need && want.indexOf(b.kind) < 0) want.push(b.kind);
    if (want.length === 0) return null;
    const k = rng.pick(want);
    // same choice as rules.boxFor: the fullest order that wants it, the leftmost among equals
    let at = NONE;
    for (let i = 0; i < boxes.length; i++) {
      if (boxes[i].kind !== k || boxes[i].have >= rules.need) continue;
      if (at === NONE || boxes[i].have > boxes[at].have) at = i;
    }
    boxes[at].have++;
    stack.push(k);
    settle(at);
  }
  if (tray.length > 0 || boxes.some((b) => b.kind !== NONE) || orders.length !== total) return null;
  return { cells, orders, ref };
}

export interface GenResult {
  level: ShelfLevel;
  /** Candidates built */
  tries: number;
  /** Robot pass rate of the level, when the parameters ask for one */
  pass?: number;
  /** The pass rate is outside the band the parameters ask for */
  off?: boolean;
  /** Most tray slots the reference solution holds at once */
  peak: number;
}

/** One candidate from a seed; null when this seed does not work out */
export function build(p: LevelParams, rules: ShelfRules, seed: number): { level: ShelfLevel; peak: number } | null {
  const rng = new Rng(seed);
  const f = frameOf(p);
  const late = iceTooLate(f, rules);
  if (late !== NONE) throw new Error(`level ${p.id}: the ice on cell ${late} thaws too late, the shelf can run dry before it`);
  const pick = picker(f, rng, p.sideRun);
  let next = pick;
  if (!f.frost.length) {
    // Without ice the whole order is laid out before the deal, which is what the seeds in curriculum.json stand for
    const order: number[] = [];
    while (order.length < f.items) order.push(pick(0));
    if (order.includes(NONE)) throw new Error(`level ${p.id}: some covered cell can never be opened`);
    let at = 0;
    next = () => order[at++];
  }
  const d = deal(f, next, p, rules, rng);
  if (!d) return null;
  const cover: number[] = [];
  f.cover.forEach((c, i) => {
    if (c && !f.frost.includes(i)) cover.push(i);
  });
  const level: ShelfLevel = { id: p.id, kind: p.kind ?? 'normal', cols: p.cols, rows: p.rows, cells: d.cells, orders: d.orders, set: p.set, kinds: p.kinds, ref: d.ref };
  if (cover.length > 0) level.cover = cover;
  if (f.frost.length) {
    level.frost = f.frost;
    level.thaw = f.thaw;
  }
  if (f.mystery.length) level.mystery = f.mystery;
  if (p.sides) level.sides = p.sides;
  if (p.rocket !== undefined) level.rocket = p.rocket;
  if (p.magic) level.magic = p.magic;
  if (p.chainIce) level.chainIce = true;
  if (p.pile) level.pile = p.pile;
  if (p.cuts && p.cuts.length > 0) level.cuts = p.cuts.slice();
  const r = replay(level, rules, level.ref);
  if (!r.ok || r.peak >= rules.tray || r.peak > (p.dig?.peak ?? 0)) return null;
  return { level, peak: r.peak };
}

/** The level for `id` of `fixed`: the same parameters always give the same level. Candidates are measured when `pass` is given */
const dealt = new WeakMap<ShelfLevelsConfig, Map<number, GenResult>>();

export function generate(cfg: ShelfLevelsConfig, id: number): GenResult {
  let memo = dealt.get(cfg);
  if (!memo) dealt.set(cfg, (memo = new Map()));
  const r = memo.get(id) ?? dealLevel(cfg, id);
  memo.set(id, r);
  return { ...r, level: JSON.parse(JSON.stringify(r.level)) as ShelfLevel };
}

function dealLevel(cfg: ShelfLevelsConfig, id: number): GenResult {
  const p = paramsFor(cfg, id);
  if (p.seed !== undefined) {
    const selected = build(p, cfg.rules, p.seed);
    if (!selected) throw new Error(`level ${id}: invalid deal for seed ${p.seed}`);
    return { ...selected, tries: 1 };
  }
  const bot = botOptions(cfg.pick);
  let best: GenResult | null = null;
  let bestGap = Infinity;
  let tries = 0;
  // seeds that fail to build don't count as candidates; the cap keeps a bad parameter set from looping forever
  for (let n = 0; n < cfg.pick.tries * 20 && tries < cfg.pick.tries; n++) {
    const b = build(p, cfg.rules, id * 100003 + n);
    if (!b) continue;
    tries++;
    if (!p.pass) return { level: b.level, tries, peak: b.peak };
    const pass = passRate(b.level, cfg.rules, id * 31 + n, cfg.pick.games, bot);
    const mid = (p.pass[0] + p.pass[1]) / 2;
    const gap = Math.abs(pass - mid);
    if (gap < bestGap) {
      bestGap = gap;
      best = { level: b.level, tries, pass, peak: b.peak, off: pass < p.pass[0] || pass > p.pass[1] };
    }
  }
  if (!best) throw new Error(`level ${id}: no candidate could be built, check its parameters`);
  best.tries = tries;
  return best;
}

/** Estimated seconds to play the level (pace check) */
export function estimateSeconds(cfg: ShelfLevelsConfig, lv: ShelfLevel): number {
  return lv.ref.length * cfg.pace.tapSec;
}

export function paceLimit(cfg: ShelfLevelsConfig, kind: LevelKind): number {
  return cfg.pace[kind];
}
