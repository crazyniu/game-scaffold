// Home extras (core/meta/home.ts, docs/01 §3.1): daily gift, free gift, market, leaderboard gate.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { join } from 'node:path';
import type { HomeConfig } from '../assets/scripts/core/config';
import * as Home from '../assets/scripts/core/meta/home';
import * as PlayerData from '../assets/scripts/core/meta/playerData';
import { CONFIG, eco, fresh, readJson } from './helpers';

const cfg = (): HomeConfig => readJson<HomeConfig>(join(CONFIG, 'home.json'));
const DAY = 20000;

describe('主页入口：开放', () => {
  it('按 home.open 的关开', () => {
    const c = cfg();
    const s = fresh(eco(), c.open.market - 1);
    assert.equal(Home.isOpen(c, s, 'dailyGift'), true);
    assert.equal(Home.isOpen(c, s, 'market'), false);
    s.level = c.open.market;
    assert.equal(Home.isOpen(c, s, 'market'), true);
  });

  it('老存档没有 home：读档时补上默认值', () => {
    const raw = JSON.parse(JSON.stringify(fresh(eco(), 30))) as Record<string, unknown>;
    delete raw.home;
    const s = PlayerData.load(raw, eco());
    assert.equal(s.home.gift.opened, 0);
    assert.equal(s.home.market.day, -1);
  });

  it('home 里装文字的数组读档时保留文字', () => {
    const s = fresh(eco(), 30);
    s.home.market.items = ['undo:1', 'hint:3'];
    const bad: string[] = [];
    const back = PlayerData.load(JSON.parse(JSON.stringify(s)), eco(), bad);
    assert.deepEqual(bad, []);
    assert.deepEqual(back.home.market.items, ['undo:1', 'hint:3']);
  });
});

