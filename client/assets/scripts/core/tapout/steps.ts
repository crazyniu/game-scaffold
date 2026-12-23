/**
 * Key steps of a tap-out level: how hard it is (docs/02 6.0.2; owner 2026-12-23: 「难度是难在了用户走错一步，他以后都不好走。难度是难在让用户
 * 考虑好往后怎么走。」). Not how often a robot wins: at every step where there is a choice the board says what the choice that
 * looks best does to the steps after it.
 *
 *  - tempting: the bump that lets the most out at once; the countdown with the lowest number; what is free, first;
 *  - harm, against the best choice: `dead` (cannot be won any more), or squeezed: `clock` (clearly fewer seconds a tap up to
 *    the tightest countdown), `bomb` (it shows 1 from now on and bumps are still to come), `detour` (more bumps to make);
 *  - delay: the player's own taps until it shows. Harm at once is a slip, not a thought (DELAY);
 *  - ahead: how far one has to look: pieces in the ring that locks, hits the bomb still has to take, pieces in the way of
 *    the countdown that runs out;
 *  - seen: that reason is on the screen. If not, the step is a guess and the level is at fault;
 *  - by: the kinds of piece that cause it: without them the same choice does no harm.
 */
import { rescue } from './focus';
import { lostForSure, sweep, SWEEPS } from './moments';
import { lowest, orders, Plan, stirring, THINK } from './players';
import { Game } from './rules';
import { exits, solve } from './solver';
import { Rng } from '../rng/rng';

export type Harm = 'dead' | 'clock' | 'bomb' | 'detour';
export type Cause = 'block' | 'cage' | 'sleeper' | 'patrol' | 'mud' | 'turner' | 'train' | 'bomb' | 'timer';
export const CAUSES: readonly Cause[] = ['block', 'cage', 'sleeper', 'patrol', 'mud', 'turner', 'train', 'bomb', 'timer'];

export interface KeyStep {
  /** taps of the way before it */
  at: number;
  /** what tempts: a bump, the lowest countdown, whatever is free */
  kind: 'bump' | 'order' | 'sweep';
  right: number;
  /** the tempting piece; -1 for `sweep` */
  wrong: number;
  harm: Harm;
  delay: number;
  ahead: number;
  seen: boolean;
  by: Cause[];
}

/** harm that shows after fewer of the player's own taps is a slip, not a thought */
export const DELAY = 2;
/** a ring of pieces that wait for each other shows on the board up to this length */
const RING = 6;
/** squeezed: at most this share of the seconds a tap, and less than TIGHT seconds */
const SQUEEZED = 0.8;
const TIGHT = 1.4 * THINK;
const OPT = { cap: 1200, secPerTap: THINK };

const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];

interface Outlook {
  /** seconds a tap may take at the tightest countdown; Infinity without one */
  room: number;
  /** bumps still to make */
  bumps: number;
  /** per bomb: what it shows when it leaves */
  spare: Map<number, number>;
  taps: number[];
}

/** what a way through asks from here */
function read(start: Game, taps: number[]): Outlook | null {
  const g = start.clone();
  let room = Infinity;
  let bumps = 0;
  const spare = new Map<number, number>();
  const secs = start.units.map((u) => u.seconds);
  for (const [k, i] of taps.entries()) {
    if (!g.canExit(i)) bumps++;
    const was = g.units.map((u) => u.gone);
    g.tap(i);
    g.units.forEach((u, j) => {
      if (!u.gone || was[j]) return;
      if (u.timed && k > 0) room = Math.min(room, secs[j] / k);
      if (u.bomb) spare.set(j, u.bumps);
    });
    g.elapse(THINK);
  }
  return g.status === 'won' ? { room, bumps, spare, taps } : null;
}

/** goes on with the taps of a way that was meant for another position as far as they fit here, then with the solver */
function follow(start: Game, hint: number[]): number[] | null {
  const g = start.clone();
  const taps: number[] = [];
  for (const i of hint) {
    if (g.status !== 'play') break;
    if (g.units[i].gone || g.refusal(i)) continue;
    g.tap(i);
    taps.push(i);
    g.elapse(THINK);
  }
  if (g.status === 'won') return taps;
  if (g.status !== 'play') return null;
  const rest = solve(g, OPT);
  return rest.won ? taps.concat(rest.taps) : null;
}

