// A shelf level as its player meets it (boards/shelf/README.md "Key steps"): where does a wrong step make everything after it
// harder, and can the player see it coming?
//   Board    the rules on flat bytes, with an exact answer to "can this position still be won, and with how few places on the tray?"
//   look()   what a player can plan with the screen alone: fronts, glimpses, ice, the three orders, the places left
//   steps()  one good way through the level with every step where a choice does harm later: the measure (steps.ts judges by it)
//   decisions()  the same way with the choices that lose the level at once or later: what the search steers by (design.ts)
import { neighbours } from '../../assets/scripts/core/shelf/types';
import type { ShelfLevel, ShelfRules } from '../../assets/scripts/core/shelf/types';
import { Rng } from '../../assets/scripts/core/rng/rng';

const NO = 255;
/** Front or glimpse that can't be seen, and "nothing there" */
const HIDDEN = -1;
const NONE = -2;

/** What a player weighs when planning; every simulated player gets his own mix around these */
export interface Style {
  order: number;
  item: number;
  seat: number;
  pair: number;
  /** something new comes into sight */
  fresh: number;
  /** a cover comes off */
  bare: number;
  /** one more of a waiting kind is in reach, for the day its order comes */
  like: number;
  last: number;
  /** options this close to the best look equally good */
  same: number;
}
/** Found by letting players with other mixes play 200 narrow deals: this one gets through most often (2026-12-23) */
export const STYLE: Style = { order: 8, item: 4, seat: 2.5, pair: 0.7, fresh: 2.4, bare: 1.5, like: 0.45, last: 5.5, same: 0.5 };

/** Every planning player weighs things differently: one saves places with pairs, another is curious, a third wants bowls filled */
export function styleOf(rng: Rng): Style {
  const f = (x: number, lo = 0.7, hi = 1.3): number => x * (lo + rng.randf() * (hi - lo));
  return {
    order: STYLE.order, item: f(STYLE.item), seat: f(STYLE.seat), pair: f(STYLE.pair, 0.7, 4), fresh: f(STYLE.fresh, 0.3, 1.2), bare: f(STYLE.bare, 0.5, 1.5),
    like: f(STYLE.like, 0.5, 2.5), last: f(STYLE.last), same: f(STYLE.same, 0, 1.5),
  };
}
/** A difference smaller than this is no reason a player would see (a waiting item counts 2.5) */
const PLAIN = 1.5;
/** What only one mix of weights sees can't be called visible: every decision is looked at with these as well */
const VIEWS: Style[] = [1, 2, 3, 4, 5].map((n) => styleOf(new Rng(n * 7717)));

/**
 * What makes the right item better than the one that tempts: it finishes an order in sight (`finish`), gets more wanted items
 * for the same places (`reach`), leaves fewer kinds waiting (`pair`), opens ice or clam (`open`), shows more of what is
 * hidden (`look`), or keeps the last place free (`room`)
 */
/** What shuts a place: ice until enough bowls are filled, a clam until a neighbour is taken */
export type Lock = 'ice' | 'cover';
export type Kind = 'finish' | 'reach' | 'pair' | 'open' | 'look' | 'room';

/** One decision on a route */
export interface Decision {
  /** taps made before it */
  tap: number;
  /** orders finished before it */
  done: number;
  /** items waiting before it */
  tray: number;
  options: number;
  /** nothing on show is wanted; false = which of several equal ones goes into the bowl */
  park: boolean;
  /** options after which the level can still be won */
  wins: number;
  /** options not settled within the budget (counted as lost) */
  open: number;
  /** share of the options taken at first glance that win */
  glance: number;
  /** share of the options the rule of thumb takes that win */
  thumb: number;
  /** share of the best-looking options (planned from the screen) that win */
  sight: number;
  /** share of the options within PLAIN of the best that win */
  plain: number;
  kind?: Kind;
}

/** The first glance mostly loses, planning wins, and the reason is a plain one */
export const isKey = (d: Decision): boolean => d.glance <= 0.5 && d.sight >= 0.75 && d.plain >= 0.75 && d.wins * 2 <= d.options;
export const isGuess = (d: Decision): boolean => d.sight < 0.75 && d.wins < d.options;
export const isTight = (d: Decision): boolean => d.wins * 3 <= d.options;

/** One step where a choice does harm later, on a good way through the level */
export interface Step {
  tap: number;
  done: number;
  tray: number;
  options: number;
  park: boolean;
  harmful: number;
  /** share of what looks best at first sight (first glance, or fills a bowl now) that does harm */
  tempts: number;
  /** share of the options that look best when planned from the screen that do none */
  sight: number;
  /** the screen can't tell, and a wrong pick can't be won any more */
  guess: boolean;
  /** fewest places on the tray that are enough after the best choice, and after the tempting one */
  best: number;
  worst: number;
  /** the player's own steps until it shows, and how many he has to think ahead to see it coming */
  delay: number;
  ahead: number;
  bait?: number;
  right?: number;
  kind?: Kind;
  /** per obstacle: share of what looks best to a player who ignores it that does harm two or more steps later */
  ignored: Partial<Record<Lock, number>>;
}
/** The tempting choice does harm, the harm shows two or more steps later, the reason was on the screen */
export const isStep = (d: Step): boolean => d.tempts >= 0.5 && d.delay >= 2 && d.sight >= 0.75;
/** The obstacle causes a key step: to a player who ignores it the harmful choice looks best */
export const isLocked = (d: Step, what: Lock): boolean => (d.ignored[what] ?? 0) >= 0.5;

interface View {
  a: Int8Array;
  b: Int8Array;
  /** 0 open, 1 clam (front unknown), 2 ice (front and number on show) */
  lock: Uint8Array;
  /** bowls filled when the plan began */
  packed: number;
  kind: Int8Array;
  have: Uint8Array;
  tray: Uint8Array;
  held: number;
  done: number;
  items: number;
  fresh: number;
  bare: number;
}

/** Positions already settled: two 32-bit sums as the key, no strings and no garbage */
class Memo {
  private room = 1 << 12;
  private count = 0;
  private a = new Int32Array(this.room);
  private b = new Int32Array(this.room);
  private v = new Uint8Array(this.room);
  key = 0;
  mark = 0;