describe('daily gift', () => {
  it('one claim per day; the combo comes from the config and is the same all day', () => {
    const c = cfg();
    const s = fresh(eco(), 30);
    const coins = s.coins;
    const idx = Home.dailyGiftIndex(c, DAY);
    assert.equal(Home.dailyGiftIndex(c, DAY), idx, 'same pick for the same day');
    const combo = c.dailyGift[idx];
    const g = Home.claimDailyGift(s, c, DAY)!;
    assert.equal(g.coins, combo.coins ?? 0);
    assert.deepEqual(g.tools, combo.tools ?? {});
    assert.equal(s.coins, coins + g.coins);
    assert.equal(Home.claimDailyGift(s, c, DAY), null, 'only once a day');
    assert.equal(s.signin.count, 1);
    assert.ok(Home.claimDailyGift(s, c, DAY + 1), 'next day again');
    assert.equal(s.signin.count, 2);
  });

  it('every combo has coins and is reachable; picks vary over the days', () => {
    const c = cfg();
    assert.ok(c.dailyGift.length >= 4);
    for (const g of c.dailyGift) assert.ok((g.coins ?? 0) > 0, 'every combo gives coins');
    const seen = new Set<number>();
    for (let d = 0; d < 400; d++) seen.add(Home.dailyGiftIndex(c, DAY + d));
    assert.equal(seen.size, c.dailyGift.length, 'all combos come up within 400 days');
  });

  it('a stale popup (drawn yesterday, or another combo) gives nothing', () => {
    const c = cfg();
    const s = fresh(eco(), 30);
    const idx = Home.dailyGiftIndex(c, DAY);
    assert.equal(Home.claimDailyGift(s, c, DAY + 1, idx, DAY), null, 'drawn yesterday');
    const other = c.dailyGift.findIndex((_, i) => i !== Home.dailyGiftIndex(c, DAY + 1));
    assert.equal(Home.claimDailyGift(s, c, DAY + 1, other, DAY + 1), null, 'other combo');
    assert.equal(s.signin.count, 0);
    assert.ok(Home.claimDailyGift(s, c, DAY + 1, Home.dailyGiftIndex(c, DAY + 1), DAY + 1));
  });

  it('pops once per app launch while open and unclaimed, never after claiming', () => {
    const c = cfg();
    const s = fresh(eco(), c.open.dailyGift - 1);
    assert.equal(Home.dailyGiftAsk(s, c, DAY), false, 'not open yet');
    s.level = c.open.dailyGift;
    assert.equal(Home.dailyGiftAsk(s, c, DAY), true);
    assert.equal(Home.dailyGiftAsk(s, c, DAY, false, false, true), false, 'closed unclaimed: not again in this launch');
    assert.equal(Home.dailyGiftAsk(s, c, DAY, true, false, true), false, 'every-launch mode too');
    assert.equal(Home.dailyGiftAsk(s, c, DAY), true, 'next launch: pops again');
    Home.claimDailyGift(s, c, DAY);
    assert.equal(Home.dailyGiftAsk(s, c, DAY), false, 'claimed today');
    assert.equal(Home.dailyGiftAsk(s, c, DAY + 1), true, 'new day');
  });

  it('every-launch mode: claim again after a restart, a new draw each time, days still counted once', () => {
    const c = cfg();
    const s = fresh(eco(), 30);
    const first = Home.claimDailyGift(s, c, DAY, Home.dailyGiftIndex(c, DAY, 0), DAY, true)!;
    assert.ok(first);
    assert.equal(Home.claimDailyGift(s, c, DAY), null, 'once-a-day mode still refuses');
    assert.equal(Home.dailyGiftClaims(s, DAY), 1);
    const second = Home.claimDailyGift(s, c, DAY, Home.dailyGiftIndex(c, DAY, 1), DAY, true);
    assert.ok(second, 'claim again after a restart');
    assert.equal(Home.dailyGiftClaims(s, DAY), 2);
    assert.equal(s.signin.count, 1, 'days, not claims');
    assert.equal(Home.claimDailyGift(s, c, DAY, Home.dailyGiftIndex(c, DAY, 0), DAY, true), null, 'stale popup (drawn for the 1st claim) gives nothing');
    assert.ok(Home.claimDailyGift(s, c, DAY + 1, undefined, DAY + 1, true));
    assert.equal(s.signin.count, 2);
    assert.equal(Home.dailyGiftClaims(s, DAY + 1), 1);
    const picks = new Set<number>();
    for (let n = 0; n < 40; n++) picks.add(Home.dailyGiftIndex(c, DAY, n));
    assert.ok(picks.size > 1, 'claims in one day draw different combos');
  });

  it('every-launch asks once per launch until claimed; only with ads and the switch on', () => {
    const c = cfg();
    const s = fresh(eco(), 30);
    Home.claimDailyGift(s, c, DAY);
    assert.equal(Home.dailyGiftAsk(s, c, DAY, true, false), true, 'new launch after a claim today: asks again');
    assert.equal(Home.dailyGiftAsk(s, c, DAY, true, true), false, 'claimed in this launch');
    assert.equal(Home.dailyGiftAsk(s, c, DAY, false, false), false, 'once-a-day mode: claimed today');
    assert.equal(Home.dailyGiftEveryLaunch(c, true), c.dailyGiftEveryLaunch !== false);
    assert.equal(Home.dailyGiftEveryLaunch(c, false), false, 'no ads: once a day (no free repeats)');
    assert.equal(Home.dailyGiftEveryLaunch({ ...c, dailyGiftEveryLaunch: false }, true), false);
  });

  it('old saves with the 7-day sign-in fields still load and keep the day count', () => {
    const raw = JSON.parse(JSON.stringify(fresh(eco(), 30))) as Record<string, any>;
    raw.signin = { count: 9, lastDay: DAY - 1, doubledDay: DAY - 1 };
    delete raw.signin.claims;
    raw.home.signinAsk = DAY - 1;
    const bad: string[] = [];
    const s = PlayerData.load(raw, eco(), bad);
    assert.deepEqual(bad, []);
    assert.equal(s.signin.count, 9);
    assert.equal(Home.dailyGiftReady(s, DAY), true);
    assert.equal(Home.dailyGiftClaims(s, DAY - 1), 1, 'a claim saved before claims were counted still counts as one');
  });
});

