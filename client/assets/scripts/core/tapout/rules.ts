/**
 * Tap-Out rules, version 2 (boards/tapout/README.md "Rules"): the reference engine every tap-out game can use as is.
 * Pure logic: no cc, no time source, no Math.random. A game draws the events tap() returns.
 */
import { BoardLevel, BoardUnit, DX, DY, dirOf, Role, Size } from './board';

export type Status = 'play' | 'won' | 'lost';
export type Refusal = 'over' | 'gone' | 'patrol' | 'follower' | 'asleep' | 'caged' | 'tied';

export interface Piece {
  role: Role;
  size: Size;
  x: number;
  y: number;
  w: number;
  h: number;
  /** 0 up, 1 right, 2 down, 3 left */
  dir: number;
  gone: boolean;
  /** bomb: bumps left */
  bumps: number;
  asleep: boolean;
  /** counts down (a timer, or a sleeper / tied unit carrying one) */
  timed: boolean;
  /** carries a bomb (a bomb, or a sleeper / tied unit carrying one): every bump it makes or takes costs one */
  bomb: boolean;
  /** seconds left on its countdown */
  seconds: number;
  /** tied: the unit holding its rope while that one is on the board, else -1 */
  rope: number;
  /** train index (leader / follower), else -1 */
  train: number;
  /** cage index while caged, else -1 */
  cage: number;
  /** patrol: lowest and highest x (sideways road) or y (up/down road) of its top-left cell */
  lo: number;
  hi: number;
}

export interface Block {
  x: number;
  y: number;
  dir: number;
  gone: boolean;
}

export interface Cage {
  cells: number[];
  durability: number;
  open: boolean;
}

export type Event =
  | { type: 'refuse'; unit: number; why: Refusal }
  | { type: 'exit'; unit: number; steps: number; chain?: boolean; train?: boolean }
  | { type: 'bump'; unit: number; steps: number; hit: number; block: number }
  | { type: 'trail'; unit: number; steps: number }
  | { type: 'turn'; unit: number }
  | { type: 'wake'; unit: number; auto?: boolean }
  | { type: 'count'; unit: number; bumps: number }
  | { type: 'boom'; unit: number }
  | { type: 'timeout'; unit: number }
  | { type: 'clear'; cell: number }
  | { type: 'leave'; block: number }
  | { type: 'open'; cage: number }
  | { type: 'untie'; unit: number }
  | { type: 'patrol'; unit: number; x: number; y: number; dir: number };

export interface Reach {
  steps: number;
  out: boolean;
  /** unit it stops against, else -1 */
  hit: number;
  /** block it stops against, else -1 */
  block: number;
}

export class Game {
  cols = 0;
  rows = 0;
  units: Piece[] = [];
  blocks: Block[] = [];
  cages: Cage[] = [];
  /** members of each train, leader first, each one behind the one before */
  trains: number[][] = [];
  /** 0 free, unit index + 1, or -(block index + 1) */
  grid = new Int32Array(0);
  hazard = new Uint8Array(0);
  /** closed cage index + 1 on the cell, else 0 */
  cageAt = new Int16Array(0);
  taps = 0;
  outs = 0;
  status: Status = 'play';
  /** the unit that lost the level (bomb or timer), else -1 */
  culprit = -1;

  static from(b: Pick<BoardLevel, 'cols' | 'rows' | 'units' | 'obstacles' | 'overlays'>): Game {
    const g = new Game();
    g.cols = b.cols;
    g.rows = b.rows;
    const n = b.cols * b.rows;
    g.grid = new Int32Array(n);
    g.hazard = new Uint8Array(n);
    g.cageAt = new Int16Array(n);
    const trainIds: number[] = [];
    b.units.forEach((u, i) => {
      const p = piece(u, b.cols, b.rows);
      if (u.train !== undefined && (u.role === 'leader' || u.role === 'follower')) {
        let t = trainIds.indexOf(u.train);
        if (t < 0) {
          t = trainIds.length;
          trainIds.push(u.train);
        }
        p.train = t;
      }
      g.units.push(p);
      g.paint(i, i + 1);
    });
    for (const o of b.obstacles) {
      const k = g.blocks.length;
      g.blocks.push({ x: o.x, y: o.y, dir: dirOf(o.facing), gone: false });
      g.grid[o.y * b.cols + o.x] = -(k + 1);
    }
    for (const o of b.overlays) {
      if (o.type === 'hazard') {
        for (let y = o.y; y < o.y + o.h; y++) for (let x = o.x; x < o.x + o.w; x++) g.hazard[y * b.cols + x] = 1;
        continue;
      }
      const cells: number[] = [];
      for (let y = o.y; y < o.y + o.h; y++) for (let x = o.x; x < o.x + o.w; x++) cells.push(y * b.cols + x);
      const k = g.cages.length;
      g.cages.push({ cells, durability: Math.max(1, o.durability ?? 1), open: false });
      for (const c of cells) g.cageAt[c] = k + 1;
    }
    g.units.forEach((u, i) => {
      const cells = g.cellsOf(u);
      const k = g.cageAt[cells[0]];
      if (k > 0 && cells.every((c) => g.cageAt[c] === k)) u.cage = k - 1;
      if (u.train >= 0 && u.role === 'leader') g.trains[u.train] = g.trainOf(i);
    });
    return g;
  }