  /** 0 = unknown, 1 = can be won, 2 = lost; `key` and `mark` name the position afterwards */
  find(s: Uint8Array, length: number, extra: number): number {
    let x = 0x811c9dc5 ^ extra;
    let y = 0x9e3779b9 + extra;
    for (let i = 0; i < length; i++) {
      x = Math.imul(x ^ s[i], 0x01000193);
      y = Math.imul((y ^ s[i]) + 0x7f4a7c15, 0x5bd1e995);
      y ^= y >>> 15;
    }
    x ^= x >>> 16;
    this.key = x | 0;
    this.mark = y | 0;
    for (let k = x & (this.room - 1); this.v[k]; k = (k + 1) & (this.room - 1)) if (this.a[k] === this.key && this.b[k] === this.mark) return this.v[k];
    return 0;
  }

  put(key: number, mark: number, value: number): void {
    if (++this.count * 2 > this.room) this.grow();
    let k = key & (this.room - 1);
    while (this.v[k] && (this.a[k] !== key || this.b[k] !== mark)) k = (k + 1) & (this.room - 1);
    this.a[k] = key;
    this.b[k] = mark;
    this.v[k] = value;
  }

  private grow(): void {
    const { a, b, v } = this;
    this.room *= 4;
    this.count = 0;
    this.a = new Int32Array(this.room);
    this.b = new Int32Array(this.room);
    this.v = new Uint8Array(this.room);
    for (let i = 0; i < v.length; i++) if (v[i]) this.put(a[i], b[i], v[i]);
  }
}

/** A number of its own for every place, so that a sum names a set of places */
const SALT = Int32Array.from({ length: 256 }, (_, i) => {
  let x = Math.imul(i + 1, 0x9e3779b1);
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return x ^ (x >>> 16);
});

export class Board {
  readonly n: number;
  readonly near: number[][];
  readonly cells: number[][];
  readonly orders: number[];
  readonly need: number;
  /** most items the tray holds without losing */
  readonly cap: number;
  readonly kinds: number;
  readonly total: number;
  private readonly frost: boolean[];
  /** per icy cell the number of filled bowls that thaws it */
  private readonly thaw: number[];
  private readonly icy: number[];
  private readonly linked: boolean;
  private readonly magic: number;
  private readonly mystery: boolean[];
  private readonly boxes: number;
  private readonly B: number;
  private readonly T: number;
  private readonly Q: number;
  private readonly C: number;
  private readonly size: number;
  /** where the sums begin in the row of a plan */
  private readonly E: number;
  private readonly memo = new Memo();
  /** one buffer per depth of the search */
  private readonly pool: Uint8Array[] = [];
  private readonly lists: Int32Array[] = [];
  /** the stacks in one row of bytes, `deepest` per cell */
  private readonly flat: Uint8Array;
  private readonly tall: Uint8Array;
  private readonly deepest: number;
  /** of the position last settled: open fronts and what the orders still take, per kind */
  private readonly show: Int16Array;
  private readonly dem: Int16Array;
  /** no place to spare: `helps` = the cells whose front may go to the tray now */
  private exact = false;
  private readonly helps: Uint8Array;
  states = 0;

  constructor(readonly lv: ShelfLevel, private readonly rules: ShelfRules) {
    this.n = lv.cells.length;
    this.locks = [...(lv.frost?.length ? ['ice' as const] : []), ...(lv.cover?.length ? ['cover' as const] : [])];
    this.near = lv.cells.map((_, i) => neighbours(lv.cols, lv.rows, i, lv.pile).filter((k) => lv.cells[k]));
    this.cells = lv.cells.map((c) => c ?? []);
    this.orders = lv.orders;
    this.total = lv.orders.length;
    this.need = rules.need;
    this.cap = rules.tray - 1;
    this.kinds = lv.kinds;
    this.boxes = rules.boxes;
    this.frost = lv.cells.map((_, i) => !!lv.frost?.includes(i));
    this.thaw = lv.cells.map((_, i) => lv.thaw?.[lv.frost?.indexOf(i) ?? -1] ?? 0);
    this.icy = lv.frost?.slice() ?? [];
    this.linked = !!lv.chainIce;
    this.magic = lv.magic ?? 0;
    this.mystery = lv.cells.map((_, i) => !!lv.mystery?.includes(i));
    this.deepest = Math.max(1, ...this.cells.map((c) => c.length));
    this.flat = new Uint8Array(this.n * this.deepest);
    this.cells.forEach((c, i) => this.flat.set(c, i * this.deepest));
    this.tall = Uint8Array.from(this.cells, (c) => c.length);
    this.show = new Int16Array(lv.kinds);
    this.dem = new Int16Array(lv.kinds);
    this.helps = new Uint8Array(this.n);
    // bytes: taken per cell | kind, have of each order | tray: count, then per kind | next order, done | cover per cell
    this.B = this.n;
    this.T = this.B + rules.boxes * 2;
    this.Q = this.T + 1 + lv.kinds;
    this.C = this.Q + 2;
    this.size = this.C + this.n;
    this.E = this.n * 3 + this.boxes * 2 + this.kinds;
  }

  start(): Uint8Array {
    const s = new Uint8Array(this.size);
    let q = 0;
    for (let b = this.B; b < this.T; b += 2) s[b] = q < this.orders.length ? this.orders[q++] : NO;
    s[this.Q] = q;
    for (const i of this.lv.cover ?? []) s[this.C + i] = 1;
    for (const i of this.lv.frost ?? []) s[this.C + i] = 1;
    return s;
  }

  done(s: Uint8Array): number {
    return s[this.Q + 1];
  }
  held(s: Uint8Array): number {
    return s[this.T];
  }
  won(s: Uint8Array): boolean {
    return s[this.Q + 1] >= this.total;
  }
  lost(s: Uint8Array): boolean {
    return s[this.T] > this.cap;
  }
  open(s: Uint8Array, i: number): boolean {
    return s[i] < this.cells[i].length && !s[this.C + i];
  }
  front(s: Uint8Array, i: number): number {
    return this.cells[i][s[i]];
  }

