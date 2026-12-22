// Ad click guard: pauses every ad on a device that clicks ads far too often (docs/01 §7.1). Repeated clicks by one user are
// invalid traffic and put the whole AdMob account at risk; the AdMob console can only cap impressions, so the limit is here.
// Pure logic: the caller passes the time (unix seconds) and keeps the state on the device (services/adGuard.ts). Never in the cloud save.
import { isObject } from '../util';

/** ads.json `clickGuard` */
export interface AdGuardRule {
  enabled: boolean;
  /** Pause when one ad gets this many clicks (tapping on and on at an ad that does not react or close) */
  oneAd: { clicks: number };
  /** Pause when this many clicks fall within `minutes` */
  burst: { clicks: number; minutes: number };
  /** Pause when this many clicks fall within `hours` */
  day: { clicks: number; hours: number };
  /** Pause when `clicked` of the last `shown` full screen ads were clicked */
  streak: { clicked: number; shown: number };
  /** Length of a pause */
  pauseHours: number;
  /** A pause that starts within `repeatDays` of the end of the last one lasts `repeatPauseHours` */
  repeatDays: number;
  repeatPauseHours: number;
}

export type AdFormat = 'rewarded' | 'interstitial' | 'banner';

/** One thing that happened to an ad, as the platform reports it */
export interface AdEvent {
  /** Unique: the native side repeats an event until the script has confirmed it (the app may be killed in between) */
  k: string;
  kind: 'shown' | 'click';
  format: AdFormat;
  /** Which ad: the same for every click on one ad */
  ad: string;
  placement: string;
  /** Unix seconds */
  at: number;
}

export type AdGuardReason = 'ad' | 'burst' | 'day' | 'streak';

export interface AdGuardPause {
  reason: AdGuardReason;
  /** Clicks counted by the rule that fired */
  clicks: number;
  hours: number;
}

export interface AdGuardState {
  /** The latest time seen: a clock set back moves everything below back by the same amount */
  seen: number;
  /** The last full screen ads shown, oldest first; hit = clicked at least once */
  shown: { ad: string; hit: boolean }[];
  /** Every click, oldest first, also several on one ad */
  clicks: { k: string; ad: string; at: number }[];
  /** The running or the last pause; until = 0: never paused */
  from: number;
  until: number;
  reason: AdGuardReason | '';
}

export function fresh(now: number): AdGuardState {
  return { seen: now, shown: [], clicks: [], from: 0, until: 0, reason: '' };
}

/** Reads a stored state; anything damaged is dropped, and a pause can never be longer than the config allows */
export function load(raw: unknown, rule: AdGuardRule, now: number): AdGuardState {
  const s = fresh(now);
  if (!isObject(raw)) return s;
  const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
  s.seen = num(raw.seen) || now;
  if (Array.isArray(raw.shown)) for (const x of raw.shown) if (isObject(x) && typeof x.ad === 'string') s.shown.push({ ad: x.ad, hit: x.hit === true });
  if (Array.isArray(raw.clicks)) for (const x of raw.clicks) if (isObject(x) && typeof x.k === 'string' && num(x.at) > 0) s.clicks.push({ k: x.k, ad: typeof x.ad === 'string' ? x.ad : '', at: num(x.at) });
  s.from = num(raw.from);
  s.until = Math.min(num(raw.until), s.from + Math.max(rule.pauseHours, rule.repeatPauseHours) * 3600);
  if (raw.reason === 'ad' || raw.reason === 'burst' || raw.reason === 'day' || raw.reason === 'streak') s.reason = raw.reason;
  tick(s, now);
  return s;
}

/**
 * The time goes on. A clock set back takes every stored time with it: what was left of a pause stays left,
 * so turning the clock neither ends nor stretches it
 */
export function tick(s: AdGuardState, now: number): void {
  const back = s.seen - now;
  if (back > 0) {
    for (const c of s.clicks) c.at -= back;
    if (s.until > 0) {
      s.from -= back;
      s.until -= back;
    }
  }
  s.seen = now;
}

export function isPaused(s: AdGuardState): boolean {
  return s.until > s.seen;
}

/** Seconds left of the pause, 0 = not paused */
export function pauseLeft(s: AdGuardState): number {
  return Math.max(0, s.until - s.seen);
}

/** Counts one event. Returns the pause it starts, or null. Nothing is counted while paused: a pause ends with a clean slate */
export function add(s: AdGuardState, rule: AdGuardRule, e: AdEvent, now: number): AdGuardPause | null {
  tick(s, now);
  if (!rule.enabled || isPaused(s)) return null;
  // Repeated by the native side after a pause that already counted it
  if (s.until > 0 && e.at > 0 && e.at <= s.until) return null;
  const full = e.format !== 'banner';
  let ad = full ? s.shown.find((x) => x.ad === e.ad) : undefined;
  if (full && !ad) {
    ad = { ad: e.ad, hit: false };
    s.shown.push(ad);
    if (s.shown.length > rule.streak.shown) s.shown.splice(0, s.shown.length - rule.streak.shown);
  }
  if (e.kind !== 'click' || s.clicks.some((c) => c.k === e.k)) return null;
  if (ad) ad.hit = true;
  // A click may be reported late (the script sleeps while the ad covers the game), never from the future
  s.clicks.push({ k: e.k, ad: e.ad, at: Math.min(e.at > 0 ? e.at : now, now) });
  s.clicks.sort((a, b) => a.at - b.at);
  const keep = now - Math.max(rule.day.hours * 3600, rule.burst.minutes * 60);
  s.clicks = s.clicks.filter((c) => c.at > keep);
  const why = check(s, rule);
  if (!why) return null;
  const repeat = s.until > 0 && now - s.until <= rule.repeatDays * 86400;
  const hours = repeat ? rule.repeatPauseHours : rule.pauseHours;
  s.from = now;
  s.until = now + hours * 3600;
  s.reason = why.reason;
  s.shown = [];
  s.clicks = [];
  return { ...why, hours };
}

function check(s: AdGuardState, rule: AdGuardRule): { reason: AdGuardReason; clicks: number } | null {
  // Clicks reported late come in any order, so the window may lie anywhere, not only before now
  const most = (span: number): number => {
    let best = 0;
    for (let i = 0, j = 0; i < s.clicks.length; i++) {
      while (s.clicks[i].at - s.clicks[j].at > span) j++;
      best = Math.max(best, i - j + 1);
    }
    return best;
  };
  let one = 0;
  for (const c of s.clicks) one = Math.max(one, s.clicks.filter((x) => x.ad === c.ad).length);
  if (one >= rule.oneAd.clicks) return { reason: 'ad', clicks: one };
  const burst = most(rule.burst.minutes * 60);
  if (burst >= rule.burst.clicks) return { reason: 'burst', clicks: burst };
  const day = most(rule.day.hours * 3600);
  if (day >= rule.day.clicks) return { reason: 'day', clicks: day };
  const hit = s.shown.filter((x) => x.hit).length;
  if (s.shown.length >= rule.streak.shown && hit >= rule.streak.clicked) return { reason: 'streak', clicks: hit };
  return null;
}