/** the best that is still possible from here over every order of the countdowns; null = nothing found. `hint`: taps of the way */
function outlook(g: Game, hint: number[]): Outlook | null {
  if (g.status === 'won') return { room: Infinity, bumps: 0, spare: new Map(), taps: [] };
  if (g.status !== 'play') return null;
  const all: Outlook[] = [];
  const add = (taps: number[]): void => {
    const o = read(g, taps);
    if (o) all.push(o);
  };
  const same = follow(g, hint);
  if (same) add(same);
  const clocks = g.units.map((u, i) => (u.timed && !u.gone ? i : -1)).filter((i) => i >= 0).sort((a, b) => g.units[a].seconds - g.units[b].seconds);
  const dead = new Set<string>();
  for (const order of orders(clocks)) {
    const t = g.clone();
    const taps: number[] = [];
    let key = '';
    let ok = true;
    for (const c of order) {
      key += `,${c}`;
      if (dead.has(key)) ok = false;
      else if (!t.units[c].gone && !rescue(t, c, taps, OPT)) {
        dead.add(key);
        ok = false;
      }
      if (!ok) break;
    }
    if (!ok) continue;
    const rest = solve(t, OPT);
    if (rest.won) add(taps.concat(rest.taps));
  }
  if (!all.length || clocks.length) {
    const s = solve(g, OPT);
    if (s.won) add(s.taps);
  }
  if (!all.length) return null;
  const spare = new Map<number, number>();
  for (const o of all) for (const [k, v] of o.spare) spare.set(k, Math.max(v, spare.get(k) ?? 0));
  const best = all.reduce((a, b) => (b.room > a.room ? b : a));
  return { room: best.room, bumps: Math.min(...all.map((o) => o.bumps)), spare, taps: best.taps };
}

/** what tapping on from a lost position looks like: whatever is free, then the bump that frees the most; taps until it is over */
function until(start: Game): number {
  const g = start.clone();
  for (let k = 0; k < start.units.length * 2; k++) {
    if (g.status !== 'play') return k;
    const e = exits(g);
    if (e.length) {
      const c = lowest(g);
      g.tap(e.includes(c) ? c : e[0]);
    } else {
      const next = freeing(g);
      if (!next.length) return k;
      g.tap(next[0].i);
    }
    g.elapse(THINK);
  }
  return start.units.length * 2;
}

/** bumps that let somebody out at once, the most first */
function freeing(g: Game): { i: number; frees: number }[] {
  const before = new Set(exits(g));
  const out: { i: number; frees: number }[] = [];
  for (const i of stirring(g)) {
    const t = g.clone();
    t.tap(i);
    // a bomb that shows 1 and goes off with this very bump tempts nobody
    if (t.status === 'lost') continue;
    const frees = t.status === 'won' ? 99 : exits(t).filter((k) => !before.has(k)).length;
    if (frees) out.push({ i, frees });
  }
  return out.sort((a, b) => b.frees - a.frees);
}

/** what piece i waits for: pieces in its lane, those a small animal in its lane waits for, the clearer of mud in it */
function waits(g: Game, i: number): number[] {
  const u = g.units[i];
  const out = new Set<number>();
  const lane = (x: number, y: number, w: number, h: number, d: number, deep: number): void => {
    for (let s = 1; ; s++) {
      let inside = false;
      for (let b = y; b < y + h; b++) {
        for (let a = x; a < x + w; a++) {
          const [cx, cy] = [a + DX[d] * s, b + DY[d] * s];
          if (cx < 0 || cy < 0 || cx >= g.cols || cy >= g.rows) continue;
          inside = true;
          const c = cy * g.cols + cx;
          const v = g.grid[c];
          if (v > 0 && v !== i + 1) out.add(v - 1);
          else if (v < 0 && deep < 4) lane(g.blocks[-v - 1].x, g.blocks[-v - 1].y, 1, 1, g.blocks[-v - 1].dir, deep + 1);
          if (g.hazard[c] && u.role !== 'clearer') g.units.forEach((m, k) => {
            if (!m.gone && m.role === 'clearer') out.add(k);
          });
        }
      }
      if (!inside) return;
    }
  };
  lane(u.x, u.y, u.w, u.h, u.dir, 0);
  return Array.from(out).filter((k) => g.units[k].role !== 'patrol');
}

/** the shortest ring of pieces waiting for each other with i in it; 0 = none up to RING */
function ring(g: Game, i: number): number {
  let edge = [i];
  const seen = new Set<number>([i]);
  for (let d = 1; d <= RING; d++) {
    const next: number[] = [];
    for (const j of edge) for (const k of waits(g, j)) {
      if (k === i) return d;
      if (!seen.has(k)) {
        seen.add(k);
        next.push(k);
      }
    }
    edge = next;
  }
  return 0;
}

