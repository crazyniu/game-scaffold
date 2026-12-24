// 过关结算。把基础金币、连击金币、重玩限额、进度推进、技能解锁、进度宝箱一次算完。
import type { EconomyConfig } from '../config';
import { starCoins, type Stars, starsFor } from '../play/stars';
import { bestBonusFor } from './combo';
import * as Daily from './daily';
import * as Milestones from './milestones';
import * as Skills from './skills';
import type { SaveData } from './save';

export interface WinArgs {
  level: number;
  challenge: boolean;
  /** 超难关（每 20 关，docs/01） */
  boss?: boolean;
  day: number;
  combo_coins?: number;
  best_combo?: number;
  /** Mistakes, for the stars (economy.json `stars`; a game without them ignores this) */
  wrong?: number;
}

export interface WinResult {
  rewarded: boolean;
  replay: boolean;
  coins_base: number;
  coins_combo: number;
  coins_best: number;
  /** What the stars added (0 without stars) */
  coins_stars: number;
  coins: number;
  stars?: Stars;
  level_up: boolean;
  new_skills: string[];
  /** 第一次过了礼包关送的技能（docs/01）；没送就没有这一项 */
  gift?: string[];
  /** Coins from a progress chest (first clear of a `milestones` level, already added); 0 = none */
  milestone: number;
}

export function win(save: SaveData, eco: EconomyConfig, args: WinArgs): WinResult {
  Daily.roll(save, args.day);
  const levelId = args.level;
  const daily = save.daily;
  const replay = levelId < save.level;
  let rewarded = true;
  if (replay) {
    rewarded = eco.replay.rewardedPerDay < 0 || daily.replay < eco.replay.rewardedPerDay;
    daily.replay += 1;
  }
  const res: WinResult = {
    rewarded,
    replay,
    coins_base: 0,
    coins_combo: 0,
    coins_best: 0,
    coins_stars: 0,
    coins: 0,
    level_up: false,
    new_skills: [],
    milestone: 0,
  };
  const stars = starsFor(eco, args.wrong ?? 0);
  if (stars) res.stars = stars;
  if (rewarded) {
    res.coins_base = args.boss ? (eco.bossCoins ?? eco.challengeCoins) : args.challenge ? eco.challengeCoins : eco.levelCoins;
    res.coins_combo = Math.trunc(args.combo_coins ?? 0);
    res.coins_best = bestBonusFor(Math.trunc(args.best_combo ?? 0), eco.combo);
    res.coins_stars = starCoins(eco, stars, res.coins_base);
    res.coins = res.coins_base + res.coins_combo + res.coins_best + res.coins_stars;
    save.coins += res.coins;
  }
  // 连败记录只在过了那一关时清：重玩旧关过了不清，回到卡住的进度关照样是降难度的版本
  if (save.fails.level === levelId) save.fails = { level: 0, count: 0 };
  if (levelId === save.level) {
    save.level = levelId + 1;
    res.level_up = true;
    res.new_skills = Skills.syncUnlocks(save, eco);
    res.milestone = Milestones.coinsFor(eco, levelId);
    save.coins += res.milestone;
    const gift = Skills.grantGift(save, eco, levelId);
    if (gift.length > 0) res.gift = gift;
  }
  return res;
}

/** 看完翻倍广告后调用：把本次结算金币再发一份，返回加了多少 */
export function doubleCoins(save: SaveData, eco: EconomyConfig, result: WinResult): number {
  const extra = result.coins * (eco.adCoinMultiplier - 1);
  save.coins += extra;
  return extra;
}
