// The stars of the levels in the save: the best ones stay, levels won before there were stars have none.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as PlayerData from '../assets/scripts/core/meta/playerData';
import { noteStars, starsAt } from '../assets/scripts/core/meta/starLine';
import { eco, fresh } from './helpers';

describe('stars of the levels', () => {
  it('keeps the best result of every level', () => {
    const save = fresh(eco(), 30);
    assert.equal(starsAt(save, 4), 0);
    noteStars(save, 4, 2);
    noteStars(save, 2, 3);
    noteStars(save, 4, 1);
    assert.equal(save.starLine, '0302');
    noteStars(save, 4, 3);
    assert.deepEqual([1, 2, 3, 4, 5].map((n) => starsAt(save, n)), [0, 3, 0, 3, 0]);
  });
  it('an old save has none and keeps the rest', () => {
    const save = JSON.parse(JSON.stringify(fresh(eco(), 30)));
    delete save.starLine;
    save.coins = 321;
    const loaded = PlayerData.load(JSON.parse(JSON.stringify(save)), eco());
    assert.equal(loaded.starLine, '');
    assert.equal(loaded.coins, 321);
    assert.equal(loaded.level, 30);
  });
});
