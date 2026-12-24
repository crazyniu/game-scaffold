// The rating card after a win (core/meta/review.ts, docs/01 §7). Numbers from ads.json, not written here.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as Cloud from '../assets/scripts/core/meta/cloud';
import * as Meta from '../assets/scripts/core/meta/meta';
import * as PlayerData from '../assets/scripts/core/meta/playerData';
import * as Review from '../assets/scripts/core/meta/review';
import { ads, eco, fresh } from './helpers';

const ECO = eco();
const CFG = ads().review!;
const DAY = 20000;
const T0 = DAY * 86400;

/** A player installed on DAY, now in a launch begun on the next day, no ads for a long while */
function returning(level = 30) {
  const s = fresh(ECO, level);
  Review.noteLaunch(s, DAY);
  s.ads.rewardedAt = -1e5;
  s.ads.interstitialAt = -1e5;
  return s;
}
const later = (level: number, launchDay = DAY + 1, now = T0 + 86400 + 3600, lastAd = -Infinity) => ({ level, launchDay, now, lastAd });

describe('rating card', () => {
  it('ads.json: level 8, 3 asks, 30 days apart', () => {
    assert.equal(CFG.minLevel, 8);
    assert.equal(CFG.maxAsks, 3);
    assert.equal(CFG.cooldownDays, 30);
    assert.ok(CFG.afterAdSeconds > 0 && CFG.delaySeconds > 0);
  });

  it('only after winning minLevel or later', () => {
    const s = returning();
    assert.equal(Review.check(s, CFG, later(CFG.minLevel - 1)), 'level');
    assert.equal(Review.check(s, CFG, later(CFG.minLevel)), '');
    assert.equal(Review.check(s, CFG, later(CFG.minLevel + 20)), '');
  });

  it('never in a launch begun on the install day, nor before the install day is known', () => {
    const s = fresh(ECO, 30);
    assert.equal(Review.check(s, CFG, later(20)), 'first day', 'no install day yet');
    Review.noteLaunch(s, DAY);
    assert.equal(s.review.installDay, DAY);
    Review.noteLaunch(s, DAY + 5);
    assert.equal(s.review.installDay, DAY, 'later launches keep the install day');
    assert.equal(Review.check(s, CFG, later(20, DAY, T0 + 3600)), 'first day', 'first session');
    assert.equal(Review.check(s, CFG, later(20, DAY, T0 + 2 * 86400)), 'first day', 'first session still running days later');
    assert.equal(Review.check(s, CFG, later(20, DAY + 1)), '', 'a launch on a later day');
  });

  it('at most maxAsks, cooldownDays apart; ask_index counts 1..maxAsks', () => {
    const s = returning();
    let now = T0 + 86400 + 3600;
    for (let i = 1; i <= CFG.maxAsks; i++) {
      assert.equal(Review.check(s, CFG, later(20, DAY + 1, now)), '');
      assert.equal(Review.mark(s, now), i);
      assert.equal(Review.check(s, CFG, later(21, DAY + 1, now + 60)), i < CFG.maxAsks ? 'cooldown' : 'max asks');
      assert.equal(Review.check(s, CFG, later(21, DAY + 1, now + CFG.cooldownDays * 86400 - 1)), i < CFG.maxAsks ? 'cooldown' : 'max asks');
      now += CFG.cooldownDays * 86400;
    }
    assert.equal(s.review.asks, CFG.maxAsks);
    assert.equal(Review.check(s, CFG, later(99, DAY + 400, now + 365 * 86400)), 'max asks');
  });

  it('not right after a rewarded or interstitial ad', () => {
    const now = T0 + 86400 + 3600;
    const s = returning();
    s.ads.rewardedAt = now - 5;
    assert.equal(Review.check(s, CFG, later(20, DAY + 1, now)), 'after ad');
    s.ads.rewardedAt = now - CFG.afterAdSeconds;
    assert.equal(Review.check(s, CFG, later(20, DAY + 1, now)), '');
    Meta.markInterstitial(s, 19, now - 10);
    assert.equal(Review.check(s, CFG, later(20, DAY + 1, now)), 'after ad');
    assert.equal(Review.check(returning(), CFG, later(20, DAY + 1, now, now - 5)), 'after ad', 'one that was not watched to its end');
  });

  it('off without config or with maxAsks 0', () => {
    const s = returning();
    assert.equal(Review.check(s, undefined, later(20)), 'off');
    assert.equal(Review.check(s, { ...CFG, maxAsks: 0 }, later(20)), 'off');
  });

  it('the save carries it; a cloud copy keeps the higher count and the earlier install', () => {
    const local = returning();
    Review.mark(local, T0 + 86400);
    const raw = JSON.parse(JSON.stringify(local)) as Record<string, unknown>;
    delete raw.review;
    const old = PlayerData.load(raw, ECO);
    assert.deepEqual(old.review, Review.fresh(), 'saves from before the field get the defaults');
    const cloud = fresh(ECO, 40);
    Review.noteLaunch(cloud, DAY - 3);
    const kept = Cloud.adopt(cloud, local);
    assert.deepEqual(kept.review, { installDay: DAY - 3, asks: 1, lastAt: T0 + 86400 });
    assert.equal(PlayerData.load(JSON.parse(JSON.stringify(kept)), ECO).review.asks, 1);
  });
});
