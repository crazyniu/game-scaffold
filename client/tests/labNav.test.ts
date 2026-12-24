// Level Lab navigation (core/labNav.ts): the numeric keypad and previous / next level.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { clampLevel, firstLevel, keypadValue, stepLevel, typeKey } from '../assets/scripts/core/labNav';

const type = (keys: string[]) => keys.reduce(typeKey, '');

describe('Level Lab keypad', () => {
  it('types digits without leading zeros, at most four, and deletes', () => {
    assert.equal(type(['0', '0', '4', '2']), '42');
    assert.equal(type(['1', '2', '3', '4', '5']), '1234');
    assert.equal(type(['3', '7', '删']), '3');
    assert.equal(type(['删']), '');
    assert.equal(type(['5', '去', 'x']), '5');
  });

  it('goes to a level clamped to 1..max, nothing for nothing typed', () => {
    assert.equal(keypadValue('', 50), null);
    assert.equal(keypadValue('37', 50), 37);
    assert.equal(keypadValue('9999', 50), 50);
    assert.equal(keypadValue('0', 50), 1);
    assert.equal(clampLevel(12.7, 50), 12);
    assert.equal(clampLevel(3, 0), 1);
  });
});

describe('Level Lab paging', () => {
  it('steps one level at a time within 1..max without tiers', () => {
    assert.equal(stepLevel(1, -1, [], 50), 1);
    assert.equal(stepLevel(1, 1, [], 50), 2);
    assert.equal(stepLevel(50, 1, [], 50), 50);
  });

  it('steps between the levels with tiers, from any level to the nearest one', () => {
    const ids = [3, 8, 20];
    assert.equal(stepLevel(8, 1, ids, 50), 20);
    assert.equal(stepLevel(20, 1, ids, 50), 20);
    assert.equal(stepLevel(3, -1, ids, 50), 3);
    assert.equal(stepLevel(10, 1, ids, 50), 20);
    assert.equal(stepLevel(10, -1, ids, 50), 8);
    assert.equal(stepLevel(30, 1, ids, 50), 20);
    assert.equal(stepLevel(1, -1, ids, 50), 3);
  });

  it('opens on the player progress, within the levels there are', () => {
    assert.equal(firstLevel(12, [], 50), 12);
    assert.equal(firstLevel(51, [], 50), 50, 'all cleared: the last level');
    assert.equal(firstLevel(5, [3, 8, 20], 50), 8);
    assert.equal(firstLevel(30, [3, 8, 20], 50), 3);
  });
});
