// 成就（docs/01 第 4.14 节）：清单和门槛在 home.json 的 achievements，两个平台（Play 游戏服务、Game Center）同一份。
// 这里只管「达成了没有」，记在存档 home.achieved；报给平台、弹提示条是界面层的事。纯逻辑。
import type { EconomyConfig, Reward } from '../config';
import type { Rng } from '../rng/rng';
import * as Album from './album';
import type { Prize, SaveData } from './save';

/**
 * 成就的种类，各看存档里的哪个数：
 * level 过了多少关 · released 累计的「每关主计数」（玩法自己定：Animal Out 是放走的动物，消除类可以是消掉的块）·
 * clean 一次没失误就过关的回数 · combo 最多连击多少 · collection 收集到多少款（调用方数好传进来：收藏卡、皮肤……）·
 * signin days the daily gift was claimed · tool 用过多少次道具 ·
 * honor how many other (non-honor) achievements are done (honor tiers, scaffold #26; in-game only)
 */
export type Kind = 'level' | 'released' | 'clean' | 'combo' | 'collection' | 'signin' | 'tool' | 'honor';

export interface AchievementDef {
  id: string;
  kind: Kind;
  need: number;
  /** Claimed on the in-game achievements page (scaffold #26): mostly boosters, small coins */
  reward?: Reward;
  /** In-game only, never reported to Game Center / Play Games (honor tiers; not created in the store consoles) */
  local?: boolean;
}

export interface AchievementsConfig {
  /** 「一次没失误就过关」从第几关起才算（头几关本来就不会失误） */
  cleanFrom: number;
  list: AchievementDef[];
}

/** 存档以外要用的数 */
export interface Facts {
  /** 现在收集到多少款（收藏卡、皮肤……，玩法自己数） */
  collection: number;
}

/** 这种成就现在数到多少了（honor needs cfg: done non-honor achievements） */
export function value(save: SaveData, kind: Kind, facts: Facts, cfg?: AchievementsConfig): number {
  const st = save.home.stats;
  switch (kind) {
    case 'honor':
      return cfg ? cfg.list.filter((d) => d.kind !== 'honor' && has(save, d.id)).length : 0;
    case 'level':
      return Math.max(0, save.level - 1);
    case 'released':
      return st.released;
    case 'clean':
      return st.cleanWins;
    case 'combo':
      return save.bestCombo;
    case 'collection':
      return facts.collection;
    case 'signin':
      return save.signin.count;
    case 'tool':
      return st.toolsUsed;
  }
}

export function has(save: SaveData, id: string): boolean {
  return save.home.achieved.includes(id);
}

/** 进度 0–1（达成过的一直是 1：收集数这类不会倒退，但清单的门槛以后可能改） */
export function progress(save: SaveData, def: AchievementDef, facts: Facts, cfg?: AchievementsConfig): number {
  if (has(save, def.id)) return 1;
  return def.need > 0 ? Math.min(1, Math.max(0, value(save, def.kind, facts, cfg) / def.need)) : 1;
}

/** 查一遍：新达成的记进存档，返回这一次新达成的（按清单的顺序） */
export function check(save: SaveData, cfg: AchievementsConfig, facts: Facts): AchievementDef[] {
  const out: AchievementDef[] = [];
  // honor tiers last: they count the others done in this same pass
  for (const honor of [false, true]) {
    for (const def of cfg.list) {
      if ((def.kind === 'honor') !== honor) continue;
      if (has(save, def.id) || value(save, def.kind, facts, cfg) < def.need) continue;
      save.home.achieved.push(def.id);
      out.push(def);
    }
  }
  return out;
}

export function claimed(save: SaveData, id: string): boolean {
  return (save.home.achClaimed ?? []).includes(id);
}

/** Done, has a reward, not claimed yet: the page's green "Claim" (and the red dots) */
export function canClaim(save: SaveData, def: AchievementDef): boolean {
  return def.reward !== undefined && has(save, def.id) && !claimed(save, def.id);
}

export function claimable(save: SaveData, cfg: AchievementsConfig): number {
  return cfg.list.filter((d) => canClaim(save, d)).length;
}

/** Claim one achievement's reward (once). Returns the prizes, or null when it can't be claimed */
export function claim(save: SaveData, cfg: AchievementsConfig, id: string, now: number, eco: EconomyConfig, rng: Rng): Prize[] | null {
  const def = cfg.list.find((d) => d.id === id);
  if (!def || !canClaim(save, def)) return null;
  (save.home.achClaimed ??= []).push(id);
  return Album.grant(save, def.reward ?? {}, now, eco, rng);
}

/** Page order: claimable first, then in progress (closest first), claimed last; ties keep the list order */
export function order(save: SaveData, cfg: AchievementsConfig, facts: Facts): AchievementDef[] {
  const rank = (d: AchievementDef): number => (canClaim(save, d) ? 0 : !has(save, d.id) ? 1 : 2);
  return cfg.list
    .map((d, i) => ({ d, i, r: rank(d), p: progress(save, d, facts, cfg) }))
    .sort((a, b) => a.r - b.r || (a.r === 1 ? b.p - a.p : 0) || a.i - b.i)
    .map((x) => x.d);
}

/** 一次没失误就过了第 level 关：到了算数的关才记一回 */
export function cleanWin(save: SaveData, cfg: AchievementsConfig, level: number, mistakes: number): void {
  if (mistakes === 0 && level >= cfg.cleanFrom) save.home.stats.cleanWins += 1;
}

/** 用了一次道具 */
export function toolUsed(save: SaveData): void {
  save.home.stats.toolsUsed += 1;
}

/** 还没达成、数得出进度的（过关时把百分比报给平台）：[成就, 进度] */
export function pending(save: SaveData, cfg: AchievementsConfig, facts: Facts): [AchievementDef, number][] {
  return cfg.list.filter((d) => !d.local && !has(save, d.id) && d.need > 1).map((d) => [d, progress(save, d, facts, cfg)]);
}
