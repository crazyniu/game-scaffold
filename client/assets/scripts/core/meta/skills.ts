// 技能（局内道具）：库存、价格、解锁、每天免费次、前几关免费、礼包。有哪几个在 economy.json 的 skills.order（示例：undo、hint、shuffle）；效果在 game/flow.ts 的 useSkill。
// 存档：save.tools[id] 库存；save.skillsGranted[id] 是否已发过解锁礼；save.daily.toolFree[id] 今天是否已用过免费次。
import type { EconomyConfig } from '../config';
import * as Daily from './daily';
import * as Features from './features';
import type { SaveData } from './save';
import * as Wallet from './wallet';

export function ids(eco: EconomyConfig): string[] {
  return eco.skills.order;
}

export function unlockLevel(eco: EconomyConfig, id: string): number {
  return Features.unlockLevel(eco, 'skill_' + id);
}

export function isUnlocked(eco: EconomyConfig, id: string, level: number): boolean {
  return Features.isUnlocked(eco, 'skill_' + id, level);
}

export function unlockedIds(eco: EconomyConfig, level: number): string[] {
  return ids(eco).filter((id) => isUnlocked(eco, id, level));
}

export function count(save: SaveData, id: string): number {
  return Math.trunc(save.tools[id] ?? 0);
}

export function add(save: SaveData, id: string, n = 1): void {
  save.tools[id] = count(save, id) + n;
}

export function price(eco: EconomyConfig, id: string): number {
  return Math.trunc(eco.toolPrice[id]);
}

/**
 * 到了解锁关的技能发 grantOnUnlock 个（只发一次）。返回这次新解锁的技能 id 列表。每次进度变化后调用。
 * 在「道具全部免费」的那几关（skills.freeAllUntil）里解锁的不发：反正免费、用不到库存，发了会一直攒到第 15 关，
 * 玩家要到二十几关才开始买（docs/01）
 */
export function syncUnlocks(save: SaveData, eco: EconomyConfig): string[] {
  const out: string[] = [];
  const granted = save.skillsGranted;
  for (const id of ids(eco)) {
    const from = unlockLevel(eco, id);
    // By progress alone: "everything open" in a test build must not hand out the gifts of all of them
    if (from > 0 && save.level >= from && !(id in granted)) {
      granted[id] = true;
      if (from > (eco.skills.freeAllUntil ?? 0)) add(save, id, eco.skills.grantOnUnlock);
      out.push(id);
    }
  }
  return out;
}

/**
 * 今天这个技能还有没有免费次。
 * - 配了 `skills.freeDaily`：每天的免费次**不分种类**，一共这么多次。原来是每种每天各免费一次，一天 4 个，
 *   玩家一天要用的道具基本不用花金币（docs/01）
 * - 没配：每种每天各一次
 */
export function freeAvailable(save: SaveData, id: string, eco?: EconomyConfig): boolean {
  const total = eco?.skills.freeDaily;
  if (total === undefined) return !(id in save.daily.toolFree);
  return Object.keys(save.daily.toolFree).length < total;
}

/**
 * 这一关用技能免不免费（docs/01：前面的关卡金币不够会玩不下去，所以前几关免费）：
 * - 第 1 关到 skills.freeAllUntil 关：随便用、都免费（每种每关的次数上限照旧）
 * - 到 skills.freeLevelUntil 关：每关第一次用（不分种类）免费
 * 免费的不扣库存、不记每天的免费次。usedAllThisLevel 是本关各种技能合计已用几次（界面层记，不传 = -1 = 不算这一条）；
 * levelId 为 0（不在关里）不送
 */
export function levelFree(eco: EconomyConfig, levelId: number, usedAllThisLevel: number): boolean {
  if (levelId <= 0 || usedAllThisLevel < 0) return false;
  if (levelId <= (eco.skills.freeAllUntil ?? 0)) return true;
  return levelId <= (eco.skills.freeLevelUntil ?? 0) && usedAllThisLevel === 0;
}

