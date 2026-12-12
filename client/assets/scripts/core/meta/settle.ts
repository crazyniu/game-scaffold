// 过关结算。把基础金币、连击金币、首胜、重玩限额、进度推进、技能解锁一次算完。
// 宝箱不在这里开：chest_ok 为 true 时界面层再调 LevelChest.open。
import type { EconomyConfig } from '../config';
import { bestBonusFor } from './combo';
import * as Daily from './daily';
import * as Features from './features';
import * as Lives from './lives';
import * as Milestones from './milestones';
import * as Skills from './skills';
import * as Tasks from './tasks';
import * as Wheel from './wheel';
import type { SaveData } from './save';

export interface WinArgs {
  level: number;
  challenge: boolean;
  /** 超难关（每 20 关，docs/01） */
  boss?: boolean;
  day: number;
  now: number;
  combo_coins?: number;
  best_combo?: number;
}

export interface WinResult {
  rewarded: boolean;
  replay: boolean;
  first_win: boolean;
  coins_base: number;
  coins_combo: number;
  coins_best: number;
  coins: number;
  level_up: boolean;
  new_skills: string[];
  new_features: string[];
  wheel_spin: boolean;
  unlimited: number;
  chest_ok: boolean;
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
    first_win: false,
    coins_base: 0,
    coins_combo: 0,
    coins_best: 0,
    coins: 0,
    level_up: false,
    new_skills: [],
    new_features: [],
    wheel_spin: false,
    unlimited: 0,
    chest_ok: rewarded && chestFor(eco, args),
    milestone: 0,
  };
  if (rewarded) {
    res.coins_base = args.boss ? (eco.bossCoins ?? eco.challengeCoins) : args.challenge ? eco.challengeCoins : eco.levelCoins;
    res.coins_combo = Math.trunc(args.combo_coins ?? 0);
    res.coins_best = bestBonusFor(Math.trunc(args.best_combo ?? 0), eco.combo);
    res.coins = res.coins_base + res.coins_combo + res.coins_best;
    save.coins += res.coins;
  }
  if (!daily.firstWin) {
    daily.firstWin = true;
    res.first_win = true;
    res.wheel_spin = true;
    Wheel.addSpins(save, eco.wheel.firstWinSpins);
    if (Lives.on(eco)) {
      res.unlimited = eco.lives.firstWinUnlimitedSeconds;
      Lives.grantUnlimited(save, res.unlimited, args.now);
    }
  }
  // 每日任务「过关」：重玩也算（docs/01）
  Tasks.add(save, eco, args.day, 'win');
  // 连败记录只在过了那一关时清：重玩旧关过了不清，回到卡住的进度关照样是降难度的版本
  if (save.fails.level === levelId) save.fails = { level: 0, count: 0 };
  if (levelId === save.level) {
    // 本周过关数（好友周榜的分数）只算首次通过，重玩旧关不算
    save.week.cleared += 1;
    const old = save.level;
    save.level = levelId + 1;
    res.level_up = true;
    res.new_features = Features.newlyUnlocked(eco, old, levelId + 1);
    res.new_skills = Skills.syncUnlocks(save, eco);
    res.milestone = Milestones.coinsFor(eco, levelId);
    save.coins += res.milestone;
    const gift = Skills.grantGift(save, eco, levelId);
    if (gift.length > 0) res.gift = gift;
  }
  return res;
}

/** Whether this kind of level gives a level chest (`chest.kinds`; missing = every kind, the scaffold default is hard / super hard only) */
export function chestFor(eco: EconomyConfig, args: Pick<WinArgs, 'challenge' | 'boss'>): boolean {
  const kind = args.boss ? 'boss' : args.challenge ? 'hard' : 'normal';
  return eco.chest.kinds === undefined || eco.chest.kinds.includes(kind);
}

/** 看完翻倍广告后调用：把本次结算金币再发一份，返回加了多少 */
export function doubleCoins(save: SaveData, eco: EconomyConfig, result: WinResult): number {
  const extra = result.coins * (eco.adCoinMultiplier - 1);
  save.coins += extra;
  return extra;
}