  boxFor(s: Uint8Array, kind: number): number {
    let best = -1;
    for (let b = this.B; b < this.T; b += 2) if (s[b] === kind && s[b + 1] < this.need && (best < 0 || s[b + 1] > s[best + 1])) best = b;
    return best;
  }

  /** A clam next to a taken item opens; ice waits for its number */
  private tear(s: Uint8Array, i: number): void {
    for (const m of this.near[i]) if (!this.frost[m]) s[this.C + m] = 0;
  }
  /** A bowl was filled: ice whose number is reached thaws, and the Magic Box may open the busiest row */
  private packed(s: Uint8Array): void {
    const done = s[this.Q + 1];
    for (const i of this.icy) if (this.thaw[i] <= done) s[this.C + i] = 0;
    if (!this.magic || this.magic !== done) return;
    let most: number[] = [];
    for (let row = 0; row < this.n; row += this.lv.cols) {
      const shut: number[] = [];
      for (let i = row; i < row + this.lv.cols; i++) if (s[this.C + i]) shut.push(i);
      if (shut.length > most.length) most = shut;
    }
    for (const i of most) this.free(s, i);
  }
  private free(s: Uint8Array, i: number): void {
    s[this.C + i] = 0;
    if (this.linked && this.frost[i]) for (const m of this.near[i]) if (s[this.C + m] && this.frost[m]) this.free(s, m);
  }

  tap(s: Uint8Array, i: number): void {
    const kind = this.cells[i][s[i]++];
    const b = this.boxFor(s, kind);
    this.tear(s, i);
    if (b < 0) {
      s[this.T]++;
      s[this.T + 1 + kind]++;
      return;
    }
    s[b + 1]++;
    while (s[b] !== NO && s[b + 1] >= this.need) {
      s[this.Q + 1]++;
      this.packed(s);
      const next = s[this.Q] < this.orders.length ? this.orders[s[this.Q]++] : NO;
      s[b] = next;
      s[b + 1] = 0;
      if (next === NO) break;
      const have = Math.min(this.need, s[this.T + 1 + next]);
      s[b + 1] = have;
      s[this.T + 1 + next] -= have;
      s[this.T] -= have;
    }
  }

  private count(s: Uint8Array): void {
    const { n, C, flat, tall, deepest, show, dem } = this;
    show.fill(0);
    dem.fill(0);
    for (let b = this.B; b < this.T; b += 2) if (s[b] !== NO) dem[s[b]] += this.need - s[b + 1];
    for (let i = 0; i < n; i++) if (!s[C + i] && s[i] < tall[i]) show[flat[i * deepest + s[i]]]++;
  }

  /** Take what an order wants: that costs nothing and is never worse than waiting. Stops where there are more on show than it takes:
   * which one goes is a choice as well */
  settle(s: Uint8Array, path?: number[], rng?: Rng): void {
    const { n, C, flat, tall, deepest, show, dem } = this;
    this.count(s);
    // round after round until nothing more fits; the same place is looked at again at once
    for (let idle = 0, i = rng ? rng.rangeI(0, n - 1) : 0; idle < n; i = i + 1 === n ? 0 : i + 1) {
      idle++;
      while (s[i] < tall[i] && !s[C + i]) {
        const kind = flat[i * deepest + s[i]];
        if (!dem[kind] || show[kind] > dem[kind]) break;
        const done = s[this.Q + 1];
        const shut = this.shutBy(s, i);
        this.tap(s, i);
        path?.push(i);
        if (shut || s[this.Q + 1] !== done) this.count(s);
        else {
          show[kind]--;
          dem[kind]--;
          if (s[i] < tall[i]) show[flat[i * deepest + s[i]]]++;
        }
        idle = 0;
      }
    }
  }

  /** What can be chosen from in a settled position: the wanted ones there are too many of, else everything on show */
  options(s: Uint8Array): number[] {
    const out: number[] = [];
    let want = NO;
    for (let i = 0; i < this.n; i++) {
      if (!this.open(s, i)) continue;
      const kind = this.cells[i][s[i]];
      if (want === NO && this.boxFor(s, kind) >= 0) {
        want = kind;
        out.length = 0;
        for (let k = 0; k < i; k++) if (this.open(s, k) && this.cells[k][s[k]] === kind) out.push(k);
      }
      if (want === NO || kind === want) out.push(i);
    }
    return out;
  }
  /** Nothing on show is wanted: whatever is tapped has to wait */
  parks(s: Uint8Array, options: readonly number[]): boolean {
    return options.length > 0 && this.boxFor(s, this.cells[options[0]][s[options[0]]]) < 0;
  }

  /** A cover that opens when something is taken beside it */
  private shutBy(s: Uint8Array, i: number): boolean {
    for (const m of this.near[i]) if (s[this.C + m] && !this.frost[m]) return true;
    return false;
  }

  /** The choices in the position just settled, best first: what uncovers a wanted item, then what is like those waiting, then the lower stack. Bit 7: nothing
   * wanted comes to the front by it */
  private ranked(s: Uint8Array, out: Int32Array): number {
    const { n, C, flat, tall, deepest, dem } = this;
    let want = -1;
    for (let i = 0; i < n && want < 0; i++) if (!s[C + i] && s[i] < tall[i] && dem[flat[i * deepest + s[i]]]) want = flat[i * deepest + s[i]];
    // the last free place only helps where something wanted comes to the front by it
    const last = want < 0 && s[this.T] + 1 >= this.cap;
    let count = 0;
    for (let i = 0; i < n; i++) {
      const at = s[i];
      if (s[C + i] || at >= tall[i]) continue;
      const kind = flat[i * deepest + at];
      if (want >= 0 && kind !== want) continue;
      const good = at + 1 < tall[i] && dem[flat[i * deepest + at + 1]] > 0;
      const quiet = want < 0 && !good && !this.shutBy(s, i);
      if (quiet && (last || (this.exact && !this.helps[i]))) continue;
      const v = (good ? 40000 : 0) + (s[this.T + 1 + kind] ? 20000 : 0) + (50 - (tall[i] - at)) * 256 + 255 - i;
      let k = count++;
      while (k > 0 && out[k - 1] >> 8 < v) {
        out[k] = out[k - 1];
        k--;
      }
      out[k] = (v << 8) | (quiet ? 128 : 0) | i;
    }
    return count;
  }

