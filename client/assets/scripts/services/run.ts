import type { SaveData } from '../core/meta/save';
import * as Round from '../core/play/round';
import * as TestMode from '../devtools/testMode';
import { App } from './app';

/** The unfinished level of the save, or null (robot play and test mode start every level anew) */
export function pendingRun(): Round.Round | null {
  return App.flags.autoplay || TestMode.isOn() ? null : Round.pending(App.save.data);
}

/** The level Play leads to: the unfinished one, else the next one */
export function nextLevel(): number {
  return pendingRun()?.level ?? App.save.data.level;
}

/** Statistics: the attempt ends because the save was switched to a cloud copy (CloudRuns) */
export function trackAbandoned(run: Round.Round, save: SaveData): void {
  App.track('level_end', {
    level_name: String(run.level), level: run.level, replay: run.level < save.level, coins: save.coins, success: false, result: 'quit',
    reason: 'cloud_switch', moved: run.moved, seconds: Math.round(run.clock),
  });
}
