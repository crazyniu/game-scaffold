// Click guard (core/meta/adGuard.ts, services/adGuard.ts, docs/01 §7.1).
import assert from 'node:assert/strict';
import { it } from 'node:test';
import * as G from '../assets/scripts/core/meta/adGuard';
import { AdGuardService, type AdGuardHost } from '../assets/scripts/services/adGuard';

const rule: G.AdGuardRule = {
  enabled: true,
  oneAd: { clicks: 5 },
  burst: { clicks: 8, minutes: 10 },
  day: { clicks: 30, hours: 24 },
  streak: { clicked: 10, shown: 10 },
  pauseHours: 24,
  repeatDays: 7,
  repeatPauseHours: 168,
};
const T0 = 1_800_000_000;
const H = 3600;
let id = 0;
const ev = (kind: 'shown' | 'click', ad: string, at: number, format: G.AdFormat = 'interstitial'): G.AdEvent => ({ k: `e${++id}`, kind, format, ad, placement: 'p', at });
/** Shows an ad and clicks it n times; returns the pause it starts */
function ad(s: G.AdGuardState, name: string, clicks: number, at: number, format: G.AdFormat = 'interstitial'): G.AdGuardPause | null {
  let got = G.add(s, rule, ev('shown', name, at, format), at);
  for (let i = 0; i < clicks; i++) got = G.add(s, rule, ev('click', name, at + i, format), at + i) ?? got;
  return got;
}

it('tapping on and on at one ad pauses, for every format', () => {
  for (const f of ['interstitial', 'rewarded', 'banner'] as const) {
    const s = G.fresh(T0);
    assert.equal(ad(s, 'a', 4, T0, f), null);
    assert.deepEqual(G.add(s, rule, ev('click', 'a', T0 + 9, f), T0 + 9), { reason: 'ad', clicks: 5, hours: 24 });
    assert.equal(G.pauseLeft(s), 24 * H);
  }
});

it('many clicks on different ads: within minutes, within a day, every ad in a row', () => {
  const burst = G.fresh(T0);
  for (let i = 0; i < 3; i++) assert.equal(ad(burst, `b${i}`, 2, T0 + i * 100), null);
  assert.equal(ad(burst, 'b3', 2, T0 + 400)?.reason, 'burst');

  const day = G.fresh(T0);
  let got: G.AdGuardPause | null = null;
  for (let i = 0; i < 30; i++) {
    assert.equal(got, null);
    // Two ads without a click between them, so it is not a streak
    ad(day, `x${i}`, 0, T0 + i * 1200);
    got = ad(day, `d${i}`, 1, T0 + i * 1200);
  }
  assert.deepEqual(got, { reason: 'day', clicks: 30, hours: 24 });

  const streak = G.fresh(T0);
  for (let i = 0; i < 9; i++) assert.equal(ad(streak, `s${i}`, 1, T0 + i * 300, 'rewarded'), null);
  assert.equal(ad(streak, 's9', 1, T0 + 2700, 'rewarded')?.reason, 'streak');
});

it('old clicks do not count; a normal player is never paused', () => {
  const s = G.fresh(T0);
  // 90 days, 40 ads a day, every fifth clicked
  for (let i = 0; i < 3600; i++) assert.equal(ad(s, `n${i}`, i % 5 === 0 ? 1 : 0, T0 + i * 2160), null);
  assert.ok(s.clicks.length <= 9);
  assert.equal(s.shown.length, 10);
});

it('second pause within 7 days of the last one lasts 7 days, later 24 hours again', () => {
  const s = G.fresh(T0);
  ad(s, 'a', 5, T0);
  assert.equal(ad(s, 'while paused', 9, T0 + H), null);
  const end = s.until;
  G.tick(s, end);
  assert.equal(G.isPaused(s), false);
  assert.equal(ad(s, 'b', 5, end + 6 * 24 * H)?.hours, 168);
  assert.equal(ad(s, 'c', 5, s.until + 8 * 24 * H)?.hours, 24);
});

