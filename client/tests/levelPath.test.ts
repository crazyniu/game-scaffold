// Level path (core/meta/levelMap.ts), progress chests (core/meta/milestones.ts) and the Animal Out result rules the scaffold
// took over on 2026-12-12: no lives, unlimited paid replays, a chest's coins on the first clear. Numbers come from the configs.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { HomeConfig } from '../assets/scripts/core/config';
import * as LevelMap from '../assets/scripts/core/meta/levelMap';
import * as Lives from '../assets/scripts/core/meta/lives';
import * as Milestones from '../assets/scripts/core/meta/milestones';
import * as Settle from '../assets/scripts/core/meta/settle';
import { join } from 'node:path';
import { CONFIG, eco as loadEco, fresh, readJson } from './helpers';

const ECO = loadEco();
const MAP = readJson<HomeConfig>(join(CONFIG, 'home.json')).map;
const HALF_W = 375;
const NOW = 3_000_000;

describe('level path', () => {
  it('has a colour for every season it uses', () => {
    assert.ok(MAP.every >= 1 && MAP.seasons.length > 0);
    for (const s of MAP.seasons) for (const k of ['ground', 'road', 'shade'] as const) assert.equal(MAP[k][s]?.length, 3, `${k}.${s}`);
  });

  it('draws to the end of the block past `ahead`, never past the made levels before the loop', () => {
    const total = 200;
    const end = LevelMap.mapEnd(MAP, total, 1);
    assert.equal(end % MAP.every, 0);
    assert.ok(end >= 1 + MAP.ahead);
    assert.equal(LevelMap.mapMore(MAP, total, 1), total - end);
    assert.equal(LevelMap.mapEnd(MAP, total, total), total);
    assert.equal(LevelMap.mapMore(MAP, total, total), 0);
    // looping past the made levels: the path keeps growing, no "more levels" sign
    assert.ok(LevelMap.mapEnd(MAP, total, total + 5) > total + 5);
    assert.equal(LevelMap.mapMore(MAP, total, total + 5), 0);
  });

  it('scatters the same props every time, off the road and on screen', () => {
    for (let b = 0; b < 8; b++) {
      const a = LevelMap.blockProps(MAP, MAP.every, b, HALF_W);
      assert.deepEqual(LevelMap.blockProps(MAP, MAP.every, b, HALF_W), a);
      assert.ok(a.filter((p) => p.kind === 'pond').length <= 1);
      for (const p of a) {
        assert.ok(Math.abs(p.x) <= HALF_W, `block ${b} x ${p.x}`);
        assert.ok(LevelMap.roadDistance(MAP, p.x, p.i) >= (p.kind === 'flowers' ? LevelMap.FLOWER_CLEAR : LevelMap.PROP_CLEAR));
      }
      for (const d of LevelMap.blockDecor(MAP, MAP.every, b, HALF_W, a)) assert.ok(LevelMap.roadDistance(MAP, d.x, d.i) >= LevelMap.DECOR_CLEAR);
    }
  });
});

describe('progress chests', () => {
  it('bar counts levels since the previous chest; a chest level is "got"', () => {
    const lv = ECO.milestones?.levels ?? [];
    assert.ok(lv.length > 0, 'economy.json milestones');
    assert.deepEqual(Milestones.progress(ECO, 0), { have: 0, need: lv[0], got: false });
    assert.equal(Milestones.progress(ECO, lv[0]).got, true);
    if (lv.length > 1) assert.deepEqual(Milestones.progress(ECO, lv[0] + 1), { have: 1, need: lv[1] - lv[0], got: false });
    assert.equal(Milestones.progress(ECO, lv[lv.length - 1] + 1).need, 0);
  });

  it('pays the chest on the first clear only', () => {
    const lv = ECO.milestones!.levels[0];
    const s = fresh(ECO, lv);
    const before = s.coins;
    const r = Settle.win(s, ECO, { level: lv, challenge: false, day: 100, now: NOW });
    assert.equal(r.milestone, ECO.milestones!.coins);
    assert.equal(s.coins - before, r.coins + r.milestone);
    const again = Settle.win(s, ECO, { level: lv, challenge: false, day: 100, now: NOW });
    assert.equal(again.milestone, 0);
  });
});

describe('Animal Out result rules', () => {
  it('replays always pay (rewardedPerDay < 0)', () => {
    assert.ok(ECO.replay.rewardedPerDay < 0);
    const s = fresh(ECO, 30);
    for (let i = 0; i < 20; i++) assert.equal(Settle.win(s, ECO, { level: 5, challenge: false, day: 100, now: NOW }).rewarded, true);
  });

  it('no lives: always can start, losing costs nothing, no unlimited-lives gift', () => {
    assert.equal(Lives.on(ECO), false);
    const s = fresh(ECO, 50);
    s.lives.count = 0;
    assert.equal(Lives.canStart(s, ECO, 50, NOW), true);
    assert.equal(Lives.lose(s, ECO, 50, true, NOW), false);
    assert.equal(Settle.win(s, ECO, { level: 50, challenge: false, day: 100, now: NOW }).unlimited, 0);
  });

  it('no level chests and no stars (owner 2026-12-12: coins are the only currency, no star rating)', () => {
    assert.deepEqual(ECO.chest.kinds, []);
    assert.equal((ECO as unknown as Record<string, unknown>).stars, undefined);
    assert.ok((ECO.winAdTimes ?? 0) >= 2);
  });
});
