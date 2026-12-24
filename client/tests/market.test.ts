// Market (core/meta/market.ts, docs/01 §4.6)
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as Market from '../assets/scripts/core/meta/market';
import * as Skills from '../assets/scripts/core/meta/skills';
import { eco, fresh, home } from './helpers';

const ECO = eco();
const C = home();
const DAY = 20800;

describe('market', () => {
  it('one pack per booster and size, one of them on sale; none dearer per piece than in a level', () => {
    const slots = Market.slots(fresh(ECO, 30), C, ECO, DAY);
    assert.equal(slots.length, Skills.ids(ECO).length * C.market.packs.length);
    assert.equal(slots.filter((s) => s.sale).length, 1);
    slots.forEach((s, i) => {
      const { n, off } = C.market.packs[i % C.market.packs.length];
      assert.equal(s.n, n);
      const full = Skills.price(ECO, s.tool) * n * (1 - (off ?? 0)) * (s.sale ? C.market.sale : 1);
      assert.ok(Math.abs(s.price - full) <= 10, `${s.tool} x${n}: ${s.price}`);
      assert.ok(s.price > 0 && s.price <= Skills.price(ECO, s.tool) * n);
    });
  });

  it('the same all day, another sale on other days', () => {
    const s = fresh(ECO, 30);
    assert.deepEqual(Market.slots(s, C, ECO, DAY), Market.slots(s, C, ECO, DAY));
    const sales = new Set(Array.from({ length: 20 }, (_, d) => Market.slots(s, C, ECO, DAY + d).findIndex((x) => x.sale)));
    assert.ok(sales.size > 3);
  });

  it('sells a pack once for its coins; a restock and a new day bring it back', () => {
    const s = fresh(ECO, 30);
    s.coins = 1_000_000;
    const first = Market.slots(s, C, ECO, DAY)[0];
    const had = Skills.count(s, first.tool);
    assert.ok(Market.buy(s, C, ECO, DAY, 0));
    assert.equal(Skills.count(s, first.tool), had + first.n);
    assert.equal(s.coins, 1_000_000 - first.price);
    assert.equal(Market.buy(s, C, ECO, DAY, 0), null);
    for (let i = 0; i < C.market.rerolls; i++) assert.ok(Market.reroll(s, C, ECO, DAY));
    assert.equal(Market.reroll(s, C, ECO, DAY), false);
    assert.ok(Market.slots(s, C, ECO, DAY).every((x) => !x.sold));
    assert.ok(Market.buy(s, C, ECO, DAY, 0));
    assert.ok(Market.slots(s, C, ECO, DAY + 1).every((x) => !x.sold));
    assert.equal(Market.rerollsLeft(s, C, ECO, DAY + 1), C.market.rerolls);
  });

  it('nothing happens without enough coins', () => {
    const s = fresh(ECO, 30);
    s.coins = Market.slots(s, C, ECO, DAY)[0].price - 1;
    const before = s.coins;
    assert.equal(Market.buy(s, C, ECO, DAY, 0), null);
    assert.equal(s.coins, before);
  });

  it('home shows a dot until today\'s stock was looked at', () => {
    const s = fresh(ECO, 30);
    assert.equal(Market.seen(s, DAY), false);
    Market.slots(s, C, ECO, DAY);
    assert.equal(Market.seen(s, DAY), true);
    assert.equal(Market.seen(s, DAY + 1), false);
  });
});
