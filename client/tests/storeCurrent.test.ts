// The gate before a submission (tools/release/store_current.mjs) in a small repo of its own: it must stop on everything that made a store
// page show things the game no longer had, and open only after somebody looked.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { ROOT } from './helpers';

const repo = mkdtempSync(join(tmpdir(), 'store-current-'));
after(() => rmSync(repo, { recursive: true, force: true }));
const git = (...a: string[]): void => void execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...a], { cwd: repo, stdio: 'ignore' });
const commit = (file: string, text: string): void => {
  mkdirSync(dirname(join(repo, file)), { recursive: true });
  writeFileSync(join(repo, file), text);
  git('add', file);
  git('commit', '-m', file);
};
const run = (...a: string[]): { ok: boolean; out: string } => {
  const r = spawnSync('node', [join(ROOT, 'tools/release/store_current.mjs'), `--root=${repo}`, ...a], { encoding: 'utf8' });
  return { ok: r.status === 0, out: r.stdout + r.stderr };
};
const HOME = 'client/assets/scripts/pages/home.ts';

describe('store page confirmed before a submission', () => {
  git('init', '-q');
  commit('game.json', '{"version":"1.0.0"}');
  commit(HOME, 'old look');
  mkdirSync(join(repo, 'store'));

  it('stops, step by step, on what went wrong', () => {
    /** The check says no, for this reason */
    const stops = (why: RegExp): void => {
      const r = run();
      assert.match(r.out, why);
      assert.equal(r.ok, false);
    };
    stops(/nobody has said/);
    assert.equal(run('--confirm').ok, false, 'the preview video must be named');
    assert.equal(run('--confirm', '--video=none').ok, true);
    commit('store/confirmed.json', readFileSync(join(repo, 'store/confirmed.json'), 'utf8'));
    commit('docs/x.md', 'no change of the look');
    assert.equal(run().ok, true);

    commit(HOME, 'new look');
    stops(/look changed after .*1 commits.*home\.ts/);
    writeFileSync(join(repo, HOME), 'not committed');
    assert.equal(run('--confirm', '--video=current').ok, false, 'ties the confirmation to a commit');
    git('checkout', HOME);
    assert.equal(run('--confirm', '--video=current').ok, true);
    assert.equal(run().ok, true);

    commit('game.json', '{"version":"1.1.0"}');
    stops(/confirmed for 1\.0\.0, this is 1\.1\.0/);
  });
});