/** 第一次过了礼包关：已解锁的每种技能各送几个，返回送了哪几种（docs/01） */
export function grantGift(save: SaveData, eco: EconomyConfig, levelId: number): string[] {
  const g = eco.skills.gift;
  if (!g || levelId !== g.after) return [];
  const ids = unlockedIds(eco, save.level);
  for (const id of ids) add(save, id, g.count);
  return ids;
}

export interface UseResult {
  ok: boolean;
  free: boolean;
  reason: '' | 'locked' | 'limit' | 'empty';
}

/**
 * 使用前调用。usedThisLevel 是本关已用次数（界面层记）。
 * ok 时已经扣了库存（或记了免费次），界面层随后去调 Rules。
 */
/**
 * 第 levelId 关每种技能最多用几次。道具不限次数（道具是靠金币买的），只有全部免费的那几关
 * （skills.freeAllUntil 以前）限次数，不然能无限白用：每种 toolMaxFree 次，toolMaxFreeById 单独配的按它的（撤销 3 次）
 */
export function maxPerLevel(eco: EconomyConfig, levelId: number, id = ''): number {
  if (levelId <= 0 || levelId > (eco.skills.freeAllUntil ?? 0)) return Infinity;
  return eco.toolMaxFreeById?.[id] ?? eco.toolMaxFree;
}

/** 这个技能现在用得了吗（不扣库存，界面层提醒用道具时先问一下）：'' = 能用，其余同 tryUse 的 reason */
export function canUse(save: SaveData, eco: EconomyConfig, id: string, usedThisLevel: number, levelId = 0, usedAllThisLevel = -1): UseResult['reason'] {
  if (!isUnlocked(eco, id, save.level)) return 'locked';
  if (usedThisLevel >= maxPerLevel(eco, levelId, id)) return 'limit';
  if (levelFree(eco, levelId, usedAllThisLevel)) return '';
  if (!freeAvailable(save, id, eco) && count(save, id) <= 0) return 'empty';
  return '';
}

export function tryUse(save: SaveData, eco: EconomyConfig, id: string, usedThisLevel: number, day: number, levelId = 0, usedAllThisLevel = -1): UseResult {
  Daily.roll(save, day);
  if (!isUnlocked(eco, id, save.level)) return { ok: false, free: false, reason: 'locked' };
  if (usedThisLevel >= maxPerLevel(eco, levelId, id)) return { ok: false, free: false, reason: 'limit' };
  if (levelFree(eco, levelId, usedAllThisLevel)) {
    return { ok: true, free: true, reason: '' };
  }
  if (!freeAvailable(save, id, eco) && count(save, id) <= 0) return { ok: false, free: false, reason: 'empty' };
  if (freeAvailable(save, id, eco)) {
    // 不分种类时记成「第几次_哪个」：同一种一天用两次免费的也各占一格
    save.daily.toolFree[eco.skills.freeDaily === undefined ? id : `${Object.keys(save.daily.toolFree).length}_${id}`] = true;
    return { ok: true, free: true, reason: '' };
  }
  Wallet.spendTool(save, id);
  return { ok: true, free: false, reason: '' };
}

/**
 * 新技能强制教学的那一次（用的是解锁时送的那一个，docs/01）：前几关照旧免费；之后有库存扣库存，没有就白送；不占当天共享的免费次。
 * 走 tryUse 的话先用掉的是当天的免费次，送的那一个留着，玩家当天自己想用技能时免费次已经没了
 */
export function useForTutorial(save: SaveData, eco: EconomyConfig, id: string, day: number, levelId = 0, usedAllThisLevel = -1): void {
  Daily.roll(save, day);
  // 前几关本来就免费（levelFree）：照旧不扣
  if (levelFree(eco, levelId, usedAllThisLevel)) return;
  if (count(save, id) > 0) Wallet.spendTool(save, id);
}

/** 金币买 1 个 */
export function buy(save: SaveData, eco: EconomyConfig, id: string): boolean {
  const p = price(eco, id);
  if (save.coins < p) return false;
  Wallet.spendCoins(save, p);
  save.tools[id] = count(save, id) + 1;
  return true;
}
