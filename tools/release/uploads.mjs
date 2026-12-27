#!/usr/bin/env node
// What was really uploaded to the stores: one line per upload in store/uploads.txt, written by the upload step. A package that was only
// built does not count, so a rebuild before the first submission needs no new version, and a forgotten raise after an upload is still stopped
// (docs/06 §4). Word Tiles, 2026-12-24: the old check read every build number ever committed in game.json and refused a package nobody had uploaded.
//
//   node tools/release/uploads.mjs check android|ios                       before a store package is built (package.sh)
//   node tools/release/uploads.mjs add android|ios [<version> <build>]     after an upload (./run.sh upload-note); default: game.json's
//   node tools/release/uploads.mjs settle                                  before a pull: drop local lines the branch already has
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const FILE = 'store/uploads.txt';

/** "2026-12-24 ios 1.0.0 (2) note" -> { date, platform, version, build }; empty lines and # comments are left out, anything else is an error */
export function parseUploads(text) {
  return text.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((l) => {
    const m = /^(\d{4}-\d\d-\d\d) (android|ios) (\d+(?:\.\d+)*) \((\d+)\)(?: (.*))?$/.exec(l);
    if (!m) throw new Error(`${FILE}: cannot read "${l}" (want: 2026-12-24 ios 1.0.0 (2))`);
    return { date: m[1], platform: m[2], version: m[3], build: Number(m[4]), ...(m[5]?.startsWith('placeholder') && { placeholder: true }) };
  });
}

/** 1.0.10 > 1.0.9; 1.0 = 1.0.0 */
export function newer(a, b) {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
}

/**
 * '' = this package may be built for the store. Both numbers must be above every upload of the same system; of a `placeholder` (the empty
 * package that opened the store entry, never given to a player) only the build number counts, so that the first release can be 1.0.0
 */
export function versionProblem(uploads, platform, version, build) {
  const past = uploads.filter((u) => u.platform === platform);
  if (!past.length) return '';
  const top = past.reduce((a, b) => (b.build > a.build ? b : a));
  const same = past.filter((u) => !u.placeholder && !newer(version, u.version));
  const out = [];
  if (build <= top.build) out.push(`build ${build} is not above the last uploaded one, ${top.version} (${top.build}) of ${top.date}`);
  if (same.length) out.push(`version ${version} is not above ${same.at(-1).version} (${same.at(-1).build}), uploaded ${same.at(-1).date}`);
  return out.join('; ');
}

function main() {
  const args = process.argv.slice(2);
  const at = args.findIndex((a) => a.startsWith('--root='));
  const root = at >= 0 ? resolve(args.splice(at, 1)[0].slice(7)) : join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const [cmd, platform, v, b] = args;
  const file = join(root, FILE);
  const stop = (m) => { console.error(`✗ ${m}`); process.exit(1); };
  if (!existsSync(file)) stop(`${FILE} is missing. It lists every package uploaded to a store; for a game that is live already write its last upload of each system first (./run.sh upload-note ios 1.2.0 7)`);
  if (cmd === 'settle') {
    const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    if (!git('status', '--porcelain', '--', FILE).trim()) return;
    const theirs = new Set(git('show', `@{u}:${FILE}`).split('\n').map((l) => l.trim()));
    const own = readFileSync(file, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !theirs.has(l));
    if (own.length) stop(`${FILE} on this machine has uploads the branch does not know; commit them first:\n  ${own.join('\n  ')}`);
    git('checkout', '--', FILE);
    return;
  }
  if (platform !== 'android' && platform !== 'ios') stop('Usage: uploads.mjs check|add android|ios [<version> <build>]');
  const game = createRequire(import.meta.url)('../native/game.cjs').load(root);
  const version = v ?? game.version;
  const build = Number(b ?? (platform === 'ios' ? game.ios?.build ?? game.build : game.build));
  const uploads = parseUploads(readFileSync(file, 'utf8'));
  if (cmd === 'check') {
    const bad = versionProblem(uploads, platform, version, build);
    if (bad) stop(`${platform} ${version} (${build}): ${bad}. Raise version and build in game.json, commit, build again (docs/06 §4)`);
    console.log(`· ${platform} ${version} (${build}) is above every upload in ${FILE}`);
  } else if (cmd === 'add') {
    if (!/^\d+(\.\d+)*$/.test(version) || !Number.isInteger(build) || build < 1) stop(`not a version and build: ${version} ${b}`);
    if (uploads.some((u) => u.platform === platform && u.version === version && u.build === build)) return void console.log(`· ${platform} ${version} (${build}) is in ${FILE} already`);
    const now = new Date();
    const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const line = `${day} ${platform} ${version} (${build})`;
    const old = readFileSync(file, 'utf8');
    appendFileSync(file, `${old.endsWith('\n') || !old ? '' : '\n'}${line}\n`);
    console.log(`✓ ${FILE}: ${line}\n  Commit this line with the release (code moves by git: on Linux ./run.sh upload-note ${platform} ${version} ${build}, commit, push)`);
  } else stop('Usage: uploads.mjs check|add android|ios [<version> <build>]');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