it('clock: back keeps what was left of the pause, never more and never less', () => {
  const s = G.fresh(T0);
  ad(s, 'a', 5, T0);
  G.tick(s, T0 + 4 * H);
  const left = G.pauseLeft(s);
  for (const at of [T0 - 1000 * H, T0 - 2000 * H]) {
    G.tick(s, at);
    assert.equal(G.pauseLeft(s), left);
  }
  G.tick(s, T0 - 2000 * H + left);
  assert.equal(G.isPaused(s), false);
  // Clicks move along: four before the change and one after it are still five
  const c = G.fresh(T0);
  for (let i = 0; i < 4; i++) G.add(c, rule, ev('click', 'q', T0), T0);
  assert.equal(G.add(c, rule, ev('click', 'q', T0 - 99 * H), T0 - 99 * H)?.reason, 'ad');
});

it('events repeated by the native side count once, also after the pause', () => {
  const s = G.fresh(T0);
  const e = ev('click', 'a', T0);
  for (let i = 0; i < 9; i++) assert.equal(G.add(s, rule, e, T0), null);
  const old = [0, 1, 2, 3].map(() => ev('click', 'a', T0));
  for (const x of old) G.add(s, rule, x, T0);
  assert.equal(G.isPaused(s), true);
  const later = s.until + 1;
  for (const x of [e, ...old]) assert.equal(G.add(s, rule, x, later), null);
  assert.equal(s.clicks.length, 0);
});

it('damaged state is dropped; a pause is never longer than the config allows', () => {
  for (const raw of [null, 7, 'x', [], { clicks: 'x', shown: [1, {}], until: 'soon', seen: NaN }]) {
    const s = G.load(raw, rule, T0);
    assert.equal(G.isPaused(s), false);
    assert.equal(s.clicks.length, 0);
  }
  assert.equal(G.pauseLeft(G.load({ seen: T0, from: T0, until: T0 + 9e9, reason: 'ad' }, rule, T0)), 168 * H);
  assert.equal(G.isPaused(G.load({ seen: T0, from: 0, until: T0 + 9e9 }, rule, T0)), false);
});

class FakeHost implements AdGuardHost {
  disk = new Map<string, string>();
  sent: string[] = [];
  paused = false;
  full = false;
  onAdEvent: (e: G.AdEvent) => void = () => undefined;
  beforeAds: () => void = () => undefined;
  loadData(key: string): string {
    return this.disk.get(key) ?? '';
  }
  saveData(key: string, value: string): void {
    if (this.full) throw new Error('full');
    this.disk.set(key, value);
  }
  track(event: string, params: Record<string, unknown> = {}): void {
    this.sent.push(`${event} ${Object.values(params).join(' ')}`);
  }
  setAdsPaused(on: boolean): void {
    this.paused = on;
  }
}

it('service: pauses, reports, survives a restart, ends by itself, reset', () => {
  let now = T0;
  const host = new FakeHost();
  const start = (h: FakeHost, r: G.AdGuardRule | null = rule): AdGuardService => {
    const s = new AdGuardService(h, r, () => now);
    h.beforeAds();
    return s;
  };
  start(host);
  for (let i = 0; i < 5; i++) host.onAdEvent(ev('click', 'a', now, 'rewarded'));
  assert.equal(host.paused, true);
  assert.deepEqual(host.sent, [...Array<string>(5).fill('ad_clicked rewarded p'), 'ad_guard_pause ad 5 24']);

  const again = new FakeHost();
  again.disk = host.disk;
  const s = start(again);
  assert.equal(again.paused, true);
  now += 24 * H + 9;
  s.tick();
  assert.equal(again.paused, false);

  for (let i = 0; i < 5; i++) again.onAdEvent(ev('click', 'b', now));
  assert.equal(again.paused, true);
  s.reset();
  assert.equal(again.paused, false);

  const off = new FakeHost();
  off.disk.set('ad_guard', host.disk.get('ad_guard') ?? '');
  start(off, { ...rule, enabled: false });
  for (let i = 0; i < 50; i++) off.onAdEvent(ev('click', 'a', now));
  assert.equal(off.paused, false);
  assert.equal(off.sent.length, 50);
});

it('service: storage full: the event is not confirmed (it throws), the pause holds anyway', () => {
  const host = new FakeHost();
  new AdGuardService(host, rule, () => T0);
  host.beforeAds();
  host.full = true;
  for (let i = 0; i < 5; i++) assert.throws(() => host.onAdEvent(ev('click', 'a', T0)));
  assert.equal(host.paused, true);
});
