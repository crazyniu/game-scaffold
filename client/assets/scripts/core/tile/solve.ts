// Difficulty as the tray squeeze (boards/tile/README.md "Difficulty", owner 2026-12-18: 「首先你要搞清楚什么是"难"」).
// A player loses only when the tray fills, so a level is as hard as the way through it is narrow: how often the
// player has to pick a tile that takes a seat while only a few of the tiles in reach still lead to a win.
// The solver sees every picture (face-down tiles and piles too) and uses no tool, no continue and no extra seat.
// Taking a key (no seat) or the third copy of a pair in the tray (frees two seats, uncovers more, cracks ice) is
// never worse than waiting, so the search takes those at once and only branches on the picks that take a seat.
import type { Board } from './level';
import { SEATS, act, isKey, openIds, start, type State } from './rules';

const inTray = (s: State, id: number): number => {
  let n = 0;
  for (const i of s.tray) if (s.faces[i] === s.faces[id]) n++;
  return n;
};

/** A pick that costs nothing: a key, or the tile that completes a pair in the tray. -1 = none in reach */
function freePick(b: Board, s: State): number {
  const open = openIds(b, s);
  const key = open.find((i) => isKey(s, i));
  if (key !== undefined) return key;
  return open.find((i) => inTray(s, i) === 2) ?? -1;
}

function settle(b: Board, s: State, path: number[] | null): State {
  let cur = s;
  while (cur.status === 'playing') {
    const id = freePick(b, cur);
    if (id < 0) break;
    cur = act(b, cur, id)!.state;
    path?.push(id);
  }
  return cur;
}

/** The tray follows from the tiles left (no shuffle in the search), so the tiles and the ice name a position */
function key(s: State): string {
  let out = '';
  for (let i = 0; i < s.live.length; i++) out += s.live[i] ? (s.ice[i] ? String(s.ice[i] + 1) : '1') : '0';
  return out;
}

/** Tiles to try first: pictures already waiting in the tray, then pictures with all their copies in reach, then tiles that uncover the most */
function ordered(b: Board, s: State): number[] {
  const open = openIds(b, s);
  const reach = new Map<string, number>();
  for (const i of open) reach.set(s.faces[i], (reach.get(s.faces[i]) ?? 0) + 1);
  const score = (i: number): number => {
    const held = inTray(s, i);
    const group = held + (reach.get(s.faces[i]) ?? 0);
    let frees = 0;
    for (const lower of b.below[i]) if (s.live[lower] && s.blockers[lower] === 1) frees++;
    return held * 6 + (group >= 3 ? 4 : 0) + frees * 0.5;
  };
  const scores = new Map<number, number>();
  for (const i of open) scores.set(i, score(i));
  return open.sort((x, y) => scores.get(y)! - scores.get(x)! || x - y);
}

/** Proved positions, shared by every question about one board at one tray size */
interface Memo {
  dead: Set<string>;
  live: Set<string>;
}

/**
 * Can this position still be won holding at most `cap` tiles? null = not settled within the positions left in `budget`.
 * With `out`, the winning picks are pushed onto it, the last one first
 */
function search(b: Board, from: State, cap: number, memo: Memo, budget: { left: number }, out: number[] | null): boolean | null {
  const pre: number[] = [];
  const s = settle(b, from, out ? pre : null);
  const won = (): true => {
    if (out) for (let i = pre.length - 1; i >= 0; i--) out.push(pre[i]);
    return true;
  };
  if (s.status === 'won') return won();
  if (s.status !== 'playing') return false;
  const k = key(s);
  if (!out && memo.live.has(k)) return true;
  if (memo.dead.has(k)) return false;
  if (--budget.left < 0) return null;
  let unknown = false;
  for (const id of ordered(b, s)) {
    const n = act(b, s, id)!.state;
    if (n.status === 'playing' && n.tray.length > cap) continue;
    const r = search(b, n, cap, memo, budget, out);
    if (r) {
      memo.live.add(k);
      out?.push(id);
      return won();
    }
    if (r === null) unknown = true;
  }
  if (unknown) return null;
  memo.dead.add(k);
  return false;
}

/** A winning route that never holds more than `cap` tiles in the tray; null = none found within the budget */
export function routeAt(b: Board, cap = SEATS - 1, budget = 60000): number[] | null {
  const out: number[] = [];
  return search(b, start(b), cap, { dead: new Set(), live: new Set() }, { left: budget }, out) ? out.reverse() : null;
}

/** Fewest tiles the tray must hold at once to clear the board with the best play; -1 = no proof within the budget */
export function peakOf(b: Board, budget = 60000): number {
  for (let cap = 2; cap < SEATS; cap++) {
    const memo: Memo = { dead: new Set(), live: new Set() };
    const r = search(b, start(b), cap, memo, { left: budget }, null);
    if (r === null) return -1;
    if (r) return cap;
  }
  return SEATS;
}

export interface Pressure {
  /** Picks on the route that take a seat with nothing free in reach: the decisions */
  picks: number;
  /** Decisions made with at most two seats left */
  edge: number;
  /** Decisions where at most a third of the tiles in reach still lead to a win found within `budget` positions */
  tight: number;
  /** Decisions with a single such tile */
  forced: number;
  /** Mean share of the tiles in reach that still win, 0..1 (1 = any pick is fine) */
  open: number;
  /** Decisions before the first tight one (= picks when there is none): a trap on the opening picks is not fair */
  calm: number;
}

/** How narrow the winning way is along `route`: every decision is tried with every other tile in reach */
export function pressure(b: Board, route: readonly number[], budget = 3000): Pressure {
  const cap = SEATS - 1;
  const memo: Memo = { dead: new Set(), live: new Set() };
  const out: Pressure = { picks: 0, edge: 0, tight: 0, forced: 0, open: 0, calm: -1 };
  let share = 0;
  let s = start(b);
  for (const id of route) {
    if (freePick(b, s) < 0) {
      const options = openIds(b, s);
      let wins = 0;
      for (const o of options) {
        if (o === id) wins++;
        else {
          const n = act(b, s, o)!.state;
          if (n.status !== 'tray_full' && search(b, n, cap, memo, { left: budget }, null)) wins++;
        }
      }
      if (wins * 3 <= options.length) {
        if (out.calm < 0) out.calm = out.picks;
        out.tight++;
      }
      out.picks++;
      if (s.tray.length >= cap - 2) out.edge++;
      if (wins === 1 && options.length > 1) out.forced++;
      share += wins / options.length;
    }
    s = act(b, s, id)!.state;
  }
  out.open = out.picks ? share / out.picks : 1;
  if (out.calm < 0) out.calm = out.picks;
  return out;
}

/**
 * The ruler of difficulty (boards/tile/README.md "Difficulty"): the route a planning player takes, and how narrow it is.
 * null = no route found within the budget
 */
export function measure(b: Board, budget = 60000): Pressure | null {
  const route = routeAt(b, SEATS - 1, budget);
  return route ? pressure(b, route) : null;
}
