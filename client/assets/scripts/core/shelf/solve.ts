// Difficulty as the tray squeeze (boards/shelf/README.md "Difficulty", owner 2026-12-18: 「首先你要搞清楚什么是"难"」).
// A player loses only when the tray fills, so a level is as hard as the parking it forces: how many items
// must wait on the tray at once (peak) with the best play, and how many of those parks there are.
// Taking an item an order wants is never worse than waiting (it costs no slot and opens what lies behind),
// so the search takes those at once and only branches on the parks.
import { NONE } from './types';
import type { ShelfLevel, ShelfRules } from './types';
import { GameState, Status, behind, boxFor, key, tap, tappable } from './rules';

export interface Squeeze {
  /** Fewest tray items held at once by any winning route (perfect information); -1 = no proof within the budget */
  peak: number;
  /** Parks (taps that go to the tray) on that route */
  parks: number;
  /** Positions searched for the last capacity */
  states: number;
  /** Winning cells for the first park of the route, out of the cells that could be parked there (crux width) */
  choices: [number, number];
  /** A winning route at that peak (cells to tap) */
  route: number[];
}

function settle(s: GameState, path: number[]): void {
  for (;;) {
    if (s.status !== Status.Playing) return;
    const cell = tappable(s).find((i) => i !== s.rocket && boxFor(s, s.stacks[i][0]) !== NONE);
    if (cell === undefined) return;
    tap(s, cell);
    path.push(cell);
  }
}

/** Can the level be won holding at most `cap` items on the tray? */
function fits(
  start: GameState,
  cap: number,
  budget: number,
): { ok: boolean | null; parks: number; states: number; first: [number, number]; route: number[] } {
  const dead = new Set<string>();
  let states = 0;
  let out: boolean | null = false;
  let parks = 0;
  let first: [number, number] = [0, 0];
  let route: number[] = [];
  const walk = (s: GameState, depth: number, path: number[]): boolean | null => {
    settle(s, path);
    if (s.status === Status.Won) {
      if (!route.length) {
        parks = depth;
        route = path;
      }
      return true;
    }
    if (s.status !== Status.Playing) return false;
    const k = key(s);
    if (dead.has(k)) return false;
    if (++states > budget) return null;
    // Park the item whose cell then shows a wanted item first, then kinds already waiting, then shallow cells.
    const score = (i: number) =>
      (boxFor(s, behind(s, i)) !== NONE ? 4 : 0) + (s.tray.includes(s.stacks[i][0]) ? 2 : 0) - s.stacks[i].length * 0.1;
    const cells = tappable(s)
      .filter((i) => i !== s.rocket)
      .sort((a, b) => score(b) - score(a));
    let unknown = false;
    let wins = 0;
    for (const cell of cells) {
      const n = s.clone();
      tap(n, cell);
      if (n.tray.length > cap && n.status === Status.Playing) continue;
      const r = walk(n, depth + 1, path.concat(cell));
      if (r === null) unknown = true;
      if (r) {
        if (depth > 0) return true;
        wins++;
        // At the first park count every choice that still wins (the crux width), stopping when the budget runs out.
        if (states > budget / 2) break;
      }
    }
    if (depth === 0 && wins) {
      first = [wins, cells.length];
      return true;
    }
    if (unknown) return null;
    dead.add(k);
    return false;
  };
  out = walk(start.clone(), 0, []);
  return { ok: out, parks, states, first, route };
}

/** A winning route that never holds more than `cap` items on the tray; null = none found within the budget */
export function routeAt(lv: ShelfLevel, rules: ShelfRules, cap: number, budget = 60000): number[] | null {
  const r = fits(new GameState(lv, rules), cap, budget);
  return r.ok ? r.route : null;
}

export function squeeze(lv: ShelfLevel, rules: ShelfRules, budget = 60000): Squeeze {
  const s = new GameState(lv, rules);
  for (let cap = 0; cap < s.traySize; cap++) {
    const r = fits(s, cap, budget);
    if (r.ok === null) return { peak: -1, parks: 0, states: r.states, choices: [0, 0], route: [] };
    if (r.ok) return { peak: cap, parks: r.parks, states: r.states, choices: r.first, route: r.route };
  }
  return { peak: s.traySize, parks: 0, states: 0, choices: [0, 0], route: [] };
}

export interface Pressure {
  /** Park decisions on the route (the player has nothing an order wants and must pick what waits) */
  parks: number;
  /** Parks that fill the last safe tray slot */
  edge: number;
  /** Decisions where at most a third of the choices still lead to a win found within `budget` positions */
  tight: number;
  /** Decisions with a single such choice */
  forced: number;
  /** Mean share of the choices that still win, 0..1 (1 = any park is fine) */
  open: number;
}

