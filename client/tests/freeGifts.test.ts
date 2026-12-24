// Free gifts (core/meta/freeGifts.ts, docs/01 §4.6)
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as FreeGifts from '../assets/scripts/core/meta/freeGifts';
import * as PlayerData from '../assets/scripts/core/meta/playerData';
import * as Skills from '../assets/scripts/core/meta/skills';
import { eco, fresh, home } from './helpers';

const ECO = eco();
const C = home();
const DAY = 20800;
const COUNT = C.gift.count;

describe('free gifts', () => {
  it('cards of known boosters and coins in steps, the same on opening the page again, others after a refresh', () => {
    const a = FreeGifts.cards(C, ECO, DAY, 0);
    assert.equal(a.length, COUNT);
    assert.deepEqual(FreeGifts.cards(C, ECO, DAY, 0), a);
    assert.notDeepEqual(FreeGifts.cards(C, ECO, DAY, 1), a);
    for (let r = 0; r < 200; r++) {
      for (const card of FreeGifts.cards(C, ECO, DAY, r)) {
        assert.ok((card.coins ?? 0) > 0 || Object.keys(card.tools ?? {}).length > 0);
        assert.equal((card.coins ?? 0) % C.gift.coinStep, 0);
        for (const id of Object.keys(card.tools ?? {})) assert.ok(Skills.ids(ECO).includes(id), id);
      }
    }
  });

  it('opens in any order, each card once, and gives what it shows', () => {
    const s = fresh(ECO, 30);
    const coins = s.coins;
    const card = FreeGifts.cards(C, ECO, DAY, 0)[2];
    const got = FreeGifts.open(s, C, ECO, DAY, 2, DAY, 0)!;
    assert.deepEqual(got, { coins: card.coins ?? 0, tools: card.tools ?? {} });
    assert.equal(s.coins, coins + got.coins);
    assert.equal(FreeGifts.open(s, C, ECO, DAY, 2, DAY, 0), null);
    assert.equal(FreeGifts.left(s, C, DAY), COUNT - 1);
    assert.equal(FreeGifts.open(s, C, ECO, DAY, COUNT, DAY, 0), null);
  });

  it('a refresh closes all with a new draw; a stale screen does nothing; a new day starts over', () => {
    const s = fresh(ECO, 30);
    FreeGifts.open(s, C, ECO, DAY, 0);
    assert.equal(FreeGifts.refresh(s, DAY, DAY, 0), true);
    assert.equal(FreeGifts.left(s, C, DAY), COUNT);
    assert.equal(FreeGifts.refresh(s, DAY, DAY, 0), false, 'drawn before the refresh');
    assert.equal(FreeGifts.open(s, C, ECO, DAY, 1, DAY, 0), null, 'a card of the old set');
    assert.equal(FreeGifts.open(s, C, ECO, DAY + 1, 1, DAY), null, 'drawn yesterday');
    assert.deepEqual(FreeGifts.state(s, DAY + 1), { round: 0, opened: [] });
  });

  it('survives a save round trip; a save without the field gets it', () => {
    const s = fresh(ECO, 30);
    FreeGifts.open(s, C, ECO, DAY, 3);
    const raw = JSON.parse(JSON.stringify(s)) as Record<string, any>;
    assert.deepEqual(FreeGifts.state(PlayerData.load(raw, ECO), DAY), { round: 0, opened: [3] });
    delete raw.home;
    assert.equal(FreeGifts.left(PlayerData.load(raw, ECO), C, DAY), COUNT);
  });
});
