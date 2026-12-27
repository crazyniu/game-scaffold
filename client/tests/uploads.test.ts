// The version check before a store package counts uploads, not builds (tools/release/uploads.mjs)
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
// @ts-expect-error the tool is a .mjs without type declarations
import { newer, parseUploads, versionProblem } from '../../tools/release/uploads.mjs';
import { ROOT } from './helpers';

const problem = (text: string, platform: string, version: string, build: number): string => versionProblem(parseUploads(text), platform, version, build) as string;
const LIVE = '# comment\n2026-12-20 android 0.1.0 (1)\n2026-12-20 ios 0.1.0 (1) placeholder\n\n2026-12-24 ios 1.0.0 (2)\n';

describe('version of a store package', () => {
  it('after a placeholder the first release may have its version name, never its build number', () => {
    const past = '2026-12-27 android 1.0.0 (1) placeholder';
    assert.equal(problem(past, 'android', '1.0.0', 2), '');
    assert.match(problem(past, 'android', '1.0.0', 1), /build 1 is not above/);
    // A released one behind it counts in full again
    assert.match(problem(`${past}\n2026-12-28 android 1.0.0 (2)`, 'android', '1.0.0', 3), /version 1.0.0 is not above/);
  });

  it('builds that were never uploaded do not count, each system counts for itself', () => {
    assert.equal(problem('', 'android', '1.0.0', 1), '');
    // Word Tiles 1.0.0 (3) was built and thrown away: (4) with the same version name is fine as long as only the placeholder was uploaded
    assert.equal(problem(LIVE, 'android', '1.0.0', 4), '');
    assert.match(problem(LIVE, 'ios', '1.0.0', 3), /version 1\.0\.0 is not above 1\.0\.0 \(2\)/);
  });

  it('after an upload both numbers must rise', () => {
    assert.match(problem(LIVE, 'ios', '1.0.1', 2), /build 2 is not above/);
    assert.match(problem(LIVE, 'ios', '0.9.0', 3), /version 0\.9\.0 is not above/);
    assert.equal(problem(LIVE, 'ios', '1.0.1', 3), '');
    assert.deepEqual([newer('1.0.10', '1.0.9'), newer('1.0', '1.0.0'), newer('2.0', '1.9.9')], [true, false, true]);
  });

  it('a line nobody can read stops', () => {
    assert.throws(() => parseUploads('ios 1.0.0 2'), /cannot read/);
  });
});

describe('the upload list in a checkout', () => {
  const dir = mkdtempSync(join(tmpdir(), 'uploads-'));
  after(() => rmSync(dir, { recursive: true, force: true }));
  const [up, repo] = [join(dir, 'up'), join(dir, 'repo')];
  const git = (cwd: string, ...a: string[]): void => void execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...a], { cwd, stdio: 'ignore' });
  const run = (...a: string[]): { ok: boolean; out: string } => {
    const r = spawnSync('node', [join(ROOT, 'tools/release/uploads.mjs'), `--root=${repo}`, ...a], { encoding: 'utf8' });
    return { ok: r.status === 0, out: r.stdout + r.stderr };
  };
  mkdirSync(join(up, 'store'), { recursive: true });
  git(up, 'init', '-q');
  writeFileSync(join(up, 'game.json'), '{"version":"1.0.0","build":3,"ios":{"build":2}}');
  writeFileSync(join(up, 'store/uploads.txt'), '# head\n');
  git(up, 'add', '.');
  git(up, 'commit', '-m', 'a');
  git(dir, 'clone', '-q', up, repo);

  it('the upload step writes the line, the next package of the same version is refused', () => {
    assert.ok(run('check', 'ios').ok);
    assert.ok(run('add', 'ios').ok);
    assert.match(readFileSync(join(repo, 'store/uploads.txt'), 'utf8'), /^# head\n\d{4}-\d\d-\d\d ios 1\.0\.0 \(2\)\n$/);
    assert.equal(run('check', 'ios').ok, false);
    assert.ok(run('check', 'android').ok);
  });

  it('a pull may drop the local line only when the branch has it', () => {
    assert.equal(run('settle').ok, false);
    writeFileSync(join(up, 'store/uploads.txt'), readFileSync(join(repo, 'store/uploads.txt')));
    git(up, 'commit', '-am', 'noted');
    git(repo, 'fetch', '-q');
    assert.ok(run('settle').ok);
    assert.equal(readFileSync(join(repo, 'store/uploads.txt'), 'utf8'), '# head\n');
  });

  it('no list at all stops instead of passing', () => {
    rmSync(join(repo, 'store/uploads.txt'));
    const r = run('check', 'android');
    assert.equal(r.ok, false);
    assert.match(r.out, /missing/);
  });
});