/** Proved positions at the full tray, shared by every question about one level */
interface Memo {
  dead: Set<string>;
  live: Set<string>;
}

/** Can this position still be won? null = not settled within `budget` new positions */
function winnable(s: GameState, cap: number, memo: Memo, budget: { left: number }): boolean | null {
  settle(s, []);
  if (s.status === Status.Won) return true;
  if (s.status !== Status.Playing) return false;
  const k = key(s);
  if (memo.live.has(k)) return true;
  if (memo.dead.has(k)) return false;
  if (--budget.left < 0) return null;
  const score = (i: number) =>
    (boxFor(s, behind(s, i)) !== NONE ? 4 : 0) + (s.tray.includes(s.stacks[i][0]) ? 2 : 0) - s.stacks[i].length * 0.1;
  const cells = tappable(s)
    .filter((i) => i !== s.rocket)
    .sort((a, b) => score(b) - score(a));
  let unknown = false;
  for (const cell of cells) {
    const n = s.clone();
    tap(n, cell);
    if (n.tray.length > cap && n.status === Status.Playing) continue;
    const r = winnable(n, cap, memo, budget);
    if (r) {
      memo.live.add(k);
      return true;
    }
    if (r === null) unknown = true;
  }
  if (unknown) return null;
  memo.dead.add(k);
  return false;
}

/**
 * How narrow the winning way is along `route`: every park decision is tried with every other choice. Stops early and
 * gives null once `atLeast` tight decisions are out of reach (picking a deal looks at hundreds that are far too easy)
 */
export function pressure(lv: ShelfLevel, rules: ShelfRules, route: readonly number[], budget?: number): Pressure;
export function pressure(lv: ShelfLevel, rules: ShelfRules, route: readonly number[], budget: number, atLeast: number): Pressure | null;
export function pressure(lv: ShelfLevel, rules: ShelfRules, route: readonly number[], budget = 3000, atLeast = 0): Pressure | null {
  const s = new GameState(lv, rules);
  let ahead = 0;
  if (atLeast > 0) {
    const run = s.clone();
    for (const cell of route) {
      if (cell !== run.rocket && boxFor(run, run.stacks[cell][0]) === NONE) ahead++;
      tap(run, cell);
    }
  }
  const cap = s.traySize - 1;
  const memo: Memo = { dead: new Set(), live: new Set() };
  const out: Pressure = { parks: 0, edge: 0, tight: 0, forced: 0, open: 0 };
  let share = 0;
  for (const cell of route) {
    if (cell !== s.rocket && boxFor(s, s.stacks[cell][0]) === NONE) {
      if (atLeast > 0 && out.tight + ahead-- < atLeast) return null;
      const options = tappable(s).filter((i) => i !== s.rocket);
      let wins = 0;
      for (const o of options) {
        const n = s.clone();
        tap(n, o);
        if (o === cell || (n.status !== Status.Lost && winnable(n, cap, memo, { left: budget }))) wins++;
      }
      out.parks++;
      if (s.tray.length + 1 >= cap) out.edge++;
      if (wins * 3 <= options.length) out.tight++;
      if (wins === 1) out.forced++;
      share += wins / options.length;
    }
    tap(s, cell);
  }
  out.open = out.parks ? share / out.parks : 1;
  return out;
}

/** Checksum of a deal (shelf and orders), to tell which deal a stored measure belongs to */
export function dealSum(lv: ShelfLevel): string {
  let h = 2166136261;
  const parts: unknown[] = [lv.cols, lv.rows, lv.cells, lv.orders, lv.cover, lv.frost, lv.mystery, lv.sides, lv.magic, lv.chainIce];
  if (lv.pile) parts.push(lv.pile);
  if (lv.thaw) parts.push(lv.thaw);
  const text = JSON.stringify(parts);
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * The ruler of difficulty (boards/shelf/README.md "Difficulty"): the route a planning player takes at the full tray, and how narrow it is.
 * null = no route found within the budget, or fewer than `atLeast` tight decisions
 */
export function measure(lv: ShelfLevel, rules: ShelfRules, budget = 40000, atLeast = 0): Pressure | null {
  const route = routeAt(lv, rules, rules.tray - 1, budget);
  const p = route ? pressure(lv, rules, route, 3000, atLeast) : null;
  return p && p.tight >= atLeast ? p : null;
}
