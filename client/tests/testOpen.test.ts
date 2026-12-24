// "Everything open" (docs/10 §9) must be on in test builds and can never be in a release package
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { testOpen } from '../assets/scripts/core/meta/testOpen';
import * as Features from '../assets/scripts/core/meta/features';
import * as Skills from '../assets/scripts/core/meta/skills';
// @ts-expect-error build tool, plain JavaScript
import { buildFlags } from '../../tools/native/flags.mjs';
import { eco as economy, fresh } from './helpers';

const packageSh = readFileSync(fileURLToPath(new URL('../../package.sh', import.meta.url)), 'utf8');

test('every release path of package.sh builds without it', () => {
  const calls = packageSh.split('\n').filter((l) => l.includes('node tools/native/apply.mjs') && !l.trim().startsWith('#'));
  assert.equal(calls.length, 2, 'iOS and Android; a new call needs a look here');
  const [ios, android] = ['GAME_TARGET=ios', 'GAME_TARGET=android'].map((k) => calls.find((l) => l.includes(k)) ?? '');
  // the store products are the ones marked as releases, with the cheats variable still set on the same line
  assert.ok(ios.includes('GAME_RELEASE="$([ "$mode" = ipa ] && echo 1 || echo 0)"'), ios);
  assert.ok(android.includes('GAME_RELEASE="$([ "$mode" = aab ] && echo 1 || echo 0)"'), android);
  for (const env of [{ GAME_RELEASE: '1', GAME_CHEATS: '1' }, { GAME_RELEASE: '1', GAME_CHEATS: '1', GAME_LOOK: 'release' }]) {
    assert.deepEqual(buildFlags(env), { storeRelease: true, testCheats: false, testMode: false, testOpen: false });
  }
  assert.deepEqual(buildFlags({ GAME_RELEASE: '0', GAME_CHEATS: '1' }), { storeRelease: false, testCheats: true, testMode: true, testOpen: true });
  // a test package that looks like the store's: no cheats, no test mode, still no release (test ad units), and the hidden switch
  assert.deepEqual(buildFlags({ GAME_RELEASE: '0', GAME_CHEATS: '1', GAME_LOOK: 'release' }), { storeRelease: false, testCheats: false, testMode: false, testOpen: true });
});

test('a release package never opens, whatever else says so', () => {
  assert.equal(testOpen({ storeRelease: true, testBuild: true, urlOpen: true, switchedOff: false }), false);
  const test_ = { storeRelease: false, testBuild: true, urlOpen: false, switchedOff: false };
  assert.equal(testOpen(test_), true);
  assert.equal(testOpen({ ...test_, switchedOff: true }), false);
  assert.equal(testOpen({ ...test_, testBuild: false }), false);
});

test('open: every feature and booster is unlocked, progress and the unlock grants stay', () => {
  const eco = economy();
  const save = fresh(eco);
  const id = Skills.ids(eco)[Skills.ids(eco).length - 1];
  assert.equal(Skills.isUnlocked(eco, id, save.level), false);
  Features.setOpenAll(true);
  try {
    assert.equal(Skills.isUnlocked(eco, id, save.level), true);
    assert.notEqual(Skills.canUse(save, eco, id, 0), 'locked');
    assert.deepEqual(Skills.syncUnlocks(save, eco).includes(id), false);
    assert.equal(save.level, 1);
  } finally {
    Features.setOpenAll(false);
  }
});
