// The store's own rating card after a win. Pure rules: the result page asks `check` a few seconds after it opened and, when that says
// yes, calls `mark` and asks the platform (App.platform.requestReview). No question before it, no reward, no star dialog of our own.
import type { ReviewConfig } from '../config';
import type { SaveData } from './save';

/** What the save keeps (save.review) */
export interface ReviewSave {
  /** Local day (clock.today) of the first launch that recorded this; -1 = not yet */
  installDay: number;
  /** Cards asked for so far (the OS may have shown nothing: it still counts) */
  asks: number;
  /** When the last one was asked (unix seconds, wall clock); 0 = never */
  lastAt: number;
}

export function fresh(): ReviewSave {
  return { installDay: -1, asks: 0, lastAt: 0 };
}

/** Every launch: the first one sets the install day (saves from before this field start counting from today) */
export function noteLaunch(save: SaveData, day: number): void {
  if (save.review.installDay < 0) save.review.installDay = day;
}

export interface ReviewMoment {
  /** The level just won */
  level: number;
  /** Local day this app launch started on: a session that began on the install day never asks, even past midnight */
  launchDay: number;
  /** Unix seconds now (wall clock, same scale as save.ads and save.review.lastAt) */
  now: number;
  /** When an ad was on the screen last in this launch, also one that was not watched to its end; none = -Infinity */
  lastAd: number;
}

/** Why not ('' = ask now). The reasons are for the debug log only */
export function check(save: SaveData, cfg: ReviewConfig | undefined, m: ReviewMoment): string {
  if (!cfg || cfg.maxAsks <= 0) return 'off';
  const r = save.review;
  if (m.level < cfg.minLevel) return 'level';
  if (r.installDay < 0 || m.launchDay <= r.installDay) return 'first day';
  if (r.asks >= cfg.maxAsks) return 'max asks';
  if (r.lastAt > 0 && m.now - r.lastAt < cfg.cooldownDays * 86400) return 'cooldown';
  const lastAd = Math.max(m.lastAd, save.ads.rewardedAt, save.ads.interstitialAt);
  if (m.now - lastAd < cfg.afterAdSeconds) return 'after ad';
  return '';
}

/** Count an ask; returns its number (1..maxAsks) for review_prompt's ask_index */
export function mark(save: SaveData, now: number): number {
  save.review.asks += 1;
  save.review.lastAt = now;
  return save.review.asks;
}

/** Taking the cloud copy keeps the most asked and earliest install of the two, so a second device does not ask again */
export function merge(cloud: ReviewSave, local: ReviewSave): ReviewSave {
  const days = [cloud.installDay, local.installDay].filter((d) => d >= 0);
  return {
    installDay: days.length > 0 ? Math.min(...days) : -1,
    asks: Math.max(cloud.asks, local.asks),
    lastAt: Math.max(cloud.lastAt, local.lastAt),
  };
}
