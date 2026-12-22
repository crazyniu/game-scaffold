// A game with ads has the click guard switched on and the native click callbacks connected (docs/01 §7.1). A game that takes
// files over from an older copy loses them without any error, so this is checked here and in ./run.sh release-audit.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { it } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { AdsConfig } from '../assets/scripts/core/config';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
const hasAds = (JSON.parse(read('game.json')) as { ads?: { enabled?: boolean } }).ads?.enabled === true;
const count = (text: string, part: string): number => text.split(part).length - 1;

it('ads.json: click guard on, sensible numbers, a pause before interstitials', { skip: !hasAds }, () => {
  const ads = JSON.parse(read('client/assets/resources/config/ads.json')) as AdsConfig;
  const g = ads.clickGuard;
  assert.ok(g, 'clickGuard is missing');
  assert.equal(g.enabled, true);
  for (const n of [g.oneAd.clicks, g.burst.clicks, g.day.clicks, g.streak.clicked]) assert.ok(n >= 3 && n <= 60, `click limit ${n}`);
  assert.ok(g.streak.clicked <= g.streak.shown);
  assert.ok(g.pauseHours >= 24 && g.repeatPauseHours >= g.pauseHours);
  assert.ok((ads.interstitial.leadSeconds ?? 1) >= 0.5);
});

it('native code reports clicks of all three formats and obeys the pause', { skip: !hasAds }, () => {
  const android = 'client/native/engine/android/app';
  const on = read(`${android}/ads/on/com/cocos/game/GameAds.java`);
  assert.equal(count(on, 'public void onAdClicked()'), 3, 'GameAds.java: onAdClicked for rewarded, interstitial, banner');
  assert.equal(count(on, 'public void onAdShowedFullScreenContent()'), 2);
  assert.ok(on.includes('"game.adevent"'));
  assert.ok(read(`${android}/src/com/cocos/game/GameBridge.java`).includes('"game.adguard"'));
  const ios = read('client/native/engine/ios/game/GameBridge.mm');
  for (const s of ['adDidRecordClick:', 'bannerViewDidRecordClick:', 'adWillPresentFullScreenContent:', '@"game.adevent"', '@"game.adguard"'])
    assert.ok(ios.includes(s), `GameBridge.mm: ${s}`);
  const script = read('client/assets/scripts/platform/platformNative.ts');
  for (const s of ["'game.adevent'", "'game.adguard'", 'this.beforeAds()']) assert.ok(script.includes(s), `platformNative.ts: ${s}`);
  assert.ok(read('client/assets/scripts/services/app.ts').includes('new AdGuardService('));
});
