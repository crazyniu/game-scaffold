// The gate before a version is raised (tools/release/start.mjs) with a stand-in `gh`: an open PR stops it whatever its labels (an open
// PR labelled `later` once passed), an issue may be left for later.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { ROOT } from './helpers';

const repo = mkdtempSync(join(tmpdir(), 'release-start-'));
after(() => rmSync(repo, { recursive: true, force: true }));
mkdirSync(join(repo, 'tools/release'), { recursive: true });
mkdirSync(join(repo, 'bin'));
cpSync(join(ROOT, 'tools/release/start.mjs'), join(repo, 'tools/release/start.mjs'));
writeFileSync(join(repo, 'tools/release/store_current.mjs'), ''); // the store page is confirmed
writeFileSync(join(repo, 'bin/gh'), `#!/bin/sh
case "$1" in
  label) echo '[{"name":"later"},{"name":"next-release"}]' ;;
  repo) echo '{"visibility":"PRIVATE"}' ;;
  pr) echo "$PRS" ;;
  issue) echo "$ISSUES" ;;
  *) exit 9 ;;
esac
`, { mode: 0o755 });

const item = (labels: string[], body = ''): object => ({
  number: 7, title: 't', body, labels: labels.map((name) => ({ name })), updatedAt: '2026-12-23', isDraft: true, mergeable: 'MERGEABLE', statusCheckRollup: [] });
const passes = (open: { prs?: object[]; issues?: object[] }, ...args: string[]): boolean => {
  const r = spawnSync('node', [join(repo, 'tools/release/start.mjs'), ...args], { encoding: 'utf8', env: {
    ...process.env, PATH: join(repo, 'bin') + delimiter + process.env.PATH, PRS: JSON.stringify(open.prs ?? []), ISSUES: JSON.stringify(open.issues ?? []) } });
  assert.match(r.stdout, r.status === 0 ? /^✓/m : /^✗ 1 to deal with/m, r.stdout + r.stderr);
  return r.status === 0;
};

describe('open PRs and issues before a version update', () => {
  it('an open PR stops it, with any label', () => {
    for (const labels of [[], ['later'], ['next-release'], ['later', 'next-release']]) {
      assert.equal(passes({ prs: [item(labels)] }), false, labels.join());
      assert.equal(passes({ prs: [item(labels)] }, '--submit'), false, labels.join());
    }
  });

  it('an issue passes once it is decided; next-release must be done before the submission', () => {
    assert.equal(passes({ issues: [item([])] }), false);
    assert.equal(passes({ issues: [item(['later'])] }, '--submit'), true);
    assert.equal(passes({ issues: [item(['next-release'])] }), true);
    assert.equal(passes({ issues: [item(['next-release'])] }, '--submit'), false);
  });

  it('nothing open passes, and the checklist issue of a new game is not counted', () => {
    assert.equal(passes({ issues: [item([], '- [ ] **A1** id')] }, '--submit'), true);
  });
});
