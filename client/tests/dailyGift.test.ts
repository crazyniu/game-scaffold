// Daily gift (core/meta/dailyGift.ts, docs/01 §4.6)
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as DailyGift from '../assets/scripts/core/meta/dailyGift';
import * as PlayerData from '../assets/scripts/core/meta/playerData';
import * as Skills from '../assets/scripts/core/meta/skills';
import { eco, fresh, home } from './helpers';

const ECO = eco();
const C = home();
const DAY = 20800;
const OPEN = C.open.dailyGift;

describe('daily gift', () => {
  it('once a day: one claim, and it gives what is on screen', () => {
    const s = fresh(ECO, 30);
    const coins = s.coins;
    const had = Object.fromEntries(Skills.ids(ECO).map((id) => [id, Skills.count(s, id)]));
    const shown = DailyGift.combo(C, ECO, DAY, 0);
    const got = DailyGift.claim(s, C, ECO, DAY, false, 0)!;
    assert.deepEqual(got, shown);
    assert.equal(s.coins, coins + got.coins);
    for (const [id, n] of Object.entries(got.tools)) assert.equal(Skills.count(s, id), had[id] + n);
    assert.equal(DailyGift.claim(s, C, ECO, DAY, false), null);
    assert.ok(DailyGift.claim(s, C, ECO, DAY + 1, false));
    assert.equal(s.signin.count, 2);
  });

  it('every launch: another gift after each claim, days counted once', () => {
    const s = fresh(ECO, 30);
    assert.ok(DailyGift.claim(s, C, ECO, DAY, true, 0));
    assert.ok(DailyGift.claim(s, C, ECO, DAY, true, 1));
    assert.deepEqual([DailyGift.claims(s, DAY), s.signin.count], [2, 1]);
    const picks = new Set(Array.from({ length: 40 }, (_, n) => JSON.stringify(DailyGift.combo(C, ECO, DAY, n))));
    assert.ok(picks.size > 5);
  });

  it('every launch only in builds with ads, and with the switch on', () => {
    assert.equal(DailyGift.everyLaunch(C, true), C.dailyGiftEveryLaunch !== false);
    assert.equal(DailyGift.everyLaunch(C, false), false);
    assert.equal(DailyGift.everyLaunch({ ...C, dailyGiftEveryLaunch: false }, true), false);
  });

  it('a stale popup gives nothing', () => {
    const s = fresh(ECO, 30);
    assert.equal(DailyGift.claim(s, C, ECO, DAY + 1, true, 0, DAY), null, 'drawn yesterday');
    assert.ok(DailyGift.claim(s, C, ECO, DAY, true, 0));
    assert.equal(DailyGift.claim(s, C, ECO, DAY, true, 0), null, 'not the claim on screen');
  });

  it('pops once per launch from its level on', () => {
    const s = fresh(ECO, OPEN - 1);
    assert.equal(DailyGift.shouldPop(s, C, DAY, true, false, false), false);
    s.level = OPEN;
    assert.equal(DailyGift.shouldPop(s, C, DAY, true, false, false), true);
    assert.equal(DailyGift.shouldPop(s, C, DAY, true, false, true), false, 'closed without claiming');
    assert.equal(DailyGift.shouldPop(s, C, DAY, true, true, false), false, 'claimed in this launch');
    DailyGift.claim(s, C, ECO, DAY, false);
    assert.equal(DailyGift.shouldPop(s, C, DAY, false, false, false), false, 'once a day: claimed');
    assert.equal(DailyGift.shouldPop(s, C, DAY, true, false, false), true, 'every launch: the next launch pops again');
  });

  it('a save from the 7-day sign-in carries on', () => {
    const raw = JSON.parse(JSON.stringify(fresh(ECO, 30))) as Record<string, any>;
    raw.signin = { count: 9, lastDay: DAY - 1, doubledDay: DAY - 1 };
    const bad: string[] = [];
    const s = PlayerData.load(raw, ECO, bad);
    assert.deepEqual(bad, []);
    assert.equal(DailyGift.claims(s, DAY - 1), 1);
    assert.ok(DailyGift.claim(s, C, ECO, DAY, false));
    assert.equal(s.signin.count, 10);
  });

  it('every gift buys at least one booster and has as many different ones as the config says', () => {
    const cheapest = Math.min(...Skills.ids(ECO).map((id) => Skills.price(ECO, id)));
    const seen = new Set<string>();
    for (let k = 0; k < 200; k++) {
      const g = DailyGift.combo(C, ECO, DAY + Math.floor(k / 4), k % 4);
      assert.ok(g.coins! >= cheapest && g.coins! <= C.dailyGift.coins[1], `coins ${g.coins}`);
      const tools = Object.entries(g.tools!);
      assert.equal(tools.length, Math.min(C.dailyGift.boosters, Skills.ids(ECO).length));
      for (const [id, n] of tools) {
        assert.ok(n >= C.dailyGift.each[0] && n <= C.dailyGift.each[1]);
        seen.add(id);
      }
    }
    assert.equal(seen.size, Skills.ids(ECO).length, 'every booster turns up');
  });
});
