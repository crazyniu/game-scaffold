// Click guard numbers (docs/01 §7.1): simulates players and reports how many player-days get paused with ads.json `clickGuard`.
// Run it before changing the numbers: ./run.sh guard-sim [--players=2000] [--days=30] [--one=5] [--burst=8/10] [--day=30/24] [--streak=10/10]
// The rates are the ones measured in our live games 2026-12-01..22: normal players click 9% of the interstitials and 18% of the
// rewarded ads; 9 of 10 clicked ads get one click, very few get four or more. "eager" is a player far above that (45% / 42%).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AdsConfig } from '../../assets/scripts/core/config';
import * as AdGuard from '../../assets/scripts/core/meta/adGuard';
import { Rng } from '../../assets/scripts/core/rng/rng';

const CONFIG = join(dirname(fileURLToPath(import.meta.url)), '../../assets/resources/config');
const ads = JSON.parse(readFileSync(join(CONFIG, 'ads.json'), 'utf8')) as AdsConfig;
const arg = (k: string): string | undefined => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1];
const pair = (k: string, d: [number, number]): [number, number] => {
  const v = arg(k)?.split('/').map(Number);
  return v && v.length === 2 ? [v[0], v[1]] : d;
};
const base = ads.clickGuard;
if (!base) throw new Error('ads.json has no clickGuard');
const [burst, minutes] = pair('burst', [base.burst.clicks, base.burst.minutes]);
const [day, hours] = pair('day', [base.day.clicks, base.day.hours]);
const [clicked, shown] = pair('streak', [base.streak.clicked, base.streak.shown]);
const rule: AdGuard.AdGuardRule = {
  ...base,
  enabled: true,
  oneAd: { clicks: Number(arg('one') ?? base.oneAd.clicks) },
  burst: { clicks: burst, minutes },
  day: { clicks: day, hours },
  streak: { clicked, shown },
};
const PLAYERS = Number(arg('players') ?? 2000);
const DAYS = Number(arg('days') ?? 30);

interface Player {
  name: string;
  /** Chance that an ad is clicked */
  inter: number;
  rewarded: number;
  banner: number;
  /** Clicks on a clicked ad: chance of exactly 1, 2, 3; the rest are 4 to `most` */
  taps: [number, number, number];
  /** Most clicks on one ad (default 4) */
  most?: number;
  /** Minutes played a day [from, to] */
  play: [number, number];
}

// Measured on Android, ad minutes with clicks: 837 with one click, 75 with two, 9 with three, 2 with four
// (without three devices that gave one ad 8-10 clicks: those are the ones to pause)
const TAPS: [number, number, number] = [0.907, 0.081, 0.01];
const PEOPLE: Player[] = [
  { name: 'normal, 10-60 min a day', inter: 0.09, rewarded: 0.18, banner: 0.01, taps: TAPS, play: [10, 60] },
  { name: 'normal, 2-4 h a day', inter: 0.09, rewarded: 0.18, banner: 0.01, taps: TAPS, play: [120, 240] },
  { name: 'eager 45% / 42%, 10-60 min', inter: 0.45, rewarded: 0.42, banner: 0.02, taps: TAPS, play: [10, 60] },
  { name: 'eager 45% / 42%, 2-4 h', inter: 0.45, rewarded: 0.42, banner: 0.02, taps: TAPS, play: [120, 240] },
  { name: 'BAD: every ad, one click', inter: 1, rewarded: 1, banner: 0.1, taps: [1, 0, 0], play: [30, 120] },
  { name: 'BAD: taps on and on, 40% of ads', inter: 0.4, rewarded: 0.4, banner: 0, taps: [0.3, 0.1, 0.1], most: 30, play: [30, 120] },
];

for (const p of PEOPLE) {
  let days = 0;
  let paused = 0;
  let hit = 0;
  let adsSeen = 0;
  let clicks = 0;
  const why: Record<string, number> = {};
  let untilFirst = 0;
  for (let n = 0; n < PLAYERS; n++) {
    const rng = new Rng(n * 7919 + 17);
    const s = AdGuard.fresh(1);
    let id = 0;
    let first = 0;
    const show = (format: AdGuard.AdFormat, rate: number, now: number): void => {
      const ad = `a${++id}`;
      adsSeen++;
      AdGuard.add(s, rule, { k: `s${id}`, kind: 'shown', format, ad, placement: '', at: now }, now);
      if (rng.randf() >= rate) return;
      const r = rng.randf();
      const taps = r < p.taps[0] ? 1 : r < p.taps[0] + p.taps[1] ? 2 : r < p.taps[0] + p.taps[1] + p.taps[2] ? 3 : rng.rangeI(4, p.most ?? 4);
      for (let i = 0; i < taps; i++) {
        clicks++;
        const got = AdGuard.add(s, rule, { k: `c${id}.${i}`, kind: 'click', format, ad, placement: '', at: now + 5 + i }, now + 5 + i);
        if (!got) continue;
        paused++;
        why[got.reason] = (why[got.reason] ?? 0) + 1;
        if (!first) first = id;
      }
    };
    for (let d = 0; d < DAYS; d++) {
      days++;
      // About the same hour every day, three hours up or down
      let now = 1e6 + d * 86400 + rng.rangeI(0, 10800);
      const end = now + rng.rangeI(p.play[0], p.play[1]) * 60;
      let lastInter = 0;
      let lastRewarded = 0;
      let levels = 0;
      while (now < end) {
        now += rng.rangeI(40, 130);
        AdGuard.tick(s, now);
        levels++;
        if (AdGuard.isPaused(s)) continue;
        if (rng.randf() < 0.3) {
          show('rewarded', p.rewarded, now);
          now += 30;
          lastRewarded = now;
        }
        if (rng.randf() < p.banner) show('banner', 1, now);
        const c = ads.interstitial;
        if (levels >= c.minLevelsBetween && now - lastInter >= c.minSeconds && now - lastRewarded >= c.skipAfterRewardedSeconds) {
          show('interstitial', p.inter, now);
          now += 15;
          lastInter = now;
          levels = 0;
        }
      }
    }
    if (first) {
      hit++;
      untilFirst += first;
    }
  }
  const pct = (a: number, b: number): string => `${((100 * a) / b).toFixed(2)}%`;
  console.log(
    `${p.name.padEnd(32)} paused on ${pct(paused, days).padStart(7)} of days, ${pct(hit, PLAYERS).padStart(7)} of players in ${DAYS} days` +
      ` | ${(adsSeen / days).toFixed(1)} ads, ${(clicks / days).toFixed(1)} clicks a day | first pause after ${hit ? Math.round(untilFirst / hit) : '-'} ads | ${JSON.stringify(why)}`,
  );
}
