import type { EconomyConfig } from '../config';
import type { SaveData } from '../meta/save';
import * as Settle from '../meta/settle';
import { noteStars } from '../meta/starLine';
import type { GameLevel, LevelKind } from './level';
import { clear, type Round } from './round';

/** What the result page shows */
export interface WinData {
  level: number;
  kind: LevelKind;
  result: Settle.WinResult;
  /** Coins and longest chain of the combos */
  combo: number;
  best: number;
}

/**
 * Ends the active attempt and pays for it in one change of the save, so a kill can neither lose the reward nor pay it twice.
 * null = this attempt is not the active one (already paid). wrong: mistakes, for the stars
 */
export function settleWin(save: SaveData, eco: EconomyConfig, lv: GameLevel, r: Round, day: number, wrong = 0): WinData | null {
  if (r.status !== 'won' || save.playing !== r.level || save.round?.attempt !== r.attempt) return null;
  clear(save);
  save.bestCombo = Math.max(save.bestCombo, r.combo.best);
  const result = Settle.win(save, eco, {
    level: r.level,
    challenge: lv.kind !== 'normal',
    boss: lv.kind === 'boss',
    day,
    combo_coins: r.combo.coins,
    best_combo: r.combo.best,
    wrong,
  });
  if (result.stars) noteStars(save, r.level, result.stars);
  return { level: r.level, kind: lv.kind, result, combo: r.combo.coins, best: r.combo.best };
}
