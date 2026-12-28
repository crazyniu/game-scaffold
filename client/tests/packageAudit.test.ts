// Test only the actual store_audit shell function, with a simulated package missing level files.
// No builds, store calls or real packages are involved.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { ROOT } from './helpers';

const audit = readFileSync(join(ROOT, 'package.sh'), 'utf8').match(/^store_audit\(\) \{\n[\s\S]*?^\}/m)?.[0];
assert.ok(audit, 'the package audit entry point exists');

function checks(placeholder: string | undefined, file: string) {
  const env = { ...process.env };
  delete env.GAME_ALLOW_INCOMPLETE;
  if (placeholder === undefined) delete env.GAME_PLACEHOLDER;
  else env.GAME_PLACEHOLDER = placeholder;
  const result = spawnSync('bash', ['-euc', `
    node() {
      printf '%s\\n' "$@"
      [ "\${2:-}" = --placeholder ]
    }
    die() { echo "$*" >&2; exit 1; }
    ${audit}
    store_audit "$1"
  `, 'package-audit', file], { encoding: 'utf8', env });
  assert.equal(result.error, undefined);
  return { status: result.status, arguments: result.stdout.trim().split('\n') };
}

describe('placeholder package audit stays opt-in', () => {
  for (const value of [undefined, '', '0', 'false', 'yes']) {
    it(`does not skip level checks for GAME_PLACEHOLDER=${String(value)}`, () => {
      const result = checks(value, 'app.aab');
      assert.equal(result.status, 1);
      assert.deepEqual(result.arguments, ['tools/release/audit.mjs', 'app.aab']);
    });
  }
  it('permits explicitly requested Google Play placeholder packages', () => {
    assert.deepEqual(checks('1', 'app.aab'), { status: 0, arguments: ['tools/release/audit.mjs', '--placeholder', 'app.aab'] });
  });
  it('keeps ordinary iOS archives subject to the level check', () => {
    const result = checks('1', 'app.xcarchive');
    assert.equal(result.status, 1);
    assert.deepEqual(result.arguments, ['tools/release/audit.mjs', 'app.xcarchive']);
  });
});
