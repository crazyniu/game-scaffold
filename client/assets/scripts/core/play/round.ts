import { Combo, type ComboSave } from '../meta/combo';
import type { SaveData } from '../meta/save';
import * as Skills from '../meta/skills';
import { isObject } from '../util';
import { type GameLevel, levelPrint } from './level';

/**
 * One attempt at a level. It lies in the save itself (`save.round`), so what was done on the board, coins and boosters are always
 * written together: after a kill the level goes on where it was. `board` is the game's own (sample: core/demo/snapshot.ts)
 */
export interface Round {
  v: 1;
  /** The level as the player counts */
  level: number;
  /** Which content it was started with (levelPrint) */
  print: string;
  /** Names the attempt in the statistics and lets it be paid only once */
  attempt: string;
  status: 'playing' | 'won';
  /** Boosters used in this attempt */
  used: Record<string, number>;
  combo: ComboSave;
  /** Seconds played */
  clock: number;
  moved: boolean;
  board?: unknown;
}

export function begin(level: number, lv: GameLevel, attempt: string): Round {
  return { v: 1, level, print: levelPrint(lv), attempt, status: 'playing', used: {}, combo: new Combo().save(), clock: 0, moved: false };
}

/** The attempt a save holds, if it is one that can go on */
export function pending(save: SaveData): Round | null {
  const r = save.round;
  if (!isObject(r) || r.v !== 1 || r.status !== 'playing' || typeof r.attempt !== 'string' || r.attempt === '') return null;
  if (!Number.isSafeInteger(r.level) || r.level < 1 || r.level !== save.playing) return null;
  return isObject(r.used) && isObject(r.combo) && Number.isFinite(r.clock) ? r : null;
}

/** Whether the attempt was started with this very content */
export function fits(r: Round, lv: GameLevel): boolean {
  return r.print === levelPrint(lv);
}

export function clear(save: SaveData): void {
  delete save.round;
  save.playing = 0;
}

/**
 * An attempt that can't go on (the level has changed since, or its board can't be read): it is no failed try, and the boosters used
 * in it come back. One write takes both
 */
export function giveUp(save: SaveData, r: Round): void {
  for (const [id, n] of Object.entries(r.used)) if (n > 0) Skills.add(save, id, n);
  clear(save);
}
