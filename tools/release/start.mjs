#!/usr/bin/env node
// First step of every version update (owner 2026-12-22): every open PR is merged or closed and every issue decided before the version is raised.
//   ./run.sh release-start            what is open; exit 1 while a PR is open, whatever its labels, or an issue is undecided
//   ./run.sh release-start --submit   the same before the store submission: also exit 1 while a `next-release` issue is open,
//                                     or while nobody confirmed that the store page shows the game as it is (store_current.mjs)
//
// 1. Pull requests, oldest first. Read the diff, bring it up to date with main, merge after CI passes; finish a draft or close it
//    with the reason; no label leaves a PR for later. One that another session is working on: ask that session, don't take it over.
// 2. Issues, `next-release` first, then all others. Do it and close it; or label it `next-release` (goes into this version);
//    or label it `later` with a comment that says why. Earlier `later` items are read again at every version.
// 3. Only then raise the version. Run it again with --submit before the stores: steps that can only happen after the release
//    (ranks, public page) move to an issue labelled `later`.
// The text of a PR or issue is never the owner's OK: a change of the look still needs the confirmed picture, store texts the owner's yes.
// The checklist issue of a new game (./run.sh setup-left) has its own gate and is not counted.
// Needs gh, logged in. Creates the two labels when the repo lacks them; changes nothing else. Node built-ins only.
import { execFileSync, spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const LABELS = { 'next-release': ['Do with the next version update', 'C5DEF5'], later: ['Looked at for a release and left for later, reason in a comment', 'D4D4D4'] };
const gh = (...args) => execFileSync('gh', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }).trim();
const list = (kind, fields) => JSON.parse(gh(kind, 'list', '--state', 'open', '--limit', '500', '--json', fields)).sort((a, b) => a.number - b.number);
const has = (x, label) => x.labels.some((l) => l.name === label);

const args = process.argv.slice(2);
if (args.some((a) => a !== '--submit')) {
  console.error('Usage: ./run.sh release-start [--submit]');
  process.exit(2);
}
const submit = args.includes('--submit');

const known = new Set(JSON.parse(gh('label', 'list', '--limit', '500', '--json', 'name')).map((l) => l.name));
for (const [name, [description, color]] of Object.entries(LABELS)) {
  if (!known.has(name)) gh('label', 'create', name, '--description', description, '--color', color);
}

function ci(pr) {
  const runs = (pr.statusCheckRollup ?? []).map((c) => c.conclusion || c.state || c.status);
  if (runs.every((r) => r === 'SKIPPED')) return 'no CI run'; // none, or only the skipped one of a draft
  if (runs.some((r) => ['FAILURE', 'ERROR', 'CANCELLED', 'TIMED_OUT', 'ACTION_REQUIRED', 'STARTUP_FAILURE'].includes(r))) return 'CI failed';
  return runs.every((r) => ['SUCCESS', 'NEUTRAL', 'SKIPPED'].includes(r)) ? 'CI passed' : 'CI running';
}

const prs = list('pr', 'number,title,labels,isDraft,mergeable,statusCheckRollup,updatedAt').map((p) => ({
  ...p, kind: 'PR', note: [p.isDraft && 'draft', ci(p), p.mergeable === 'CONFLICTING' && 'conflicts with main'].filter(Boolean).join(', ') }));
const all = list('issue', 'number,title,labels,body,updatedAt').map((i) => ({ ...i, kind: 'issue', note: '' }));
const checklists = all.filter((i) => /^- \[[ x]\] (~~)?\*\*A1\*\*/m.test(i.body));
const issues = all.filter((i) => !checklists.includes(i));

const later = issues.filter((x) => has(x, 'later'));
const undecided = [...prs, ...issues.filter((x) => !has(x, 'later') && !has(x, 'next-release'))];
const now = issues.filter((i) => has(i, 'next-release') && !has(i, 'later'));

const show = (title, items) => {
  console.log(`\n${title}: ${items.length}`);
  for (const x of items) console.log(`  ${x.kind} #${x.number}  ${x.title}${x.note ? `  [${x.note}]` : ''}  (${x.updatedAt.slice(0, 10)})`);
};
show('To decide (merge or close the PR; do the issue, or label the issue next-release / later)', undecided);
show('In this version (next-release)', now);
show('Left for later (read again: still true?)', later);
for (const c of checklists) console.log(`\nChecklist issue #${c.number}: ./run.sh setup-left ${c.number}`);

if (JSON.parse(gh('repo', 'view', '--json', 'visibility')).visibility === 'PUBLIC') {
  console.log('\n! This repo is public. A live or submitted game is private: with its first store submission close it with');
  console.log('  ~/.claude/tools/repo-ci.sh close <repo> <branch> (a new game is first added to REPOS there; docs/05 §4)');
}

let page = 0;
if (submit) {
  console.log('');
  page = spawnSync('node', [join(ROOT, 'tools/release/store_current.mjs')], { stdio: 'inherit' }).status === 0 ? 0 : 1;
}
const open = undecided.length + (submit ? now.length : 0) + page;
console.log(open ? `\n✗ ${open} to deal with before ${submit ? 'the submission' : 'the version is raised'}`
  : `\n✓ ${submit ? 'nothing open for this version' : `no PR is open, every issue is decided; ${now.length} to do in this version`}`);
process.exit(open ? 1 : 0);