  clone(): Game {
    const g = new Game();
    g.cols = this.cols;
    g.rows = this.rows;
    g.units = this.units.map((u) => ({ ...u }));
    g.blocks = this.blocks.map((b) => ({ ...b }));
    g.cages = this.cages.map((c) => ({ cells: c.cells, durability: c.durability, open: c.open }));
    g.trains = this.trains;
    g.grid = this.grid.slice();
    g.hazard = this.hazard.slice();
    g.cageAt = this.cageAt.slice();
    g.taps = this.taps;
    g.outs = this.outs;
    g.status = this.status;
    g.culprit = this.culprit;
    return g;
  }

  /** units still to get out (patrols never count) */
  left(): number {
    let n = 0;
    for (const u of this.units) if (!u.gone && u.role !== 'patrol') n++;
    return n;
  }

  cellsOf(u: { x: number; y: number; w: number; h: number }): number[] {
    const out: number[] = [];
    for (let y = u.y; y < u.y + u.h; y++) for (let x = u.x; x < u.x + u.w; x++) out.push(y * this.cols + x);
    return out;
  }

  /** why tapping unit i does nothing, or null */
  refusal(i: number): Refusal | null {
    const u = this.units[i];
    if (this.status !== 'play') return 'over';
    if (!u || u.gone) return 'gone';
    if (u.role === 'patrol') return 'patrol';
    if (u.role === 'follower') return 'follower';
    if (u.asleep) return 'asleep';
    if (u.cage >= 0) return 'caged';
    if (u.rope >= 0) return 'tied';
    return null;
  }

  /** How far unit i gets in direction d (its facing by default) and what stops it */
  reach(i: number, d = this.units[i].dir): Reach {
    const u = this.units[i];
    const clears = u.role === 'clearer';
    const dx = DX[d];
    const dy = DY[d];
    for (let steps = 0; ; steps++) {
      // the row or column just in front of the body after `steps` cells
      const along = dx !== 0;
      const line = along ? (dx > 0 ? u.x + u.w + steps : u.x - 1 - steps) : dy > 0 ? u.y + u.h + steps : u.y - 1 - steps;
      if (line < 0 || line >= (along ? this.cols : this.rows)) return { steps, out: true, hit: -1, block: -1 };
      const span = along ? u.h : u.w;
      for (let k = 0; k < span; k++) {
        const c = along ? (u.y + k) * this.cols + line : line * this.cols + u.x + k;
        const v = this.grid[c];
        const mine = v === i + 1;
        if ((v !== 0 && !mine) || this.cageAt[c] !== 0 || (this.hazard[c] !== 0 && !clears)) {
          return { steps, out: false, hit: v > 0 ? v - 1 : -1, block: v < 0 ? -v - 1 : -1 };
        }
      }
    }
  }

  /** Tap unit i. Returns what happened, in order; a refused tap changes nothing and is not counted */
  tap(i: number): Event[] {
    const why = this.refusal(i);
    if (why) return [{ type: 'refuse', unit: i, why }];
    this.taps++;
    const ev: Event[] = [];
    const u = this.units[i];
    const r = this.reach(i);
    if (u.role === 'leader') this.moveTrain(i, r, ev);
    else this.moveOne(i, r, ev);
    if (this.status === 'play') this.afterTap(ev);
    return ev;
  }

