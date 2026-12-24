// 技能的开放关（0 = 这个游戏没有它），见 docs/01。level 传玩家当前所在关（save.level）。
import type { EconomyConfig } from '../config';

export function unlockLevel(eco: EconomyConfig, feature: string): number {
  return Math.trunc(eco.features[feature]);
}

/** Test builds open everything (core/meta/testOpen.ts): every feature and booster counts as open, progress stays as it is */
let openAll = false;

export function setOpenAll(on: boolean): void {
  openAll = on;
}

export function isUnlocked(eco: EconomyConfig, feature: string, level: number): boolean {
  const at = unlockLevel(eco, feature);
  return at > 0 && (openAll || level >= at);
}