  /**
   * No order on show can be finished with the free places, whatever is hidden or shut: the position is lost. For every order the
   * fewest unwanted items above the ones it still needs (places under a cover count as open, so this never errs)
   */
  private stuck(s: Uint8Array): boolean {
    const { n, flat, tall, deepest, dem, helps } = this;
    const free = this.cap - s[this.T];
    let least = 99;
    for (let b = this.B; b < this.T; b += 2) {
      const kind = s[b];
      if (kind === NO) continue;
      const need = this.need - s[b + 1];
      let one = 99;
      let two = 99;
      let three = 99;
      for (let i = 0; i < n; i++) {
        let over = 0;
        let got = 0;
        const p1 = one;
        const p2 = two;
        for (let k = i * deepest + s[i], end = i * deepest + tall[i]; k < end && over <= free && got < need; k++) {
          if (flat[k] === kind) {
            got++;
            if (got === 1) {
              one = Math.min(one, over);
              two = Math.min(two, p1 + over);
              three = Math.min(three, p2 + over);
            } else if (got === 2) {
              two = Math.min(two, over);
              three = Math.min(three, p1 + over);
            } else three = Math.min(three, over);
          } else if (!dem[flat[k]]) over++;
        }
      }
      const cost = need === 1 ? one : need === 2 ? two : three;
      if (cost > free) continue;
      if (cost < free) {
        this.exact = false;
        return false;
      }
      // just enough places: only what lies above an item this order needs may be parked now
      if (least > free) helps.fill(0);
      least = free;
      for (let i = 0; i < n; i++) {
        let over = 0;
        let got = 0;
        for (let k = i * deepest + s[i], end = i * deepest + tall[i]; k < end && over <= free && got < need; k++) {
          if (flat[k] === kind) {
            const rest = need - ++got;
            if (over + (rest === 0 ? 0 : rest === 1 ? one : two) <= free) helps[i] = 1;
          } else if (!dem[flat[k]]) over++;
        }
      }
    }
    this.exact = true;
    return least > free;
  }

  /** Something an order takes is on show in the position just settled (and there is more of it than it takes) */
  private wanting(): boolean {
    for (let k = 0; k < this.kinds; k++) if (this.dem[k] && this.show[k]) return true;
    return false;
  }

  /** Can this position still be won? Exact; null = not settled within `left` new positions. `s` is changed (settled) */
  winnable(s: Uint8Array, left: { n: number }): boolean | null {
    const r = this.deep(s, left, 0);
    return r === 2 ? null : r === 1;
  }

  /** 0 = lost, 1 = won, 2 = not settled */
  private deep(s: Uint8Array, left: { n: number }, depth: number, quiet = false): 0 | 1 | 2 {
    if (!quiet) {
      if (this.lost(s)) return 0;
      this.settle(s);
      if (this.won(s)) return 1;
      if (s[this.T] >= this.cap && !this.wanting()) return 0;
    }
    // which row the Magic Box opened depends on the moment it fired
    const known = this.memo.find(s, this.magic ? this.size : this.T, s[this.Q]);
    if (known) return known === 1 ? 1 : 0;
    const slot = this.memo.key;
    const mark = this.memo.mark;
    if (quiet) this.count(s);
    if (this.stuck(s)) {
      this.memo.put(slot, mark, 2);
      return 0;
    }
    if (--left.n < 0) return 2;
    this.states++;
    const n = (this.pool[depth] ??= new Uint8Array(this.size));
    const list = (this.lists[depth] ??= new Int32Array(this.n));
    const count = this.ranked(s, list);
    for (let k = 0; k < count; k++) {
      for (let i = 0; i < this.size; i++) n[i] = s[i];
      this.tap(n, list[k] & 127);
      const r = this.deep(n, left, depth + 1, (list[k] & 128) > 0);
      if (r === 0) continue;
      if (r === 1) this.memo.put(slot, mark, 1);
      return r;
    }
    this.memo.put(slot, mark, 2);
    return 0;
  }

  /* ---------- what the screen shows ---------- */

  /** the obstacle the player at play does not see */
  private blind: Lock | null = null;
  private view(s: Uint8Array): View {
    const v: View = {
      a: new Int8Array(this.n), b: new Int8Array(this.n), lock: new Uint8Array(this.n),
      kind: new Int8Array(this.boxes), have: new Uint8Array(this.boxes), tray: s.slice(this.T + 1, this.T + 1 + this.kinds),
      held: s[this.T], done: 0, items: 0, fresh: 0, bare: 0, packed: s[this.Q + 1],
    };
    for (let i = 0; i < this.n; i++) {
      const c = this.cells[i];
      const at = s[i];
      const shut = s[this.C + i];
      // a player who ignores clams plans without the places they shut, one who ignores ice takes what is in it for free
      if (shut && this.blind === 'cover' && !this.frost[i]) {
        v.a[i] = v.b[i] = NONE;
        continue;
      }
      v.lock[i] = shut && !(this.blind === 'ice' && this.frost[i]) ? (this.frost[i] ? 2 : 1) : 0;
      v.a[i] = at >= c.length ? NONE : shut && !this.frost[i] ? HIDDEN : c[at];
      v.b[i] = at + 1 >= c.length ? (shut ? HIDDEN : NONE) : shut || this.mystery[i] ? HIDDEN : c[at + 1];
    }
    for (let k = 0; k < this.boxes; k++) {
      v.kind[k] = s[this.B + k * 2] === NO ? NONE : s[this.B + k * 2];
      v.have[k] = s[this.B + k * 2 + 1];
    }
    return v;
  }

  private copy(v: View): View {
    return { ...v, a: v.a.slice(), b: v.b.slice(), lock: v.lock.slice(), kind: v.kind.slice(), have: v.have.slice(), tray: v.tray.slice() };
  }

  private want(v: View, kind: number): number {
    if (kind < 0) return -1;
    let best = -1;
    for (let k = 0; k < this.boxes; k++) if (v.kind[k] === kind && (best < 0 || v.have[k] > v.have[best])) best = k;
    return best;
  }