/** pieces in a row that have to go before i can */
function depth(g: Game, i: number, seen: Set<number> = new Set()): number {
  if (g.units[i].gone || seen.has(i)) return 0;
  seen.add(i);
  let d = 0;
  for (const k of waits(g, i)) d = Math.max(d, 1 + depth(g, k, seen));
  return d;
}

/** the position without one kind of piece */
export function strip(g: Game, kind: Cause): Game | null {
  const t = g.clone();
  let any = false;
  if (kind === 'block') t.blocks.forEach((b) => {
    if (b.gone) return;
    any = b.gone = true;
    t.grid[b.y * t.cols + b.x] = 0;
  });
  else if (kind === 'cage') {
    any = t.cages.some((c) => !c.open);
    for (const c of t.cages) c.open = true;
    t.cageAt.fill(0);
    for (const u of t.units) u.cage = -1;
  } else if (kind === 'mud') {
    any = t.hazard.some((h) => h !== 0);
    t.hazard.fill(0);
  }
  t.units.forEach((u) => {
    if (u.gone) return;
    if (kind === 'patrol' && u.role === 'patrol') {
      for (const c of t.cellsOf(u)) t.grid[c] = 0;
      any = u.gone = true;
    } else if (kind === 'sleeper' && u.asleep) {
      u.asleep = false;
      any = true;
    } else if (kind === 'turner' && u.role === 'turner') {
      u.role = 'plain';
      any = true;
    } else if (kind === 'train' && u.train >= 0) {
      u.role = 'plain';
      u.train = -1;
      any = true;
    } else if (kind === 'bomb' && u.bomb) {
      u.bomb = false;
      any = true;
    } else if (kind === 'timer' && u.timed) {
      u.timed = false;
      any = true;
    }
  });
  return any ? t : null;
}

type Act = (g: Game) => Game | null;
const tapping = (i: number): Act => (g) => {
  const t = g.clone();
  t.tap(i);
  t.elapse(THINK);
  return t;
};
const rescuing = (i: number): Act => (g) => {
  const t = g.clone();
  if (g.units[i].gone) return t;
  return rescue(t, i, [], OPT) ? t : null;
};

/** what the tempting choice does against the best one; null = no harm */
function harmOf(right: Outlook, after: Game | null, hint: number[], extra = 0): { harm: Harm; look: Outlook | null; bomb: number } | null {
  const look = after ? outlook(after, hint) : null;
  if (!look) return { harm: 'dead', look, bomb: -1 };
  for (const [k, v] of look.spare) {
    // shows 1 from now on, and there are bumps to make before it is out
    if (v === 1 && (right.spare.get(k) ?? 1) > 1 && after!.units[k].bumps === 1 && look.taps.findIndex((t) => !after!.canExit(t)) >= 0) return { harm: 'bomb', look, bomb: k };
  }
  if (look.room < SQUEEZED * right.room && look.room < TIGHT) return { harm: 'clock', look, bomb: -1 };
  if (look.bumps >= right.bumps + 2 + extra) return { harm: 'detour', look, bomb: -1 };
  return null;
}

/** which kinds cause it: without them the same choice does no harm */
function causes(g: Game, right: Act, wrong: Act, hint: number[], extra = 0): Cause[] {
  return CAUSES.filter((kind) => {
    const s = strip(g, kind);
    if (!s) return false;
    // a turner without its turn may face the way it cannot go: then it is what the step is about
    const r = right(s);
    const best = r && outlook(r, hint);
    return !best || !harmOf(best, wrong(s), hint, extra);
  });
}

/** taps until the harm shows on the way that is left */
function shows(after: Game, h: { harm: Harm; look: Outlook | null; bomb: number }): number {
  if (h.harm === 'dead' || !h.look) return until(after);
  const g = after.clone();
  for (const [k, i] of h.look.taps.entries()) {
    if (h.harm !== 'clock' && !g.canExit(i)) return k + 1;
    const was = g.units.map((u) => u.gone);
    g.tap(i);
    if (h.harm === 'clock' && g.units.some((u, j) => u.gone && !was[j] && u.timed && k > 0 && after.units[j].seconds / k <= h.look!.room + 1e-6)) return k + 1;
    g.elapse(THINK);
  }
  return h.look.taps.length;
}

