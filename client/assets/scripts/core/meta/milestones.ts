// Progress chests (from Animal Out, owner 2026-12-12 "the scaffold matches Animal Out"): a few chosen levels (`milestones.levels`
// in economy.json) give `milestones.coins` the first time they are cleared. The result page shows a bar "N more levels to the chest",
// the level path puts a chest beside those stops until they are cleared. Settled in settle.ts. Pure logic.
import type { EconomyConfig } from '../config';

/** Coins for clearing `level` the first time (0 when it is not a milestone) */
export function coinsFor(eco: EconomyConfig, level: number): number {
  const m = eco.milestones;
  return m && m.levels.includes(level) ? m.coins : 0;
}

export function isMilestone(eco: EconomyConfig, level: number): boolean {
  return !!eco.milestones?.levels.includes(level);
}

/**
 * Bar towards the next chest after `done` levels are cleared: `have` of `need` levels since the previous chest,
 * `got` = `done` is a chest level itself (the chest was just opened). need 0 = no chest left (bar hidden).
 * `won` false = level `done` was cleared some time ago (a replay): its chest is gone, the bar shows the way to the next one.
 * Past the last listed chest the list does not repeat
 */
export function progress(eco: EconomyConfig, done: number, won = true): { have: number; need: number; got: boolean } {
  let prev = 0;
  for (const m of eco.milestones?.levels ?? []) {
    if (done < m || (won && done === m)) return { have: done - prev, need: m - prev, got: done === m };
    prev = m;
  }
  return { have: 0, need: 0, got: false };
}