  private shift(v: View, i: number): void {
    v.a[i] = v.b[i];
    if (v.b[i] === HIDDEN) v.fresh++;
    v.b[i] = v.b[i] === NONE ? NONE : HIDDEN;
    for (const m of this.near[i]) if (v.lock[m] === 1) this.unlock(v, m);
  }
  private unlock(v: View, m: number): void {
    v.lock[m] = 0;
    v.bare++;
  }

  private take(v: View, i: number): void {
    const kind = v.a[i];
    const box = this.want(v, kind);
    this.shift(v, i);
    if (box < 0) {
      v.tray[kind]++;
      v.held++;
      return;
    }
    v.items++;
    // the next order is not on show: the place is good for nothing more in this plan
    if (++v.have[box] >= this.need) {
      v.done++;
      v.kind[box] = NONE;
      for (const m of this.icy) if (v.lock[m] === 2 && this.thaw[m] <= v.packed + v.done) this.unlock(v, m);
    }
  }

  /** The kind there is more of on show than the orders take, or NONE */
  private many(v: View): number {
    for (let k = 0; k < this.boxes; k++) {
      const kind = v.kind[k];
      if (kind < 0) continue;
      let n = 0;
      for (let m = 0; m < this.boxes; m++) if (v.kind[m] === kind) n += this.need - v.have[m];
      for (let i = 0; i < this.n; i++) if (!v.lock[i] && v.a[i] === kind && --n < 0) return kind;
    }
    return NONE;
  }

  /** Everything the orders take; which of too many goes is left open and named */
  private flow(v: View): number {
    for (;;) {
      const kind = this.many(v);
      let some = false;
      for (let i = 0; i < this.n; i++) {
        if (v.lock[i] || v.a[i] < 0 || v.a[i] === kind || this.want(v, v.a[i]) < 0) continue;
        this.take(v, i);
        some = true;
        break;
      }
      if (!some) return kind;
    }
  }

  /** What speaks for the position a plan ends in, reason by reason */
  private reasons(v: View, w: Style): Record<Kind, number> {
    let pairs = 0;
    for (const c of v.tray) if (c > 1) pairs += c - 1;
    let like = 0;
    if (w.like) for (let i = 0; i < this.n; i++) if (!v.lock[i] && v.a[i] >= 0 && v.tray[v.a[i]] > 0) like++;
    return {
      finish: v.done * w.order, reach: v.items * w.item - v.held * w.seat, pair: pairs * w.pair + like * w.like,
      open: v.bare * w.bare, look: v.fresh * w.fresh, room: v.held >= this.cap && !v.done ? -w.last : 0,
    };
  }

  private worth(v: View, w: Style): number {
    const r = this.reasons(v, w);
    return r.finish + r.reach + r.pair + r.open + r.look + r.room;
  }

  /** The best that can be reached from here with what is on show: how good it looks, and the position */
  private plan(v: View, w: Style): { worth: number; at: View } {
    const kind = this.flow(v);
    let best = { worth: this.worth(v, w), at: v };
    if (kind !== NONE) {
      for (let i = 0; i < this.n; i++) {
        if (v.lock[i] || v.a[i] !== kind) continue;
        const n = this.copy(v);
        this.take(n, i);
        const r = this.plan(n, w);
        if (r.worth > best.worth) best = r;
      }
      return best;
    }
    if (v.held >= this.cap) return best;
    const seen = new Set<number>();
    for (let i = 0; i < this.n; i++) {
      if (v.lock[i] || v.a[i] < 0) continue;
      // only what brings a wanted item in sight within reach
      if (this.want(v, v.b[i]) < 0) continue;
      const mark = v.a[i] * 64 + (v.b[i] + 2) + (this.near[i].some((m) => v.lock[m] === 1) ? 4096 * (i + 1) : 0);
      if (seen.has(mark)) continue;
      seen.add(mark);
      const n = this.copy(v);
      this.take(n, i);
      const r = this.plan(n, w);
      if (r.worth > best.worth) best = r;
    }
    return best;
  }

  /* The same plan on one row of small numbers per depth, for the many times only its worth is asked for:
     a, b, lock per cell | kind, have per order | tray per kind | held, done, items, fresh, bare, packed when the plan began */
  private readonly plans: Int8Array[] = [];
  private readonly marks: Int32Array[] = [];
  private readonly wants: Uint8Array[] = [];
  /** what a plan was worth, by the places taken from (in any order): two sums as the key, `turn` = the question it belongs to */
  private readonly worthOf = new Float64Array(1 << 14);
  private readonly key1 = new Int32Array(1 << 14);
  private readonly key2 = new Int32Array(1 << 14);
  private readonly asked = new Int32Array(1 << 14);
  private turn = 0;
  /** how many further waits a plan may hold: `ahead` asks how far a player has to think */
  private far = 99;
  private sum1 = 0;
  private sum2 = 0;

  private pack(v: View): Int8Array {
    const n = this.n;
    const out = new Int8Array(this.E + 6);
    out.set(v.a, 0);
    out.set(v.b, n);
    out.set(v.lock, n * 2);
    out.set(v.kind, n * 3);
    out.set(v.have, n * 3 + this.boxes);
    out.set(v.tray, n * 3 + this.boxes * 2);
    out.set([v.held, v.done, v.items, v.fresh, v.bare, v.packed], this.E);
    return out;
  }
  private reveal(v: Int8Array, m: number): void {
    v[this.n * 2 + m] = 0;
    v[this.E + 4]++;
  }

  /** `take` on the row */
  private move(v: Int8Array, i: number): void {
    const { n, boxes, E } = this;
    const K = n * 3;
    const H = K + boxes;
    const L = n * 2;
    const kind = v[i];
    this.sum1 = (this.sum1 + SALT[i]) | 0;
    this.sum2 = (this.sum2 + SALT[i + 128]) | 0;
    let box = -1;
    for (let k = 0; k < boxes; k++) if (v[K + k] === kind && (box < 0 || v[H + k] > v[H + box])) box = k;
    v[i] = v[n + i];
    if (v[n + i] === HIDDEN) v[E + 3]++;
    if (v[n + i] !== NONE) v[n + i] = HIDDEN;
    for (const m of this.near[i]) if (v[L + m] === 1) this.reveal(v, m);
    if (box < 0) {
      v[H + boxes + kind]++;
      v[E]++;
      return;
    }
    v[E + 2]++;
    if (++v[H + box] >= this.need) {
      v[E + 1]++;
      v[K + box] = NONE;
      for (const m of this.icy) if (v[L + m] === 2 && this.thaw[m] <= v[E + 5] + v[E + 1]) this.reveal(v, m);
    }
  }