/** the key steps met on a way through, guesses (`seen` false) and slips (`delay` below DELAY) included */
export function keySteps(start: Game, plan: Plan): KeyStep[] {
  const out: KeyStep[] = [];
  const g = start.clone();
  const told = new Set<string>();
  let left = g.units.filter((u) => u.timed).length + 1;
  plan.taps.forEach((tap, at) => {
    const rest = plan.taps.slice(at + 1);
    const clocks = g.units.map((u, i) => (u.timed && !u.gone ? i : -1)).filter((i) => i >= 0);
    if (clocks.length < left && clocks.length > 0) {
      left = clocks.length;
      const next = plan.order.find((i) => !g.units[i].gone) ?? lowest(g);
      const hint = plan.taps.slice(at);
      const right = outlook(g, hint);
      const low = lowest(g);
      const clock = stageStep(g, right, next, low, hint);
      if (clock) out.push({ at, ...clock });
    }
    if (!g.canExit(tap)) {
      const free = freeing(g);
      const mine = free.find((f) => f.i === tap)?.frees ?? 0;
      const others = free.filter((f) => f.i !== tap && f.frees >= Math.max(1, mine));
      const after = tapping(tap)(g)!;
      const right = others.length ? outlook(after, rest) : null;
      let found: KeyStep | null = null;
      for (const { i } of right ? others : []) {
        const key = `${i}@${g.units[i].x},${g.units[i].y},${g.units[i].dir}`;
        if (told.has(key)) continue;
        const t = tapping(i)(g)!;
        const h = harmOf(right!, t, rest);
        if (!h || (h.harm === 'dead' && !lostForSure(t))) continue;
        told.add(key);
        const r = t.status === 'play' && !t.units[i].gone ? ring(t, i) : 0;
        const spends = g.units.some((u, k) => u.bomb && !u.gone && t.units[k].bumps < u.bumps);
        const step: KeyStep = {
          at, kind: 'bump', right: tap, wrong: i, harm: h.harm, delay: shows(t, h),
          ahead: r && h.harm === 'dead' ? r : spends ? 2 : Math.max(1, h.harm === 'clock' ? depth(t, lowest(t)) : r || 2),
          seen: r > 0 || spends || h.harm === 'clock' || h.harm === 'detour', by: [],
        };
        // several wrong bumps at one step are one key step: the one that is thought through furthest tells it
        if (!found || (found.seen && !step.seen) || (found.seen === step.seen && step.delay > found.delay)) found = step;
      }
      if (found) out.push({ ...found, by: causes(g, tapping(tap), tapping(found.wrong), rest) });
    }
    g.tap(tap);
    g.elapse(THINK);
  });
  return out;
}

/** at the start and each time a countdown is out: the lowest number first, or whatever is free first */
function stageStep(g: Game, right: Outlook | null, next: number, low: number, hint: number[]): Omit<KeyStep, 'at'> | null {
  if (!right) return null;
  if (low !== next) {
    const t = rescuing(low)(g);
    const h = harmOf(right, t, hint, 99);
    if (h && (h.harm !== 'dead' || !t || lostForSure(t))) {
      const k = t ? shows(t, h) + (t.taps - g.taps) : depth(g, low);
      return { kind: 'order', right: next, wrong: low, harm: h.harm, delay: k, ahead: Math.max(1, depth(g, next)), seen: true, by: causes(g, rescuing(next), rescuing(low), hint, 99) };
    }
  }
  let worst: { t: Game; h: NonNullable<ReturnType<typeof harmOf>> } | null = null;
  for (let k = 0; k < SWEEPS; k++) {
    const t = sweep(g, new Rng(k + 1), THINK);
    const h = t.taps === g.taps ? null : harmOf(right, t, hint, 99);
    // the order somebody sweeps in is chance: every one of them has to do harm
    if (!t || !h || (h.harm === 'dead' && !lostForSure(t))) return null;
    if (!worst || h.harm !== 'dead') worst = { t, h };
  }
  if (!worst) return null;
  const act: Act = (s) => sweep(s, new Rng(1), THINK);
  return { kind: 'sweep', right: next, wrong: -1, harm: worst.h.harm, delay: worst.t.taps - g.taps + (worst.t.status === 'play' ? shows(worst.t, worst.h) : 0), ahead: Math.max(1, depth(g, next)), seen: true, by: causes(g, rescuing(next), act, hint, 99) };
}

/** a key step counts when the harm shows later and the reason is on the screen */
export const counts = (s: KeyStep): boolean => s.seen && s.delay >= DELAY;
