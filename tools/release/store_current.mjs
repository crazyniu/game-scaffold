#!/usr/bin/env node
// Does the store page still show the game as it is? (docs/06 section 6, docs/12 section 4.) A version takes the old App Store preview video,
// the old pictures and the old texts along without a word; on 2026-12-22 they showed things the games no longer had.
// Nobody can check that by script, so a person looks and says so for this version, and the look may not change afterwards:
//   node tools/release/store_current.mjs --confirm --video=none|current   after looking at ALL of: preview video (App Store, and the
//        video on Google Play), pictures of every language, texts, review notes. Writes store/confirmed.json; commit it
//   node tools/release/store_current.mjs                                  the check; ./run.sh release-start --submit runs it
// --video=none = this version has no preview video in App Store Connect (looked there, not remembered); current = watched, all still true.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** What the player sees: a commit here after the confirmation asks for a new look */
const LOOK = ['client/assets/resources/ui', 'client/assets/resources/card', 'client/assets/scripts/ui', 'client/assets/scripts/pages', 'client/assets/scripts/game'];
const FILE = 'store/confirmed.json';

const args = process.argv.slice(2);
const opt = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const root = opt('root') ?? join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const version = JSON.parse(readFileSync(join(root, 'game.json'), 'utf8')).version;
const HOW = `look at the preview video, every picture, the texts and the review notes, then: ./run.sh store-confirm --video=none|current, and commit ${FILE}`;

if (args.includes('--confirm')) {
  const video = opt('video');
  if (video !== 'none' && video !== 'current') {
    console.error('Say what is true of the preview video: --video=none (App Store Connect has none for this version) or --video=current (watched, all still true)');
    process.exit(2);
  }
  if (git('status', '--porcelain', '--', ...LOOK)) {
    console.error('Commit the changes to the look first: the confirmation is tied to a commit');
    process.exit(2);
  }
  writeFileSync(join(root, FILE), `${JSON.stringify({ version, previewVideo: video, pictures: 'current', texts: 'current', reviewNotes: 'current', look: git('rev-parse', 'HEAD') }, null, 2)}\n`);
  console.log(`✓ ${FILE}: the store page of ${version} was looked at. Commit it`);
  process.exit(0);
}

const problems = [];
if (!existsSync(join(root, FILE))) problems.push(`no ${FILE}: nobody has said that the store page shows the game as it is`);
else {
  const c = JSON.parse(readFileSync(join(root, FILE), 'utf8'));
  if (c.version !== version) problems.push(`the store page was confirmed for ${c.version}, this is ${version} (an old preview video comes along by itself)`);
  if (c.previewVideo !== 'none' && c.previewVideo !== 'current') problems.push('the preview video is not confirmed');
  for (const k of ['pictures', 'texts', 'reviewNotes']) if (c[k] !== 'current') problems.push(`${k} not confirmed`);
  let since = '';
  try {
    since = git('log', '--format=%h %cs %s', `${c.look}..HEAD`, '--', ...LOOK);
  } catch {
    problems.push(`${FILE} names a commit this repo does not have: ${c.look}`);
  }
  if (since) {
    const lines = since.split('\n');
    problems.push(`the look changed after the store page was confirmed (${lines.length} commits, last: ${lines[0]})`);
  }
}
for (const p of problems) console.log(`✗ store page: ${p}`);
console.log(problems.length ? `  ${HOW}` : `✓ store page: video, pictures, texts and review notes confirmed for ${version}`);
process.exit(problems.length ? 1 : 0);
