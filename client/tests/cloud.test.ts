// Cloud save rules (core/meta/cloud.ts, docs/04 §6): the further save wins, ties keep the cloud.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as Cloud from '../assets/scripts/core/meta/cloud';
import type { SaveData } from '../assets/scripts/core/meta/save';
import { begin } from '../assets/scripts/core/play/round';
import { eco, fresh, ui } from './helpers';

const E = eco();

function save(level: number, at: number, patch: (s: SaveData) => void = () => undefined): SaveData {
  const s = fresh(E, level);
  s.savedAt = at;
  patch(s);
  return s;
}

function readOk(text: string): SaveData {
  const r = Cloud.read(text, E);
  assert.equal(r.kind, 'ok');
  return (r as { data: SaveData }).data;
}

describe('cloud text', () => {
  it('is the save itself, with what native code compares, without the unfinished level', () => {
    const s = save(7, 123, (x) => ((x.coins = 55), (x.playing = 7), (x.round = begin(7, { id: 7, kind: 'normal' }, 'a'))));
    const t = JSON.parse(Cloud.pack(s)) as Record<string, unknown>;
    // What GameCloud.java / GameBridge.mm read
    assert.deepEqual([t.level, t.savedAt, t.version], [7, 123, s.version]);
    assert.equal('round' in t || 'playing' in t, false);
    const back = readOk(Cloud.pack(s));
    assert.deepEqual([back.coins, back.playing, back.round], [55, 0, undefined]);
  });

  it('tells newer-version text from broken text', () => {
    assert.equal(Cloud.read(Cloud.pack(save(3, 1, (s) => (s.version = 999))), E).kind, 'future');
    for (const t of ['{broken', '[]', '{}', '{"version":0}']) assert.equal(Cloud.read(t, E).kind, 'broken', t);
  });

  it('repairs a copy with wrong field types and says so', () => {
    const t = JSON.parse(Cloud.pack(save(12, 1))) as Record<string, unknown>;
    t.coins = '60';
    const r = Cloud.read(JSON.stringify(t), E);
    assert.ok(r.kind === 'ok' && r.damaged && r.data.coins === 60);
  });
});

describe('which copy survives', () => {
  it('the further level wins, whenever it was saved', () => {
    assert.equal(Cloud.cloudWins(save(12, 10), save(10, 1000), true, E), true);
    assert.equal(Cloud.cloudWins(save(8, 5000), save(10, 1000), true, E), false);
    assert.equal(Cloud.cloudWins(save(8, 5000), save(10, 1000), false, E), false);
  });

  it('same level: the later save wins; a tie keeps the cloud', () => {
    const local = save(10, 1000);
    assert.equal(Cloud.cloudWins(save(10, 1001), local, true, E), false, 'same contents: nothing to do');
    const coins = (at: number) => save(10, at, (s) => (s.coins = 9));
    assert.equal(Cloud.cloudWins(coins(1001), local, true, E), true);
    assert.equal(Cloud.cloudWins(coins(999), local, true, E), false);
    assert.equal(Cloud.cloudWins(coins(1000), local, true, E), true);
  });

  it('a device that never compared takes the cloud at the same level, even if saved earlier', () => {
    assert.equal(Cloud.cloudWins(save(1, 10, (s) => (s.coins = 300)), save(1, 5000), false, E), true);
  });

  it('differences in device fields only are the same progress', () => {
    const a = save(10, 1, (s) => ((s.settings.lang = 'ja'), (s.review.asks = 2), (s.opens = 9)));
    const b = save(10, 1, (s) => ((s.settings.lang = 'en'), (s.playing = 10)));
    assert.equal(Cloud.sameProgress(a, b, E), true);
  });

  it('switching keeps the device settings and drops the unfinished level', () => {
    const local = save(1, 1, (s) => ((s.settings.sound = false), (s.review.installDay = 200), (s.review.asks = 1)));
    const got = Cloud.adopt(save(20, 10, (s) => ((s.playing = 20), (s.review.installDay = 150))), local);
    assert.deepEqual([got.level, got.playing, got.round, got.settings.sound], [20, 0, undefined, false]);
    assert.deepEqual([got.review.installDay, got.review.asks], [150, 1]);
  });

  it('game_ui.json has the boot wait', () => {
    assert.ok(ui().cloud.bootWait > 0);
  });
});

describe('merging two saves of one player', () => {
  it('keeps the higher records, never adds coins or boosters', () => {
    const keep = save(10, 1, (s) => ((s.coins = 50), (s.starLine = '3101'), Object.assign(s.home.stats, { released: 90, week: 7, weekReleased: 10 })));
    const other = save(8, 5, (s) => {
      s.coins = 999;
      s.tools = { hint: 99 };
      s.starLine = '23';
      Object.assign(s.home.stats, { released: 40, toolsUsed: 4, week: 7, weekReleased: 30 });
      s.home.achieved = ['level10'];
      s.bestCombo = 6;
    });
    const tools = { ...keep.tools };
    assert.equal(Cloud.carry(keep, other, E), true);
    const st = keep.home.stats;
    assert.deepEqual([st.released, st.toolsUsed, st.weekReleased, keep.starLine, keep.home.achieved], [90, 4, 30, '3301', ['level10']]);
    assert.equal(keep.bestCombo, 6);
    assert.equal(keep.coins, 50);
    assert.deepEqual(keep.tools, tools);
    assert.equal(Cloud.carry(keep, other, E), false, 'merging again changes nothing');
  });
});