  /** `plan(...).worth` on the row; the same places taken from in another order lead to the same position */
  private score(v: Int8Array, w: Style, depth: number): number {
    const a = this.sum1;
    const b = this.sum2;
    let slot = (a ^ (a >>> 15) ^ b) & 16383;
    for (let tries = 0; tries < 8 && this.asked[slot] === this.turn; tries++, slot = (slot + 1) & 16383) if (this.key1[slot] === a && this.key2[slot] === b) return this.worthOf[slot];
    const worth = this.weigh(v, w, depth);
    this.asked[slot] = this.turn;
    this.key1[slot] = a;
    this.key2[slot] = b;
    this.worthOf[slot] = worth;
    return worth;
  }
  private weigh(v: Int8Array, w: Style, depth: number): number {
    const { n, boxes, kinds, E, show } = this;
    const [K, H, L, P] = [n * 3, n * 3 + boxes, n * 2, n * 3 + boxes * 2];
    const want = (this.wants[depth] ??= new Uint8Array(kinds));
    let many = NONE;
    // everything the orders take; which of too many goes is left open
    for (;;) {
      want.fill(0);
      show.fill(0);
      for (let k = 0; k < boxes; k++) if (v[K + k] >= 0) want[v[K + k]] += this.need - v[H + k];
      for (let i = 0; i < n; i++) if (!v[L + i] && v[i] >= 0) show[v[i]]++;
      many = NONE;
      for (let k = 0; k < boxes && many === NONE; k++) if (v[K + k] >= 0 && show[v[K + k]] > want[v[K + k]]) many = v[K + k];
      let some = false;
      for (let i = 0; i < n && !some; i++) {
        if (v[L + i] || v[i] < 0 || v[i] === many || !want[v[i]]) continue;
        this.move(v, i);
        some = true;
      }
      if (!some) break;
    }
    let pairs = 0;
    for (let k = 0; k < kinds; k++) if (v[P + k] > 1) pairs += v[P + k] - 1;
    let like = 0;
    if (w.like) for (let i = 0; i < n; i++) if (!v[L + i] && v[i] >= 0 && v[P + v[i]] > 0) like++;
    let best = v[E + 1] * w.order + (v[E + 2] * w.item - v[E] * w.seat) + (pairs * w.pair + like * w.like) + v[E + 4] * w.bare + v[E + 3] * w.fresh + (v[E] >= this.cap && !v[E + 1] ? -w.last : 0);
    const next = (this.plans[depth] ??= new Int8Array(E + 6));
    const one = this.sum1;
    const two = this.sum2;
    if (many !== NONE) {
      for (let i = 0; i < n; i++) {
        if (v[L + i] || v[i] !== many) continue;
        next.set(v);
        this.sum1 = one;
        this.sum2 = two;
        this.move(next, i);
        best = Math.max(best, this.score(next, w, depth + 1));
      }
      return best;
    }
    if (v[E] >= this.cap || depth >= this.far) return best;
    const seen = (this.marks[depth] ??= new Int32Array(n));
    let count = 0;
    for (let i = 0; i < n; i++) {
      if (v[L + i] || v[i] < 0) continue;
      // only what brings a wanted item in sight within reach
      const good = v[n + i] >= 0 && want[v[n + i]] > 0;
      if (!good) continue;
      let beside = false;
      for (const m of this.near[i]) if (v[L + m] === 1) beside = true;
      const mark = v[i] * 64 + (v[n + i] + 2) + (beside ? 4096 * (i + 1) : 0);
      let old = false;
      for (let k = 0; k < count && !old; k++) old = seen[k] === mark;
      if (old) continue;
      seen[count++] = mark;
      next.set(v);
      this.sum1 = one;
      this.sum2 = two;
      this.move(next, i);
      best = Math.max(best, this.score(next, w, depth + 1));
    }
    return best;
  }

  private planned(s: Uint8Array, options: readonly number[], w: Style): { worth: number; at: View }[] {
    const v = this.view(s);
    return options.map((o) => {
      const n = this.copy(v);
      this.take(n, o);
      return this.plan(n, w);
    });
  }

  /** How good each option looks to a player who plans with the screen alone */
  look(s: Uint8Array, options: readonly number[], w: Style = STYLE): number[] {
    const v = this.pack(this.view(s));
    const n = new Int8Array(v.length);
    this.turn++;
    return options.map((o) => {
      n.set(v);
      this.sum1 = this.sum2 = 0;
      this.move(n, o);
      return this.score(n, w, 0);
    });
  }

  /* ---------- what a wrong step does later (boards/shelf/README.md, owner 2026-12-23) ---------- */

  /** what shuts places on this board. A mystery mark is no lock: it hides, nothing has to be done for it */
  readonly locks: Lock[];
  /** the same level on a tray with fewer places, each with a memory of its own */
  private readonly tight: Board[] = [];
  /** The fewest places on the tray with which this position can still be won; one more than there are = it is lost */
  least(s: Uint8Array, budget: number): number {
    let least = this.cap + 1;
    for (let c = this.cap; c >= Math.max(1, this.held(s)); c--) {
      const b = c === this.cap ? this : (this.tight[c] ??= new Board(this.lv, { ...this.rules, tray: c + 1 }));
      if (b.winnable(s.slice(), { n: budget }) !== true) break;
      least = c;
    }
    return least;
  }