  /** Real time passes (the game calls this every frame while the level is running; nothing runs before the first tap) */
  elapse(sec: number): Event[] {
    if (this.status !== 'play' || this.taps === 0 || sec <= 0) return [];
    const ev: Event[] = [];
    this.units.forEach((u, i) => {
      if (u.gone || !u.timed || this.status !== 'play') return;
      u.seconds -= sec;
      if (u.seconds <= 0) {
        u.seconds = 0;
        this.status = 'lost';
        this.culprit = i;
        ev.push({ type: 'timeout', unit: i });
      }
    });
    return ev;
  }

  /** Can unit i leave the board with one tap right now? */
  canExit(i: number): boolean {
    return this.refusal(i) === null && this.reach(i).out;
  }

  /**
   * Nothing the player can tap changes the board any more (no unit moves, no turner turns into a free way, no patrol can
   * step). The game offers a booster or a restart. Sleepers are woken before this can happen.
   */
  stuck(): boolean {
    if (this.status !== 'play') return false;
    return !this.canProgress();
  }

  // ---------------------------------------------------------------------------------------------------------------

  private paint(i: number, v: number): void {
    for (const c of this.cellsOf(this.units[i])) this.grid[c] = v;
  }

  private trainOf(leader: number): number[] {
    const out = [leader];
    const t = this.units[leader].train;
    for (;;) {
      const last = this.units[out[out.length - 1]];
      const next = this.units.findIndex(
        (f, j) => f.train === t && f.role === 'follower' && !out.includes(j) && f.x + DX[f.dir] === last.x && f.y + DY[f.dir] === last.y,
      );
      if (next < 0) return out;
      out.push(next);
    }
  }

  private moveOne(i: number, r: Reach, ev: Event[]): void {
    const u = this.units[i];
    const x0 = u.x;
    const y0 = u.y;
    if (u.role === 'clearer') this.clearWay(i, r, ev);
    if (r.out) {
      this.paint(i, 0);
      u.gone = true;
      this.outs++;
      ev.push({ type: 'exit', unit: i, steps: r.steps });
      this.chain({ x: x0, y: y0, w: u.w, h: u.h, dir: u.dir }, ev);
      return;
    }
    this.paint(i, 0);
    u.x += DX[u.dir] * r.steps;
    u.y += DY[u.dir] * r.steps;
    this.paint(i, i + 1);
    ev.push({ type: 'bump', unit: i, steps: r.steps, hit: r.hit, block: r.block });
    this.bumped(i, r.hit, ev);
    if (this.status === 'play' && u.role === 'turner') {
      u.dir = (u.dir + 2) % 4;
      ev.push({ type: 'turn', unit: i });
    }
  }

  /** The leader moves like a plain unit; the train follows its trail, round corners, and leaves the same way */
  private moveTrain(i: number, r: Reach, ev: Event[]): void {
    const members = this.trains[this.units[i].train] ?? [i];
    const lead = this.units[i];
    if (r.out) {
      for (const m of members) {
        this.paint(m, 0);
        this.units[m].gone = true;
        this.outs++;
        ev.push({ type: 'exit', unit: m, steps: r.steps, ...(m === i ? {} : { train: true }) });
      }
      return;
    }
    if (r.steps > 0) {
      const trail: number[] = [];
      for (let s = r.steps; s >= 1; s--) trail.push((lead.y + DY[lead.dir] * s) * this.cols + lead.x + DX[lead.dir] * s);
      for (const m of members) trail.push(this.units[m].y * this.cols + this.units[m].x);
      for (const m of members) this.paint(m, 0);
      members.forEach((m, j) => {
        const f = this.units[m];
        f.x = trail[j] % this.cols;
        f.y = Math.floor(trail[j] / this.cols);
        if (j > 0) {
          const ahead = trail[j - 1];
          const ax = ahead % this.cols;
          const ay = Math.floor(ahead / this.cols);
          f.dir = ax > f.x ? 1 : ax < f.x ? 3 : ay > f.y ? 2 : 0;
        }
        this.paint(m, m + 1);
      });
      ev.push({ type: 'trail', unit: i, steps: r.steps });
    }
    ev.push({ type: 'bump', unit: i, steps: r.steps, hit: r.hit, block: r.block });
    this.bumped(i, r.hit, ev);
  }

  /** a bump: bombs on either side lose one, a sleeper that was run into wakes */
  private bumped(i: number, hit: number, ev: Event[]): void {
    if (this.units[i].bomb) this.hurt(i, ev);
    if (hit < 0) return;
    const h = this.units[hit];
    if (h.bomb) this.hurt(hit, ev);
    if (h.asleep && this.status === 'play') {
      h.asleep = false;
      ev.push({ type: 'wake', unit: hit });
    }
  }

