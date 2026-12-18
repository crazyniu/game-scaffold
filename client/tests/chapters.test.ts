// Chapters of the level select (docs/09 §7, core/meta/chapters.ts)
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { EconomyConfig } from '../assets/scripts/core/config';
import * as Chapters from '../assets/scripts/core/meta/chapters';
import { eco } from './helpers';

const ECO = eco();
const fifty = { chapters: Array.from({ length: 10 }, (_, i) => ({ id: String(i + 1), levelFrom: 1 + 50 * i })) } as unknown as EconomyConfig;

describe('chapters (level select, owner 2026-12-18)', () => {
  it('the scaffold ships chapters of 50 levels', () => {
    const all = Chapters.list(ECO);
    assert.ok(all.length >= 2);
    all.forEach((c, i) => assert.equal(c.levelFrom, 1 + 50 * i));
  });

  it('spans stop at the top level; each ends where the next starts; pictures repeat in turn', () => {
    const s = Chapters.spans(fifty, 120, 6);
    assert.deepEqual(
      s.map((c) => [c.from, c.to, c.picture]),
      [
        [1, 50, 1],
        [51, 100, 2],
        [101, 120, 3],
      ],
    );
    const all = Chapters.spans(fifty, 500, 6);
    assert.equal(all.length, 10);
    assert.deepEqual(
      all.map((c) => c.picture),
      [1, 2, 3, 4, 5, 6, 1, 2, 3, 4],
    );
    assert.equal(all[9].to, 500);
    // past the last chapter's start, the last chapter grows with the player's level
    assert.equal(Chapters.spans(fifty, 640, 6)[9].to, 640);
  });

  it('forLevel picks the chapter by level number, the last one past its start', () => {
    assert.equal(Chapters.forLevel(fifty, 1), 0);
    assert.equal(Chapters.forLevel(fifty, 50), 0);
    assert.equal(Chapters.forLevel(fifty, 51), 1);
    assert.equal(Chapters.forLevel(fifty, 999), 9);
  });

  it('state and progress: done, current, open in test mode, locked', () => {
    const [a, b, c] = Chapters.spans(fifty, 150, 6);
    assert.equal(Chapters.stateOf(a, 67, 67), 'done');
    assert.equal(Chapters.stateOf(b, 67, 67), 'current');
    assert.equal(Chapters.stateOf(c, 67, 67), 'locked');
    assert.equal(Chapters.stateOf(c, 67, 150), 'open');
    assert.equal(Chapters.doneIn(a, 67), 50);
    assert.equal(Chapters.doneIn(b, 67), 16);
    assert.equal(Chapters.doneIn(c, 67), 0);
  });
});