  /**
   * Every step with a choice on one good way through the level: what looks best at first sight, what it does later, after how many steps of
   * the player's own it shows, and how far one has to think to see it. `rng` = another good way
   */
  steps(rng?: Rng, budget = 60000): { list: Step[]; route: number[]; won: boolean } {
    const s = this.start();
    const [list, route]: [Step[], number[]] = [[], []];
    for (;;) {
      this.settle(s, route);
      if (this.won(s)) return { list, route, won: true };
      const options = this.options(s);
      if (!options.length || this.lost(s)) return { list, route, won: false };
      const needs = options.map((o) => {
        const n = s.slice();
        this.tap(n, o);
        return this.lost(n) ? this.cap + 1 : this.least(n, budget);
      });
      const best = Math.min(...needs);
      if (best > this.cap) return { list, route, won: false };
      // harm: it can't be won any more, or it takes more places than the best way and then at least all but one
      const harm = needs.map((n) => n > best && n >= this.cap - 1);
      const looks = this.look(s, options);
      const top = Math.max(...looks) - STYLE.same;
      if (harm.some(Boolean)) list.push(this.step(s, route.length, options, needs, best, harm));
      // the player goes by what looks best; only what loses the level is left out, so a squeeze is carried on
      const alive = options.filter((_, i) => needs[i] <= this.cap);
      const seen = alive.filter((o) => looks[options.indexOf(o)] >= top);
      const from = seen.length ? seen : alive.filter((o) => needs[options.indexOf(o)] === best);
      const o = rng ? rng.pick(from) : from[0];
      route.push(o);
      this.tap(s, o);
    }
  }

  private step(s: Uint8Array, tap: number, options: readonly number[], needs: readonly number[], best: number, harm: readonly boolean[]): Step {
    const share = (v: readonly number[], same: number, bad: readonly boolean[] = harm): number => {
      const top = Math.max(...v) - same;
      const on = options.map((_, i) => i).filter((i) => v[i] >= top);
      return on.filter((i) => !bad[i]).length / on.length;
    };
    const glance = this.glance(s, options);
    const thumb = this.thumb(s, options);
    const [g, t] = [Math.max(...glance), Math.max(...thumb)];
    const tempting = options.map((_, i) => i).filter((i) => glance[i] === g || thumb[i] === t);
    const bad = tempting.filter((i) => harm[i]);
    const dead = needs.map((n) => n > this.cap);
    const sight = (b?: readonly boolean[]): number => {
      const all = [share(this.look(s, options), STYLE.same, b), ...VIEWS.map((w) => share(this.look(s, options, w), w.same, b))];
      return all.reduce((x, y) => x + y, 0) / all.length;
    };
    const out: Step = {
      tap, done: this.done(s), tray: this.held(s), options: options.length, park: this.parks(s, options), harmful: harm.filter(Boolean).length,
      tempts: bad.length / tempting.length, sight: sight(), guess: dead.some(Boolean) && sight(dead) < 0.75, best, worst: 0, delay: 0, ahead: 0, ignored: {},
    };
    if (out.tempts >= 0.5) {
      // the least bad of the tempting ones, gone on with as well as possible
      const pick = bad.slice().sort((x, y) => needs[x] - needs[y])[0];
      out.bait = options[pick];
      out.worst = needs[pick];
      out.delay = this.shows(s, options[pick], best);
      const looks = this.look(s, options);
      out.right = options[options.map((_, i) => i).filter((i) => !harm[i]).sort((x, y) => looks[y] - looks[x])[0]];
      out.kind = this.kindOf(s, options, harm.map((h) => !h), options.map((_, i) => tempting.includes(i)));
      for (this.far = 0; this.far < 6 && sight() < 0.75; this.far++);
      out.ahead = this.far + 1;
      this.far = 99;
    }
    // who ignores an obstacle walks into it, who sees it does not
    if (out.sight >= 0.75) for (const what of this.locks) {
      this.blind = what;
      const looks = this.look(s, options);
      this.blind = null;
      const led = 1 - share(looks, STYLE.same);
      if (!led) continue;
      const top = Math.max(...looks) - STYLE.same;
      const o = options.map((_, i) => i).filter((i) => harm[i] && looks[i] >= top).sort((x, y) => needs[x] - needs[y])[0];
      if (this.shows(s, options[o], best) >= 2) out.ignored[what] = led;
    }
    return out;
  }

  /** After how many choices of the player's own a wrong step shows: more places in use than the best way ever needs, or the game is lost */
  private shows(s: Uint8Array, o: number, best: number): number {
    const n = s.slice();
    this.tap(n, o);
    for (let steps = 1; ; steps++) {
      if (this.held(n) > best) return steps;
      this.settle(n);
      const options = this.options(n);
      if (this.won(n) || !options.length) return steps;
      const looks = this.look(n, options);
      const needs = options.map((x) => {
        const m = n.slice();
        this.tap(m, x);
        return this.lost(m) ? this.cap + 1 : this.least(m, 60000);
      });
      const least = Math.min(...needs);
      const next = options.map((_, i) => i).filter((i) => needs[i] === least).sort((x, y) => looks[y] - looks[x])[0];
      this.tap(n, options[next]);
    }
  }

  /** The first glance: an item that uncovers a wanted one, else one like those waiting, else any */
  glance(s: Uint8Array, options: readonly number[]): number[] {
    return options.map((i) => {
      const c = this.cells[i];
      const next = !this.mystery[i] && s[i] + 1 < c.length ? c[s[i] + 1] : -1;
      if (next >= 0 && this.boxFor(s, next) >= 0) return 2;
      return s[this.T + 1 + c[s[i]]] ? 1 : 0;
    });
  }

  /**
   * The rule of thumb every player finds after a few levels: the tap that fills a bowl now, of the kind that shows most often. One step,
   * no plan. A hard level is one where this is not enough (blind play of 2026-12-23)
   */
  thumb(s: Uint8Array, options: readonly number[]): number[] {
    const v = this.view(s);
    const front = new Uint8Array(this.kinds);
    for (let i = 0; i < this.n; i++) if (!v.lock[i] && v.a[i] >= 0) front[v.a[i]]++;
    return options.map((o) => {
      const n = this.copy(v);
      this.take(n, o);
      this.flow(n);
      return n.done * 100 + n.items * 10 + front[v.a[o]] + v.tray[v.a[o]];
    });
  }