  private hurt(k: number, ev: Event[]): void {
    const u = this.units[k];
    u.bumps--;
    ev.push({ type: 'count', unit: k, bumps: u.bumps });
    if (u.bumps <= 0 && this.status === 'play') {
      this.status = 'lost';
      this.culprit = k;
      ev.push({ type: 'boom', unit: k });
    }
  }

  /** the clearer removes every hazard cell its body passes over on this tap */
  private clearWay(i: number, r: Reach, ev: Event[]): void {
    const u = this.units[i];
    const far = r.out ? Math.max(this.cols, this.rows) : r.steps;
    for (let s = 1; s <= far; s++) {
      const x = u.x + DX[u.dir] * s;
      const y = u.y + DY[u.dir] * s;
      for (let yy = y; yy < y + u.h; yy++) {
        for (let xx = x; xx < x + u.w; xx++) {
          if (xx < 0 || yy < 0 || xx >= this.cols || yy >= this.rows) continue;
          const c = yy * this.cols + xx;
          if (this.hazard[c]) {
            this.hazard[c] = 0;
            ev.push({ type: 'clear', cell: c });
          }
        }
      }
    }
  }

  /** plain units right behind a unit that just left (same lane, same width, same facing) follow it out in the same tap */
  private chain(rect: { x: number; y: number; w: number; h: number; dir: number }, ev: Event[]): void {
    for (;;) {
      const d = rect.dir;
      const cells: number[] = [];
      if (d === 0 || d === 2) {
        const y = d === 0 ? rect.y + rect.h : rect.y - 1;
        if (y < 0 || y >= this.rows) return;
        for (let x = rect.x; x < rect.x + rect.w; x++) cells.push(y * this.cols + x);
      } else {
        const x = d === 1 ? rect.x - 1 : rect.x + rect.w;
        if (x < 0 || x >= this.cols) return;
        for (let y = rect.y; y < rect.y + rect.h; y++) cells.push(y * this.cols + x);
      }
      const j = this.grid[cells[0]] - 1;
      if (j < 0 || cells.some((c) => this.grid[c] - 1 !== j)) return;
      const v = this.units[j];
      const sameLane = d === 0 || d === 2 ? v.x === rect.x && v.w === rect.w : v.y === rect.y && v.h === rect.h;
      if (v.role !== 'plain' || v.dir !== d || v.cage >= 0 || !sameLane) return;
      const r = this.reach(j);
      if (!r.out) return;
      const next = { x: v.x, y: v.y, w: v.w, h: v.h, dir: d };
      this.paint(j, 0);
      v.gone = true;
      this.outs++;
      ev.push({ type: 'exit', unit: j, steps: r.steps, chain: true });
      rect = next;
    }
  }

  private afterTap(ev: Event[]): void {
    this.openCages(ev);
    this.untie(ev);
    this.settleBlocks(ev);
    this.stepPatrols(ev);
    this.settleBlocks(ev);
    this.autoWake(ev);
    if (this.left() === 0) this.status = 'won';
  }

  private openCages(ev: Event[]): void {
    this.cages.forEach((c, k) => {
      if (c.open || this.outs < c.durability) return;
      c.open = true;
      for (const cell of c.cells) this.cageAt[cell] = 0;
      for (const u of this.units) if (u.cage === k) u.cage = -1;
      ev.push({ type: 'open', cage: k });
    });
  }

  /** a rope comes off once the unit holding it is out */
  private untie(ev: Event[]): void {
    this.units.forEach((u, i) => {
      if (u.gone || u.rope < 0 || !this.units[u.rope].gone) return;
      u.rope = -1;
      ev.push({ type: 'untie', unit: i });
    });
  }

  private lineFree(x: number, y: number, d: number): boolean {
    for (let cx = x + DX[d], cy = y + DY[d]; cx >= 0 && cy >= 0 && cx < this.cols && cy < this.rows; cx += DX[d], cy += DY[d]) {
      const c = cy * this.cols + cx;
      if (this.grid[c] !== 0 || this.hazard[c] !== 0 || this.cageAt[c] !== 0) return false;
    }
    return true;
  }

  /** every block whose line to the edge is free leaves along its heading; one leaving can free the next */
  private settleBlocks(ev: Event[]): void {
    for (let again = true; again; ) {
      again = false;
      this.blocks.forEach((b, k) => {
        if (b.gone || !this.lineFree(b.x, b.y, b.dir)) return;
        b.gone = true;
        this.grid[b.y * this.cols + b.x] = 0;
        ev.push({ type: 'leave', block: k });
        again = true;
      });
    }
  }

