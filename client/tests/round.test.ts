// The unfinished level (core/play/round.ts), its settlement (core/play/settlement.ts), the sample's board in it (core/demo/snapshot.ts).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { generate } from '../assets/scripts/core/demo/level';
import * as Rules from '../assets/scripts/core/demo/rules';
import * as Snapshot from '../assets/scripts/core/demo/snapshot';
import { Combo } from '../assets/scripts/core/meta/combo';
import type { SaveData } from '../assets/scripts/core/meta/save';
import * as Round from '../assets/scripts/core/play/round';
import { settleWin } from '../assets/scripts/core/play/settlement';
import { eco, fresh, levels } from './helpers';

const E = eco();
const LV = generate(levels(), 12);
/** What comes back from the disk */
const reload = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function start(save: SaveData, level = 12): Round.Round {
  const r = Round.begin(level, LV, 'try-1');
  save.round = r;
  save.playing = level;
  return r;
}

describe('unfinished level', () => {
  it('goes on after a restart, only with the same content', () => {
    const save = fresh(E, 12);
    start(save).moved = true;
    const again = Round.pending(reload(save));
    assert.ok(again?.moved);
    assert.ok(Round.fits(again, generate(levels(), 12)));
    assert.equal(Round.fits(again, generate(levels(), 12, 1)), false, 'an easier version is another content');
    assert.equal(Round.fits(again, generate(levels(), 13)), false);
  });

  it('half a round, a won one or another level is none', () => {
    for (const patch of [{ v: 2 }, { status: 'won' }, { attempt: '' }, { level: 11 }, { used: null }, { combo: undefined }, { clock: null }]) {
      const save = fresh(E, 12);
      Object.assign(start(save), patch);
      assert.equal(Round.pending(reload(save)), null, JSON.stringify(patch));
    }
    assert.equal(Round.pending(fresh(E, 12)), null);
  });

  it('one that can not go on gives its boosters back and is no failed try', () => {
    const save = fresh(E, 12);
    save.tools.hint = 1;
    const r = start(save);
    r.used = { hint: 2 };
    Round.giveUp(save, r);
    assert.deepEqual([save.tools.hint, save.playing, save.round, save.fails.count], [3, 0, undefined, 0]);
  });

  it('the combo keeps its coins, its best and its window', () => {
    const c = new Combo();
    for (let i = 0; i < 6; i++) c.hit(10 + i, E.combo);
    const d = Combo.load(reload(c.save()));
    assert.deepEqual([d.count, d.best, d.coins, d.lastAt], [c.count, c.best, c.coins, c.lastAt]);
    assert.equal(d.hit(16, E.combo).count, 7);
    assert.deepEqual(Combo.load({}).save(), new Combo().save());
  });
});

describe('settlement', () => {
  it('pays an attempt once', () => {
    const save = fresh(E, 12);
    const r = start(save);
    assert.equal(settleWin(save, E, LV, r, 1), null, 'not won yet');
    r.status = 'won';
    r.combo = { count: 0, best: 7, coins: 4, last: 0 };
    const win = settleWin(save, E, LV, r, 1);
    assert.ok(win);
    assert.deepEqual([win.level, win.combo, win.best, save.level, save.bestCombo, save.playing, save.round], [12, 4, 7, 13, 7, 0, undefined]);
    const coins = save.coins;
    assert.equal(settleWin(save, E, LV, r, 1), null);
    assert.equal(save.coins, coins);
  });

  it('stars only in a game that has them', () => {
    const stars = { wrong: { three: 2, two: 6 }, coins: { three: 0.5, two: 0.2 } };
    const win = (withStars: boolean, wrong: number) => {
      const save = fresh(E, 12);
      const r = start(save);
      r.status = 'won';
      const d = settleWin(save, withStars ? { ...E, stars } : { ...E, stars: undefined }, { id: 12, kind: 'normal' }, r, 1, wrong);
      return { stars: d?.result.stars, extra: d?.result.coins_stars, line: save.starLine };
    };
    assert.deepEqual(win(false, 0), { stars: undefined, extra: 0, line: '' });
    assert.deepEqual(win(true, 2), { stars: 3, extra: Math.round(E.levelCoins * 0.5), line: '000000000003' });
    assert.deepEqual(win(true, 6), { stars: 2, extra: Math.round(E.levelCoins * 0.2), line: '000000000002' });
    assert.deepEqual(win(true, 7), { stars: 1, extra: 0, line: '000000000001' });
  });
});

describe('the board of the sample', () => {
  it('comes back as it was left and can be won from there', () => {
    const s = Rules.GameState.fromLevel(LV);
    const half = Math.floor(LV.ref.length / 2);
    for (const i of LV.ref.slice(0, half)) Rules.tap(s, i);
    const back = Snapshot.open(LV, reload(Snapshot.keep(s)));
    assert.ok(back);
    assert.deepEqual([back.alive, back.tray, back.cleared, back.tiles], [s.alive, s.tray, s.cleared, s.tiles]);
    for (const i of LV.ref.slice(half)) Rules.tap(back, i);
    assert.equal(back.status, Rules.Status.WON);
  });

  it('a lost board is still lost', () => {
    const s = Rules.GameState.fromLevel(LV);
    while (s.status === Rules.Status.PLAYING) {
      const inTray = new Set(s.tray.map((t) => s.tiles[t].kind));
      Rules.tap(s, s.freeTiles().find((i) => !inTray.has(s.tiles[i].kind)) ?? s.freeTiles()[0]);
    }
    assert.equal(s.status, Rules.Status.LOST);
    const back = Snapshot.open(LV, reload(Snapshot.keep(s)));
    assert.deepEqual([back?.status, back?.loseReason], [s.status, s.loseReason]);
  });

  it('what does not fit the level is refused', () => {
    const good = Snapshot.keep(Rules.GameState.fromLevel(LV));
    assert.ok(Snapshot.open(LV, good));
    for (const bad of [null, {}, { ...good, kinds: good.kinds.slice(1) }, { ...good, tray: [0] }, { ...good, gone: [-1] }, { ...good, gone: [0], tray: [0, 0] }])
      assert.equal(Snapshot.open(LV, bad), null, JSON.stringify(bad)?.slice(0, 60));
  });
});
