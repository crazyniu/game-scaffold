import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, rmSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { describe, it } from 'node:test';

const FAKE = 'ghp_' + 'x'.repeat(36);
const SOURCE = new URL('../../tools/release/public_check.mjs', import.meta.url);

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'public-check-test-'));
  const tool = join(dir, 'tools/release/public_check.mjs');
  mkdirSync(join(dir, 'tools/release'), { recursive: true });
  copyFileSync(SOURCE, tool);
  const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] });
  const write = (name: string, text: string) => writeFileSync(join(dir, name), text);
  const commit = () => git('-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'test');
  const check = () => {
    const result = spawnSync(process.execPath, [tool], { cwd: dir, encoding: 'utf8' });
    const output = result.stdout + result.stderr;
    assert.equal(result.error, undefined);
    assert.ok(!output.includes(FAKE), 'private value must not reach logs');
    return { status: result.status, output };
  };
  git('init', '-q');
  return { dir, git, write, commit, check, close: () => rmSync(dir, { recursive: true, force: true }) };
}

describe('public-check current Git content', () => {
  it('allows clean files, test AdMob ids, example addresses and licence author addresses', () => {
    const f = fixture();
    try {
      f.write('sample.txt', 'ca-app-pub-3940256099942544/5224354917\nuser@example.org');
      f.write('LICENSE', 'author' + '@' + 'sample.net');
      f.git('add', 'sample.txt', 'LICENSE');
      assert.equal(f.check().status, 0, 'unborn HEAD');
      f.commit();
      assert.equal(f.check().status, 0, 'committed clean files');
    } finally { f.close(); }
  });
  it('rejects a secret in the index while the worktree is clean or deleted, without printing it', () => {
    const f = fixture();
    try {
      f.write('sample.txt', FAKE);
      f.git('add', 'sample.txt');
      f.write('sample.txt', 'clean');
      const staged = f.check();
      assert.equal(staged.status, 1);
      assert.match(staged.output, /sample.txt:1.*GitHub token.*index/);
      rmSync(join(f.dir, 'sample.txt'));
      assert.equal(f.check().status, 1);
    } finally { f.close(); }
  });
  it('rejects committed secret content even after a clean copy is staged or the file is removed', () => {
    const f = fixture();
    try {
      f.write('sample.txt', FAKE);
      f.git('add', 'sample.txt');
      f.commit();
      f.write('sample.txt', 'clean');
      f.git('add', 'sample.txt');
      const committed = f.check();
      assert.equal(committed.status, 1);
      assert.match(committed.output, /sample.txt:1.*GitHub token.*HEAD/);
      f.git('rm', '-f', 'sample.txt');
      assert.equal(f.check().status, 1);
    } finally { f.close(); }
  });
  it('keeps checking modified worktree content and forbidden file names', () => {
    const f = fixture();
    try {
      f.write('sample.txt', 'clean');
      f.git('add', 'sample.txt');
      f.commit();
      f.write('sample.txt', FAKE);
      const dirty = f.check();
      assert.equal(dirty.status, 1);
      assert.match(dirty.output, /sample.txt:1.*GitHub token.*worktree/);
      f.write('sample.txt', 'clean');
      f.write('.env', '');
      f.git('add', '.env');
      assert.match(f.check().output, /\.env.*file must stay untracked/);
    } finally { f.close(); }
  });
  it('fails closed if an indexed Git object cannot be read', () => {
    const f = fixture();
    try {
      f.git('update-index', '--add', '--cacheinfo', '100644,' + '1'.repeat(40) + ',sample.txt');
      const checked = f.check();
      assert.equal(checked.status, 1);
      assert.match(checked.output, /sample.txt.*cannot read file.*index/);
    } finally { f.close(); }
  });
  it('does not print private values from a malformed local config', () => {
    const f = fixture();
    try {
      f.write('game.local.json', FAKE);
      const checked = f.check();
      assert.equal(checked.status, 1);
      assert.match(checked.output, /Cannot read local private strings/);
    } finally { f.close(); }
  });
  it('does not print raw private filenames on worktree read errors', { skip: process.getuid?.() === 0 }, () => {
    const f = fixture();
    try {
      const name = FAKE + '.txt';
      f.write(name, 'clean');
      f.git('add', name);
      chmodSync(join(f.dir, name), 0);
      const checked = f.check();
      assert.equal(checked.status, 1);
      assert.match(checked.output, /\[redacted\].*cannot read file.*worktree/);
    } finally { f.close(); }
  });
  it('redacts secrets in filenames too and keeps checking local private strings', () => {
    const f = fixture();
    try {
      const privateString = 'local-only-private-value';
      f.write('game.local.json', JSON.stringify({ release: { forbiddenIdsPrivate: [privateString] } }));
      f.write(FAKE + '.txt', privateString);
      f.git('add', FAKE + '.txt');
      const checked = f.check();
      assert.equal(checked.status, 1);
      assert.match(checked.output, /\[redacted\]/);
      assert.match(checked.output, /own private string/);
      assert.ok(!checked.output.includes(privateString));
    } finally { f.close(); }
  });
});