describe('免费礼包', () => {
  it('昨天第二格的按钮或广告回调不能改发今天第一格，同一格只能领一次', () => {
    const c = cfg();
    const s = fresh(eco(), 6);
    Home.openGift(s, c, DAY);
    const coins = s.coins;
    const oldSlot = { day: DAY, index: 1 };
    assert.equal(Home.openGift(s, c, DAY + 1, 0, DAY), null, '同一格跨日也不能发');
    assert.equal(Home.openGift(s, c, DAY + 1, oldSlot.index, oldSlot.day), null);
    assert.equal(Home.openGift(s, c, DAY + 1, oldSlot.index, DAY + 1), null);
    assert.equal(s.coins, coins);
    assert.deepEqual(s.home.gift, { day: DAY, opened: 1 });
    const slot = { day: DAY + 1, index: 0 };
    const reward = Home.openGift(s, c, slot.day, slot.index, slot.day)!;
    assert.equal(reward.got.coins, c.gift[0].coins);
    assert.equal(Home.openGift(s, c, slot.day, slot.index, slot.day), null);
    assert.deepEqual(s.home.gift, { day: slot.day, opened: 1 });
  });

  it('按顺序开，每天三个，隔天重来', () => {
    const c = cfg();
    const s = fresh(eco(), 6);
    const got = [0, 1, 2].map(() => Home.openGift(s, c, DAY)!);
    assert.deepEqual(got.map((g) => g.index), [0, 1, 2]);
    assert.equal(got[0].got.coins, c.gift[0].coins);
    assert.deepEqual(got[1].got.tools, c.gift[1].tools);
    assert.equal(Home.openGift(s, c, DAY), null);
    assert.equal(Home.giftOpened(s, DAY), 3);
    assert.equal(Home.giftOpened(s, DAY + 1), 0);
    assert.equal(Home.openGift(s, c, DAY + 1)!.index, 0);
  });

  it('跨了零点：点的是昨天画着的第 2 个，今天从第 1 个算，不发', () => {
    const c = cfg();
    const s = fresh(eco(), 6);
    Home.openGift(s, c, DAY);
    const coins = s.coins;
    assert.equal(Home.openGift(s, c, DAY + 1, 1), null);
    assert.equal(s.coins, coins);
    assert.equal(Home.giftOpened(s, DAY + 1), 0);
    assert.equal(Home.openGift(s, c, DAY + 1, 0)!.index, 0);
  });
});