  /** the cells a patrol would enter stepping one cell in direction d, or null at the end of its road */
  private patrolNext(u: Piece, d: number): number[] | null {
    const sideways = d % 2 === 1;
    const pos = (sideways ? u.x : u.y) + (d === 1 || d === 2 ? 1 : -1);
    if (pos < u.lo || pos > u.hi) return null;
    const moved = { x: u.x + DX[d], y: u.y + DY[d], w: u.w, h: u.h };
    return this.cellsOf(moved).filter((c) => !this.cellsOf(u).includes(c));
  }

  private cellFree(c: number): boolean {
    return this.grid[c] === 0 && this.hazard[c] === 0 && this.cageAt[c] === 0;
  }

  /** each patrol steps one cell along its road; at the end it walks back; if the next cell is taken it turns back */
  private stepPatrols(ev: Event[]): void {
    this.units.forEach((u, i) => {
      if (u.gone || u.role !== 'patrol') return;
      let next = this.patrolNext(u, u.dir);
      if (next === null) {
        u.dir = (u.dir + 2) % 4;
        next = this.patrolNext(u, u.dir);
      }
      if (next === null || !next.every((c) => this.cellFree(c))) {
        u.dir = (u.dir + 2) % 4;
        ev.push({ type: 'patrol', unit: i, x: u.x, y: u.y, dir: u.dir });
        return;
      }
      this.paint(i, 0);
      u.x += DX[u.dir];
      u.y += DY[u.dir];
      this.paint(i, i + 1);
      ev.push({ type: 'patrol', unit: i, x: u.x, y: u.y, dir: u.dir });
    });
  }

  private canProgress(): boolean {
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      if (u.gone) continue;
      if (u.role === 'patrol') {
        const ways = [u.dir, (u.dir + 2) % 4].map((d) => this.patrolNext(u, d));
        if (ways.some((w) => w !== null && w.every((c) => this.cellFree(c)))) return true;
        continue;
      }
      if (this.refusal(i)) continue;
      const r = this.reach(i);
      if (r.out || r.steps > 0) return true;
      if (u.role === 'turner') {
        const back = this.reach(i, (u.dir + 2) % 4);
        if (back.out || back.steps > 0) return true;
      }
    }
    return false;
  }

  /** a sleeper nobody can run into any more wakes by itself, so it never locks a level */
  private autoWake(ev: Event[]): void {
    if (!this.units.some((u) => !u.gone && u.asleep) || this.canProgress()) return;
    this.units.forEach((u, i) => {
      if (u.gone || !u.asleep) return;
      u.asleep = false;
      ev.push({ type: 'wake', unit: i, auto: true });
    });
  }
}

function piece(u: BoardUnit, cols: number, rows: number): Piece {
  const dir = dirOf(u.facing);
  const p: Piece = {
    role: u.role,
    size: u.size,
    x: u.x,
    y: u.y,
    w: u.w,
    h: u.h,
    dir,
    gone: false,
    bomb: u.role === 'bomb' || ((u.role === 'sleeper' || u.role === 'tied') && u.bumps !== undefined),
    bumps: u.role === 'bomb' || ((u.role === 'sleeper' || u.role === 'tied') && u.bumps !== undefined) ? Math.max(1, Math.min(5, u.bumps ?? 3)) : 0,
    asleep: u.role === 'sleeper',
    timed: u.role === 'timer' || ((u.role === 'sleeper' || u.role === 'tied') && u.seconds !== undefined),
    seconds: Math.max(1, u.seconds ?? 120),
    rope: u.role === 'tied' && u.rope !== undefined && u.rope >= 0 ? u.rope : -1,
    train: -1,
    cage: -1,
    lo: 0,
    hi: 0,
  };
  if (u.role === 'patrol') {
    // the road: the body's own cells and the path's end points, along its axis
    const sideways = dir % 2 === 1;
    const pts = (u.path ?? []).map(([x, y]) => (sideways ? x : y));
    const from = sideways ? u.x : u.y;
    const len = sideways ? u.w : u.h;
    const lo = Math.min(from, ...pts);
    const hi = Math.max(from + len - 1, ...pts);
    p.lo = Math.max(0, lo);
    p.hi = Math.min((sideways ? cols : rows) - len, hi - len + 1);
  }
  return p;
}
