// client/tools/ui/page_walk_page.mjs: how much of a key lies under something drawn after it. The walk itself needs the web build (./run.sh page-walk).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
// @ts-expect-error the tool is a .mjs without type declarations
import { coveredPart } from '../tools/ui/page_walk_page.mjs';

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
});