describe('集市', () => {
  it('同一天同一批货：三种道具各 1、3、9 个全上架，按货单排，一格打折', () => {
    const c = cfg();
    const s = fresh(eco(), 12);
    const a = Home.marketSlots(s, c, DAY);
    const b = Home.marketSlots(s, c, DAY);
    assert.deepEqual(a, b);
    assert.equal(a.length, c.market.slots);
    assert.equal(new Set(a.map((x) => x.item)).size, a.length);
    assert.deepEqual(
      a.map((x) => x.item),
      c.market.offers.map((o) => `${o.tool}:${o.n}`),
    );
    for (const t of ['undo', 'shuffle', 'hint']) for (const n of [1, 3, 9]) assert.ok(a.some((x) => x.item === `${t}:${n}`), `${t}:${n}`);
    const sale = a.filter((x) => x.sale);
    assert.equal(sale.length, 1);
    assert.equal(sale[0].price, Home.salePrice(c, sale[0].full));
    assert.ok(sale[0].price < sale[0].full);
  });

  it('隔天换新（打折那格换、已售清掉）；老档里货单上没有的货、格数不对的当天重新进', () => {
    const c = cfg();
    const s = fresh(eco(), 12);
    s.coins = 99999;
    const a = Home.marketSlots(s, c, DAY).findIndex((x) => x.sale);
    Home.buy(s, c, DAY, 0);
    assert.ok(Home.marketSlots(s, c, DAY + 1).every((x) => !x.sold));
    let changed = false;
    for (let d = 1; d < 10; d++) changed ||= Home.marketSlots(s, c, DAY + d).findIndex((x) => x.sale) !== a;
    assert.ok(changed);
    s.home.market.items = ['wear:crown', 'undo:1'];
    assert.ok(Home.marketSlots(s, c, DAY + 9).every((x) => x.price > 0));
    // 老版本当天排的 6 格（货单后来改成 9 格）：当天就按新货单重排，补过的次数照算
    s.home.market = { day: DAY + 9, items: ['undo:1', 'undo:3', 'shuffle:1', 'shuffle:3', 'hint:1', 'hint:3'], sale: 0, bought: [1], rerolls: 1 };
    const now = Home.marketSlots(s, c, DAY + 9);
    assert.equal(now.length, Math.min(c.market.slots, c.market.offers.length));
    assert.equal(s.home.market.rerolls, 1);
  });

  it('买：扣金币、发货、盖已售；金币不够买不了', () => {
    const c = cfg();
    const s = fresh(eco(), 12);
    const slots = Home.marketSlots(s, c, DAY);
    const i = 0;
    const it = Home.parseItem(slots[i].item);
    s.coins = slots[i].price - 1;
    assert.equal(Home.buy(s, c, DAY, i), null);
    s.coins = slots[i].price + 5;
    const before = Home.toolCount(s, c, it.tool);
    const g = Home.buy(s, c, DAY, i)!;
    assert.deepEqual(g.tools, { [it.tool]: it.n });
    assert.equal(s.coins, 5);
    assert.equal(Home.toolCount(s, c, it.tool), before + it.n);
    assert.equal(Home.marketSlots(s, c, DAY)[i].sold, true);
    s.coins = 99999;
    assert.equal(Home.buy(s, c, DAY, i), null, '一天只能买一次');
  });

  it('看广告补货：每天 rerolls 次，买过的又能买', () => {
    const c = cfg();
    const s = fresh(eco(), 12);
    s.coins = 99999;
    Home.buy(s, c, DAY, 0);
    assert.equal(Home.rerollsLeft(s, c, DAY), c.market.rerolls);
    assert.equal(Home.reroll(s, c, DAY), true);
    const b = Home.marketSlots(s, c, DAY);
    assert.equal(b.filter((x) => x.sale).length, 1);
    assert.ok(b.every((x) => !x.sold));
    assert.equal(Home.reroll(s, c, DAY), false);
    assert.equal(Home.rerollsLeft(s, c, DAY + 1), c.market.rerolls);
  });

  it('红点：今天没看过亮', () => {
    const c = cfg();
    const s = fresh(eco(), 12);
    assert.equal(Home.marketSeen(s, DAY), false);
    Home.marketSlots(s, c, DAY);
    assert.equal(Home.marketSeen(s, DAY), true);
    assert.equal(Home.marketSeen(s, DAY + 1), false);
  });

  it('货单的价钱都配了', () => {
    const c = cfg();
    for (const o of c.market.offers) assert.ok(o.price > 0);
    assert.ok(c.market.offers.length >= c.market.slots);
  });
});

describe('Home layout (scaffold #30)', () => {
  it('layout is tabs or simple; tabs default Shop · Main · Map, only known pages, no repeats (owner 2026-12-12)', () => {
    const c = cfg();
    assert.ok(c.layout === undefined || c.layout === 'tabs' || c.layout === 'simple', String(c.layout));
    assert.deepEqual(c.tabs, ['store', 'home', 'levels']);
    assert.equal(new Set(c.tabs).size, c.tabs.length);
    for (const t of c.tabs) assert.ok(['store', 'collect', 'pictures', 'home', 'levels', 'rank'].includes(t), t);
    assert.ok(c.tabStyle === undefined || c.tabStyle === 'candy' || c.tabStyle === 'glass', String(c.tabStyle));
    assert.ok(c.theme === undefined || c.theme === 1 || c.theme === 2, String(c.theme));
  });

  it('leaderboard and achievements are home side keys with an open level (owner 2026-12-12: shown late)', () => {
    const c = cfg();
    for (const id of ['rank', 'achievements'] as const) {
      assert.ok(c.side.includes(id), id);
      assert.ok(c.open[id] > 1, id);
    }
  });
});
