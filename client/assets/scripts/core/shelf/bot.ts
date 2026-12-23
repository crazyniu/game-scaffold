// The offline model can recognize the exposed part of the next item (boards/shelf/README.md "Difficulty").
// In-game demos use the visible front items only.
import { Rng } from '../rng/rng';
import { NONE } from './types';
import type { PickConfig, ShelfLevel, ShelfRules } from './types';
import { GameState, Status, around, behind, boxFor, front, opensByNeighbour, tap, tappable, wanted } from './rules';

export interface BotOptions {
  /** Chance per step of a random tap */
  slip: number;
  /** Chance per game that it looks behind the items before digging */
  peek: number;
}

export function botOptions(pick: PickConfig): BotOptions {
  return { slip: pick.slip, peek: pick.peek };
}

/** The cell the robot taps in this position */
export function botMove(s: GameState, rng: Rng, o: BotOptions, peeks: boolean): number {
  const all = tappable(s);
  if (all.length === 0) return NONE;
  if (rng.randf() < o.slip) return rng.pick(all);
  const want = wanted(s);
  if (want.length > 0) {
    // an item that completes an order first
    let best = want[0];
    let bestHave = -1;
    for (const cell of want) {
      const have = s.boxes[boxFor(s, s.stacks[cell][0])].have + rng.randf() * 0.5;
      if (have > bestHave) {
        bestHave = have;
        best = cell;
      }
    }
    return best;
  }
  // nothing wanted in view: dig with the item that costs least
  let best = all[0];
  let bestScore = -Infinity;
  for (const cell of all) {
    const kind = s.stacks[cell][0];
    let score = rng.randf();
    // same kind as items already waiting: one order frees them together
    score += 3 * s.tray.filter((k) => k === kind).length;
    if (peeks && boxFor(s, behind(s, cell)) !== NONE) score += 2;
    for (const n of around(s, cell)) if (opensByNeighbour(s, n)) score += 1;
    if (score > bestScore) {
      bestScore = score;
      best = cell;
    }
  }
  return best;
}

/** One game; true = won without continuing */
export function playOnce(lv: ShelfLevel, rules: ShelfRules, rng: Rng, o: BotOptions): boolean {
  const s = new GameState(lv, rules);
  const peeks = rng.randf() < o.peek;
  while (s.status === Status.Playing) {
    const cell = botMove(s, rng, o, peeks);
    if (cell === NONE || tap(s, cell).length === 0) return false;
  }
  return s.status === Status.Won;
}

/** Share of `games` games won, 0..1 */
export function passRate(lv: ShelfLevel, rules: ShelfRules, seed: number, games: number, o: BotOptions): number {
  let won = 0;
  for (let g = 0; g < games; g++) if (playOnce(lv, rules, new Rng(seed * 7919 + g * 104729 + 1), o)) won++;
  return games > 0 ? won / games : 0;
}

/** The ruler of difficulty (boards/shelf/README.md "Difficulty"): a skilled player who reads every visible second item and rarely slips */
export const READER: BotOptions = { slip: 0.025, peek: 1 };

/** The reader's measured win rate of a level, the number the level targets are written in */
export function readerRate(lv: ShelfLevel, rules: ShelfRules, games = 200): number {
  return passRate(lv, rules, lv.id + 500, games, READER);
}

/**
 * A route that uses visible information only: complete matches first; when stranded, move a blocker only if a
 * visible target lies behind it or in neighbouring ice. True when it wins using at least one second-layer clue
 */
export function visibleRoute(lv: ShelfLevel, rules: ShelfRules, seed: number): boolean {
  const rng = new Rng(seed);
  const s = new GameState(lv, rules);
  let usedClue = false;
  while (s.status === Status.Playing) {
    let cell = botMove(s, rng, { slip: 0, peek: 1 }, true);
    if (cell === NONE) return false;
    if (boxFor(s, front(s, cell)) === NONE) {
      let best = -1;
      for (const c of tappable(s)) {
        const box = boxFor(s, behind(s, c));
        const locks = around(s, c).filter((i) => opensByNeighbour(s, i));
        if (box === NONE && !locks.some((i) => s.frost[i] && boxFor(s, front(s, i)) !== NONE)) continue;
        const score = (box === NONE ? 0 : 1 + s.boxes[box].have * 2) + locks.length * 0.3 + rng.randf();
        if (score > best) {
          best = score;
          cell = c;
        }
      }
      if (best < 0) return false;
      if (boxFor(s, behind(s, cell)) !== NONE) usedClue = true;
    }
    if (!tap(s, cell).length) return false;
  }
  return usedClue && s.status === Status.Won;
}