  /**
   * Ways to play without planning: `glance` above; `like` = whatever is like those waiting, else what uncovers a wanted one;
   * `any` = no matter what; `stay` = always the first place from the top; `thumb` above
   */
  thoughtless(way: Way, s: Uint8Array, options: readonly number[]): number[] {
    if (way === 'thumb') return this.thumb(s, options);
    if (way === 'any') return options.map(() => 0);
    if (way === 'stay') return options.map((i) => -i);
    const g = this.glance(s, options);
    if (way === 'glance') return g;
    return options.map((i, k) => (s[this.T + 1 + this.front(s, i)] ? 2 : g[k] === 2 ? 1 : 0));
  }

  /* ---------- a decision ---------- */

  /** Which options still win; memory is kept between questions of one level */
  fate(s: Uint8Array, options: readonly number[], budget: number): (boolean | null)[] {
    return options.map((o) => {
      const n = s.slice();
      this.tap(n, o);
      return this.winnable(n, { n: budget });
    });
  }

  /** The reason that weighs most between the right option and the best of the tempting ones that lose */
  private kindOf(s: Uint8Array, options: readonly number[], wins: boolean[], tempting: boolean[]): Kind {
    const plans = this.planned(s, options, STYLE);
    const pickOf = (on: (i: number) => boolean): number => options.map((_, i) => i).filter(on).sort((x, y) => plans[y].worth - plans[x].worth)[0];
    const right = this.reasons(plans[pickOf((i) => wins[i])].at, STYLE);
    const bait = this.reasons(plans[pickOf((i) => !wins[i] && tempting[i])].at, STYLE);
    return (Object.keys(right) as Kind[]).sort((x, y) => right[y] - bait[y] - (right[x] - bait[x]))[0];
  }

  /**
   * Every decision on the way of a player who always takes the best-looking option (a winning one among equals). `quick` (for the search):
   * where everything wins that looks good to anybody, the rest is not asked for and counts as winning: that is no moment and no guess
   */
  decisions(budget = 20000, rng?: Rng, stop?: (list: Decision[]) => boolean, quick = false): { list: Decision[]; route: number[]; won: boolean } {
    const s = this.start();
    const list: Decision[] = [];
    const route: number[] = [];
    let started = false;
    for (;;) {
      this.settle(s, route);
      if (this.won(s)) return { list, route, won: true };
      if (s[this.T] >= this.cap + 1) return { list, route, won: false };
      const options = this.options(s);
      if (!options.length) return { list, route, won: false };
      const looks = this.look(s, options);
      const glances = this.glance(s, options);
      const best = Math.max(...looks);
      const first = Math.max(...glances);
      const thumbs = this.thumb(s, options);
      const rule = Math.max(...thumbs);
      let fate: (boolean | null)[] | null = null;
      if (quick && started) {
        const ask = options.filter((_, i) => looks[i] >= best - PLAIN || glances[i] === first || thumbs[i] === rule);
        if (ask.length < options.length && this.fate(s, ask, budget).every((f) => f === true)) fate = options.map(() => true);
      }
      fate ??= this.fate(s, options, budget);
      const wins = fate.map((f) => f === true);
      const share = (on: boolean[]): number => on.filter((x, i) => x && wins[i]).length / on.filter(Boolean).length;
      // the same question to players who weigh things differently: what only one mix of weights sees can't be called visible
      // (nothing to ask where every option wins)
      const safe = wins.every(Boolean);
      const seen = safe ? [1] : VIEWS.map((w) => {
        const l = this.look(s, options, w);
        const top = Math.max(...l) - w.same;
        return share(l.map((x) => x >= top));
      });
      const d: Decision = {
        tap: route.length, done: this.done(s), tray: this.held(s), options: options.length, park: this.parks(s, options), wins: wins.filter(Boolean).length,
        open: fate.filter((f) => f === null).length,
        glance: share(glances.map((g) => g === first)), thumb: share(thumbs.map((g) => g === rule)),
        plain: safe ? 1 : share(looks.map((x) => x >= best - PLAIN)),
        sight: seen.reduce((n, x) => n + x, share(looks.map((l) => l >= best - STYLE.same))) / (seen.length + 1),
      };
      if (isKey(d)) d.kind = this.kindOf(s, options, wins, options.map((_, i) => glances[i] === first));
      list.push(d);
      if (d.park) started = true;
      if (stop?.(list)) return { list, route, won: false };
      const good = options.filter((_, i) => looks[i] >= best - STYLE.same);
      const right = good.filter((o) => wins[options.indexOf(o)]);
      const from = right.length ? right : options.filter((_, i) => wins[i]);
      if (!from.length) return { list, route, won: false };
      const o = rng ? rng.pick(from) : from[0];
      route.push(o);
      this.tap(s, o);
    }
  }

  /* ---------- players, who see the screen only ---------- */

  /** One game; `slip` = chance per decision of a random tap. True = won */
  play(rng: Rng, style: Style | Way, slip = 0, s = this.start(), path?: number[]): boolean {
    for (;;) {
      // in no fixed order: what is free must not hide a choice
      this.settle(s, path, rng);
      if (this.won(s)) return true;
      if (this.lost(s)) return false;
      const options = this.options(s);
      if (!options.length) return false;
      let o: number;
      if (slip > 0 && rng.randf() < slip) o = rng.pick(options);
      else {
        const way = typeof style === 'string';
        const v = way ? this.thoughtless(style, s, options) : this.look(s, options, style);
        const top = Math.max(...v) - (way ? 0 : style.same);
        o = rng.pick(options.filter((_, i) => v[i] >= top));
      }
      this.tap(s, o);
      path?.push(o);
      if (this.lost(s)) return false;
    }
  }
}

export type Way = 'glance' | 'like' | 'any' | 'stay' | 'thumb';

/** Lessons only: games won in percent by a planning player who leaves one decision in ten to chance. A lesson forgives a slip */
export function slips(b: Board, games = 100): number {
  let won = 0;
  for (let g = 0; g < games; g++) {
    const rng = new Rng(7919 + 3000009 + g * 104729 + 1);
    if (b.play(rng, styleOf(rng), 0.1)) won++;
  }
  return Math.round((won * 100) / games);
}
