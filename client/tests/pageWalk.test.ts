// client/tools/ui/page_walk_page.mjs: how much of a key lies under something drawn after it. The walk itself needs the web build (./run.sh page-walk).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
// @ts-expect-error the tool is a .mjs without type declarations
import { badBreaks, coveredPart, leaves } from '../tools/ui/page_walk_page.mjs';

const key = { x0: 0, x1: 100, y0: 0, y1: 40 };
const solid = () => true;

describe('a key under something else (./run.sh page-walk)', () => {
  it('counts what lies over it, not what stands beside it or hangs over its corner', () => {
    assert.equal(coveredPart(key, { x0: 100, x1: 200, y0: 0, y1: 40 }, solid), 0);
    assert.equal(coveredPart(key, { x0: -10, x1: 110, y0: -10, y1: 50 }, solid), 1);
    // The lower half: the next card reaches over it
    assert.equal(coveredPart(key, { x0: -10, x1: 110, y0: -50, y1: 20 }, solid), 0.5);
    // A count badge on the upper right corner stays under the 12 % that are allowed
    assert.ok(coveredPart(key, { x0: 86, x1: 116, y0: 26, y1: 56 }, solid) < 0.12);
  });

  it('a picture counts only where it has colour', () => {
    const right = (u: number): boolean => u > 0.5;
    assert.equal(coveredPart(key, { x0: 0, x1: 100, y0: 0, y1: 40 }, right), 0.5);
    assert.equal(coveredPart(key, { x0: 0, x1: 100, y0: 0, y1: 40 }, () => false), 0);
  });

  it('a key leaves the screen only with what is solid of it', () => {
    const view = { x0: 0, x1: 100, y0: 0, y1: 200 };
    const disc = (u: number, v: number): boolean => Math.hypot(u - 0.5, v - 0.5) < 0.4;
    assert.equal(leaves({ x0: 20, x1: 80, y0: -5, y1: 55 }, view, solid), true);
    assert.equal(leaves({ x0: 20, x1: 80, y0: -5, y1: 55 }, view, disc), false);
    assert.equal(leaves({ x0: 20, x1: 80, y0: -15, y1: 45 }, view, disc), true);
  });
});

describe('a line broken in the wrong place (./run.sh page-walk)', () => {
  const broken = (...lines: string[]): number => badBreaks(lines.join(''), lines).length;

  it('inside a word, at an apostrophe or a hyphen, between two Korean syllables', () => {
    assert.equal(broken('Mehr gibt’', 's hier'), 1);
    assert.equal(broken('d’un coin à l’', 'autre'), 1);
    assert.equal(broken('para tirá-', 'lo'), 1);
    assert.equal(broken('더 필요하면 이 선', '물, 코인'), 1);
  });

  it('a closing sign or a small kana at the start, an opening sign at the end', () => {
    assert.equal(broken('un chat ', '!'), 1);
    assert.equal(broken('コイン、マ', 'ーケットで'), 1);
    assert.equal(broken('a esquina: ¡', 'un gato!'), 1);
  });

  it('not at a space, nor between two Chinese or Thai words', () => {
    assert.equal(broken('Mehr gibt’s ', 'hier'), 0);
    assert.equal(broken('더 필요하면 이 ', '선물, 코인'), 0);
    assert.equal(broken('不够用这份礼包、', '金币或去集市'), 0);
    assert.equal(broken('อยาก\u200bได้\u200bเพิ่ม\u200bใช้\u200bแพ็ก\u200b', 'นี้ เหรียญ'), 0);
  });
});
