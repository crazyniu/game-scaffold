// Platform leaderboards without UI (docs/01 §4.14 "Leaderboard without UI"): reads the boards of Play Games and Game Center for a page that
// some game may want one day. Nobody calls this today, and nothing in here runs by itself. Scores go up in game/honors.ts.
// No import of ui or pages.
import * as Rank from '../core/meta/rank';
import type { SaveData } from '../core/meta/save';

export type { Board, RankEntry, RankList, RankStatus } from '../core/meta/rank';

/** What this needs of the platform: App.platform (platform/platformBase.ts) */
export interface RankSource {
  hasCapability(cap: 'leaderboard'): boolean;
  getRankList(board: string, top: number): Promise<Rank.RankList>;
  rankSignIn(): Promise<boolean>;
}

/** Both platforms give at most this many places in one reading */
export const TOP_MAX = 100;

/** Has this build boards at all: a store build with board ids in game.json. A page and its entry show only then */
export function available(p: RankSource): boolean {
  return p.hasCapability('leaderboard');
}

/** A board (`level` = levels won, all time; `week` = this week's count): the first `top` places and the player's own row. Never throws */
export async function read(p: RankSource, board: Rank.Board, top = 50): Promise<Rank.RankList> {
  if (!available(p)) return { status: 'none', rows: [], me: null, stale: false };
  try {
    return await p.getRankList(board, Math.max(1, Math.min(TOP_MAX, Math.floor(top))));
  } catch (e) {
    console.warn('reading the board failed', board, e);
    return { status: 'error', rows: [], me: null, stale: false };
  }
}

/** The platform's own sign-in window, only from a key the player taps after `signed_out`. true = signed in: read again */
export async function signIn(p: RankSource): Promise<boolean> {
  return available(p) && (await p.rankSignIn());
}

/** The player's score as this device counts it: shown while signed out or offline, and newer than the board right after a win */
export function own(save: SaveData, board: Rank.Board, now: number, cfg: Rank.RankConfig): number {
  return Rank.score(save, board, now, cfg);
}
