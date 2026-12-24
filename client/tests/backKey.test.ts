import assert from 'node:assert/strict';
import { test } from 'node:test';
import { backStep, type BackState } from '../assets/scripts/core/backKey';

const at = (s: Partial<BackState>) => backStep({ loading: false, busy: false, popup: 'none', home: false, ...s });

test('back key: one press, one step', () => {
  assert.equal(at({ popup: 'x' }), 'close-popup', 'a popup on a page');
  assert.equal(at({ popup: 'x', home: true }), 'close-popup', 'a popup on home closes, the app stays');
  assert.equal(at({}), 'page-back', 'a side page, the level (Pause), the result');
  assert.equal(at({ home: true }), 'leave-app');
});

test('back key: never out of an ad, a purchase, a change of level, the loading page, or a popup that wants an answer', () => {
  for (const popup of ['none', 'x', 'must'] as const)
    for (const home of [true, false]) {
      assert.equal(at({ busy: true, popup, home }), 'nothing');
      assert.equal(at({ loading: true, popup, home }), 'nothing');
    }
  assert.equal(at({ popup: 'must' }), 'nothing');
  assert.equal(at({ popup: 'must', home: true }), 'nothing');
});
