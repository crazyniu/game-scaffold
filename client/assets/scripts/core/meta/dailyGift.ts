// Daily gift popup (docs/01 §4.6; owner 2026-12-10: replaces the 7-day sign-in in every game): coins plus boosters for one
// rewarded ad. Every claim rolls its gift from the ranges in config/home.json `dailyGift`. The day count stays under the old key
// save.signin, so existing saves and the signin_7 achievement carry on. Pure logic: the date (days since 1970-01-01) is passed
// in, the roll is seeded by date and claim number.
//
// Two modes. Every launch (`dailyGiftEveryLaunch`, default on, builds with ads only; owner 2026-12-10: "no limit, every app
// restart pops it again, since it can only be claimed with an ad"). Once a day: builds without ads, or the switch off.
import type { EconomyConfig } from '../config';
import { Rng } from '../rng/rng';
import { isNewDay } from './daily';
import { grant, type Got, type Reward } from './reward';
import type { SaveData } from './save';
import * as Skills from './skills';

export interface DailyGiftConfig {
  open: { dailyGift: number };
  /** coins [min, max] in steps of coinStep; boosters = how many different ones, `each` [min, max] of each */
  dailyGift: { coins: [number, number]; coinStep: number; boosters: number; each: [number, number] };
  dailyGiftEveryLaunch?: boolean;
}

/** Claims made today (0 when the last claim was on another day; a clock set back by up to a day is no new day) */
export function claims(save: SaveData, day: number): number {
  return isNewDay(save.signin.lastDay, day) ? 0 : Math.max(1, Math.trunc(save.signin.claims ?? 1));
}

/** Every-launch mode for this build: the switch and the build has ads */
export function everyLaunch(cfg: DailyGiftConfig, hasAds: boolean): boolean {
  return hasAds && cfg.dailyGiftEveryLaunch !== false;
}

/** Claimable now: in every-launch mode always (the caller limits it to once per launch), else only if not claimed today */
export function canClaim(save: SaveData, day: number, repeat: boolean): boolean {
  return repeat || claims(save, day) === 0;
}

/** The gift of the day's n-th claim: opening the popup again shows the same one */
export function combo(cfg: DailyGiftConfig, eco: EconomyConfig, day: number, n = 0): Reward {
  const g = cfg.dailyGift;
  const rng = new Rng(day * 7349 + n * 104729 + 9011);
  const steps = Math.max(0, Math.floor((g.coins[1] - g.coins[0]) / g.coinStep));
  const coins = g.coins[0] + rng.rangeI(0, steps) * g.coinStep;
  const ids = Skills.ids(eco).slice();
  rng.shuffle(ids);
  const picked = new Set(ids.slice(0, g.boosters));
  const tools: Record<string, number> = {};
  // In the order of the booster bar
  for (const id of Skills.ids(eco)) if (picked.has(id)) tools[id] = rng.rangeI(g.each[0], g.each[1]);
  return { coins, tools };
}

/**
 * Home should pop it: open at this level, not popped yet in this launch (owner 2026-12-10: closed without watching, it comes back
 * only after a real restart, not on the next way home), and claimable
 */
export function shouldPop(save: SaveData, cfg: DailyGiftConfig, day: number, repeat: boolean, claimedThisLaunch: boolean, shownThisLaunch: boolean): boolean {
  if (shownThisLaunch || save.level < cfg.open.dailyGift) return false;
  return repeat ? !claimedThisLaunch : claims(save, day) === 0;
}

/**
 * Claim (after the ad). null = nothing given: claimed already (once-a-day mode), or the popup is stale (shownDay / expect = day and
 * claim number on screen: midnight passed, or another claim happened)
 */
export function claim(save: SaveData, cfg: DailyGiftConfig, eco: EconomyConfig, day: number, repeat: boolean, expect?: number, shownDay = day): Got | null {
  if (shownDay !== day || !canClaim(save, day, repeat)) return null;
  const n = claims(save, day);
  if (expect !== undefined && expect !== n) return null;
  if (n === 0) save.signin.count += 1;
  save.signin.lastDay = day;
  save.signin.claims = n + 1;
  return grant(save, combo(cfg, eco, day, n));
}
