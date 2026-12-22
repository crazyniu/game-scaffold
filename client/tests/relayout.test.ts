// A window change while a popup is open (core/relayout.ts): the level behind the pause, revive or lose popup follows the window.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { levelMayRelayout, mayRelayout, type LevelNow } from '../assets/scripts/core/relayout';

const PLAYING: LevelNow = { status: 'playing', covered: false, moving: false, ended: false, paused: false, showing: false };

describe('layout after a window change', () => {
  it('a level follows the window while it is played and under every popup of the level', () => {
    const under: [string, Partial<LevelNow>][] = [
      ['played', {}],
      ['pause', { covered: true, paused: true }],
      ['pause over the lesson of a booster', { covered: true, paused: true, showing: true }],
      ['revive', { covered: true, paused: true, status: 'lost' }],
      ['lose', { covered: true, paused: true, ended: true, status: 'lost' }],
      ['buying a booster', { covered: true }],
    ];
    for (const [what, now] of under) assert.equal(levelMayRelayout({ ...PLAYING, ...now }), true, what);
  });

  it('it waits while something plays that cannot be drawn again', () => {
    const wait: [string, Partial<LevelNow>][] = [
      ['pieces fly', { moving: true }],
      ['pieces fly under a popup just opened', { moving: true, covered: true, paused: true }],
      ['the win is celebrated', { status: 'won', ended: true }],
      ['lost, the popup is on its way', { status: 'lost' }],
      ['the lesson or the hard-level banner', { showing: true }],
      ['the level is over, nothing over it', { ended: true }],
    ];
    for (const [what, now] of wait) assert.equal(levelMayRelayout({ ...PLAYING, ...now }), false, what);
  });

  it('the screen: a page that can stand under popups does not wait for them, others do, an ad stops all', () => {
    const level = { ready: true, underPopups: true };
    const shop = { ready: true, underPopups: false };
    assert.equal(mayRelayout({ popups: 1, busy: false, page: level }), true);
    assert.equal(mayRelayout({ popups: 1, busy: false, page: shop }), false);
    assert.equal(mayRelayout({ popups: 0, busy: false, page: shop }), true);
    assert.equal(mayRelayout({ popups: 1, busy: true, page: level }), false);
    assert.equal(mayRelayout({ popups: 1, busy: false, page: { ready: false, underPopups: true } }), false);
    assert.equal(mayRelayout({ popups: 0, busy: false, page: null }), true);
  });
});
