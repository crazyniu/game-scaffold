// Result screen layouts (owner 2026-12-12: several to pick from). game_ui.json `win.style` picks the one a game ships; the
// test-build gallery (pages/resultLab.ts, from settings) shows every layout side by side and opens each full screen.
// A layout draws the whole page into one node from ResultCtx: the page (game/result.ts) owns the rules (coins, the ad,
// the banner, cards, leaving, where the keys stand), the layout only the look above them. The keys: game/resultKeys.ts, the same in every layout.
// Adding one: a file exporting a ResultStyle, listed in RESULT_STYLES below (and named in docs/09 "Result").
import type { Node } from 'cc';
import type { ResultKeys } from '../core/meta/uiLayout';
import type { WinData } from './flow';
import { BOARD_RESULT } from './resultBoard';
import { SKY_RESULT } from './resultSky';

export interface ResultCtx {
  d: WinData;
  /** Coins in the save before the ad (the purse shows them) */
  coins: number;
  /** Redrawn after a window change, or a still thumbnail: no entry animations, sounds or confetti */
  again: boolean;
  /** 'thumb' = drawn small in the gallery (no taps), 'full' = gallery preview (taps go back, the ad pays nothing), null = real */
  preview: 'thumb' | 'full' | null;
  /** Offer "watch an ad, get xN" (the level paid coins and ads are on) */
  double: boolean;
  /** Kept by the result page, not by individual layout buttons. */
  adState?: 'watching' | 'claimed';
  /** N of "get xN" (economy.json winAdTimes) */
  times: number;
  /** Where Next and the ad key stand, in one row above the banner when one shows (screen coordinates); drawn by game/resultKeys.ts */
  keys: ResultKeys;
  next(): void;
  /** Plays the ad and pays the extra coins (got x (times - 1)); false when it was not watched */
  watch(): Promise<boolean>;
}

export interface ResultStyle {
  id: string;
  /** Shown in the gallery only (a debug tool, written here, not in strings.csv) */
  name: string;
  draw(o: Node, c: ResultCtx): void;
}

export const RESULT_STYLES: ResultStyle[] = [SKY_RESULT, BOARD_RESULT];

/** The layout with this id; unknown ids get the first one */
export function resultStyle(id: string | undefined): ResultStyle {
  return RESULT_STYLES.find((s) => s.id === id) ?? RESULT_STYLES[0];
}
