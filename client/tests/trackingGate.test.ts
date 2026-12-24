// When iOS may show the tracking question (client/native/engine/ios/game/GameTrackingGate.h): the cases are in
// tools/native/ios-tracking-gate-test.m, compiled and run here. Needs a Mac; CI has none and skips it
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';
import { CLIENT, ROOT } from './helpers';

it('tracking question: only without a consent duty or with full consent', { skip: process.platform !== 'darwin' && 'needs a Mac' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'gate-'));
  try {
    const bin = join(dir, 'gate');
    const cc = spawnSync('clang', ['-fobjc-arc', '-framework', 'Foundation', '-I', join(CLIENT, 'native/engine/ios/game'), join(ROOT, 'tools/native/ios-tracking-gate-test.m'), '-o', bin], { encoding: 'utf8' });
    assert.equal(cc.status, 0, cc.stderr);
    const run = spawnSync(bin, { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stdout);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
