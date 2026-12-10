// 主页的入口（core/meta/home.ts，docs/01 第 3.1 节）：签到、免费礼包、集市，排行榜几关开。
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
    assert.equal(Home.isOpen(c, s, 'signin'), true);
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

describe('签到', () => {
  it('一天一格，断签不清零，七天一轮', () => {
    const c = cfg();
    const s = fresh(eco(), 5);
    const coins0 = s.coins;
    const g1 = Home.claimSignin(s, c, DAY)!;
    assert.equal(g1.coins, c.signin[0].coins);
    assert.equal(s.coins, coins0 + g1.coins);
    assert.equal(Home.claimSignin(s, c, DAY), null, '同一天不能再签');
    // 隔了三天再来：接着第 2 格
    const flip = Home.toolCount(s, c, 'undo');
    const g2 = Home.claimSignin(s, c, DAY + 3)!;
    assert.deepEqual(g2.tools, c.signin[1].tools);
    assert.equal(Home.toolCount(s, c, 'undo'), flip + c.signin[1].tools!.undo!);
    for (let d = 4; d <= 8; d++) Home.claimSignin(s, c, DAY + d);
    assert.equal(s.signin.count, 7);
    assert.equal(Home.signinIndex(s, c, DAY + 9), 0, '第 8 天回到第 1 格');
  });

  it('跨午夜后普通领取和广告双倍都拒绝旧格，只记当天一次', () => {
    const c = cfg();
    const s = fresh(eco(), 5);
    const coins = s.coins;
    const oldSlot = { day: DAY, index: Home.signinIndex(s, c, DAY) };
    for (const doubled of [false, true]) {
      assert.equal(Home.claimSignin(s, c, DAY + 1, doubled, oldSlot.index, oldSlot.day), null);
    }
    assert.equal(s.coins, coins);
    assert.equal(s.signin.count, 0);
    const slot = { day: DAY + 1, index: 0 };
    assert.equal(Home.claimSignin(s, c, slot.day, true, 1, slot.day), null);
    const got = Home.claimSignin(s, c, slot.day, true, slot.index, slot.day)!;
    assert.equal(got.coins, 2 * c.signin[0].coins!);
    assert.equal(s.signin.lastDay, slot.day);
    assert.equal(s.signin.doubledDay, slot.day);
    assert.equal(Home.claimSignin(s, c, slot.day, false, slot.index, slot.day), null);
  });

  it('界面画的那格和要领的对不上（跨了零点）就不发', () => {
    const c = cfg();
    const s = fresh(eco(), 5);
    // 昨天打开弹窗时画的是第 1 格，昨天没领；今天点下去：今天该领的还是第 1 格，照发、记在今天
    assert.ok(Home.claimSignin(s, c, DAY, false, 0));
    assert.equal(s.signin.lastDay, DAY);
    // 昨天领了第 1 格，弹窗上画着第 1 格（灰的）；今天再点（迟到的广告回调）：今天该领第 2 格，对不上不发
    const coins = s.coins;
    assert.equal(Home.claimSignin(s, c, DAY + 1, true, 0), null);
    assert.equal(s.coins, coins);
    assert.ok(Home.claimSignin(s, c, DAY + 1, true, 1));
  });

  it('第 7 天发的是金币和道具，双倍都翻', () => {
    const c = cfg();
    const s = fresh(eco(), 5);
    s.signin.count = 6;
    s.signin.lastDay = DAY - 1;
    const r = c.signin[6];
    const coins = s.coins;
    const g = Home.claimSignin(s, c, DAY, true)!;
    assert.equal(g.coins, 2 * (r.coins ?? 0));
    assert.equal(s.coins, coins + g.coins);
    for (const [id, n] of Object.entries(r.tools ?? {})) assert.equal(g.tools[id], 2 * n);
  });

  it('自动弹：开放了、今天没签、今天没弹过才弹', () => {
    const c = cfg();
    const s = fresh(eco(), c.open.signin - 1);
    assert.equal(Home.signinAsk(s, c, DAY), false, '还没开放');
    s.level = c.open.signin;
    assert.equal(Home.signinAsk(s, c, DAY), true);
    assert.equal(Home.signinAsk(s, c, DAY), false, '一天只弹一次');
    Home.claimSignin(s, c, DAY + 1);
    assert.equal(Home.signinAsk(s, c, DAY + 1), false, '签过了不弹');
    assert.equal(Home.signinAsk(s, c, DAY + 2), true);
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
