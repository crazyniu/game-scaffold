// For a repo that is public, or was once: look for private content in every tracked (or staged) file. Exit 1 on a find.
//   ./run.sh public-check
// Private strings of our own (real ids, machine names) are read from game.local.json `release.forbiddenIdsPrivate`, so the
// list itself is never published (docs/10 section 4). A pattern cannot know everything: still read the diff.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, lstatSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const PATTERNS = [
  ['LAN address', /\b(?:192\.168|10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\b/],
  ['e-mail address', /\b[\w.+-]+@(?!example\.(?:com|org)\b)[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|top|dev|net|org|cn|io|me)\b/i],
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['Google API key', /\bAIza[\w-]{35}\b/],
  ['GitHub token', /\b(?:gh[pousr]_\w{30,}|github_pat_\w{30,})\b/],
  ['AWS / R2 key id', /\bAKIA[0-9A-Z]{16}\b/],
  // Google's public test units and the all-zero placeholder are fine
  ['AdMob id', /ca-app-pub-(?!3940256099942544|0{16})\d{16}/],
  ['Apple team id', /DEVELOPMENT_TEAM\s*=\s*"?[A-Z0-9]{10}\b/],
  ['external drive or home path', /\/Volumes\/(?!\$)\w|\/(?:Users|home)\/(?!runner\b|user\b|\$|<)[a-z][\w-]+\//],
];
const local = join(ROOT, 'game.local.json');
let own;
try {
  own = existsSync(local) ? (JSON.parse(readFileSync(local, 'utf8')).release?.forbiddenIdsPrivate ?? []) : [];
} catch {
  throw new Error('Cannot read local private strings for public-check');
}
const FILES = ['game.local.json', 'google-services.json', 'GoogleService-Info.plist', '.env'];

// The index and HEAD are both checked: the worktree may be edited or removed after staging or committing.
const git = (args) => execFileSync('git', args, { cwd: ROOT, maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] });
// Read the object IDs in two calls, rather than launching Git twice for every tracked picture and font.
const entries = (args, pattern) => {
  const listed = new Map();
  for (const record of git(args).toString('utf8').split('\0').filter(Boolean)) {
    const m = pattern.exec(record);
    if (!m) throw new Error('Cannot parse Git file listing for public-check');
    const { mode, oid, stage, file } = m.groups;
    const list = listed.get(file) ?? [];
    list.push({ mode, oid, unmerged: stage !== undefined && stage !== '0' });
    listed.set(file, list);
  }
  return listed;
};
const index = entries(['ls-files', '--stage', '-z'], /^(?<mode>\d+) (?<oid>[a-f0-9]+) (?<stage>[0-3])\t(?<file>[\s\S]+)$/);
let hasHead = true;
try {
  git(['rev-parse', '--verify', '--quiet', 'HEAD']);
} catch (e) {
  if (e.status !== 1) throw new Error('Cannot read HEAD for public-check');
  hasHead = false; // a new repository before its first commit
}
const head = hasHead ? entries(['ls-tree', '-r', '-z', 'HEAD'], /^(?<mode>\d+) (?:blob|commit) (?<oid>[a-f0-9]+)\t(?<file>[\s\S]+)$/) : new Map();
const format = git(['rev-parse', '--show-object-format']).toString('utf8').trim();
const blobId = (data) => createHash(format).update(`blob ${data.length}\0`).update(data).digest('hex');
const files = new Set([...index.keys(), ...head.keys()]);
let found = 0;
// Logs must not contain the secrets the check finds, including in a filename.
const safePath = (file) => {
  for (const [, re] of PATTERNS) file = file.replace(new RegExp(re.source, re.flags + 'g'), '[redacted]');
  for (const id of own) if (id) file = file.split(id).join('[redacted]');
  return file;
};
const report = (file, line, what, source = '') => {
  found++;
  console.log(`✗ ${safePath(file)}${line ? `:${line}` : ''}  ${what}${source ? ` [${source}]` : ''}`);
};
for (const file of files) {
  if (safePath(file) !== file) report(file, 0, 'private string in path');
  if (FILES.includes(file.split('/').pop()) || /\.(?:jks|keystore|p8|p12|pem|mobileprovision)$/.test(file)) report(file, 0, 'file must stay untracked');
  const checked = new Set();
  const scan = (source, data, oid) => {
    checked.add(oid);
    if (data.subarray(0, 8000).includes(0)) return;
    data.toString('utf8').split('\n').forEach((line, i) => {
      for (const [what, re] of PATTERNS) {
        if (what === 'e-mail address' && /LICENSE/.test(file)) continue; // an author's address in a licence stays
        if (re.test(line)) report(file, i + 1, what, source);
      }
      for (const id of own) if (id && line.includes(id)) report(file, i + 1, 'own private string', source);
    });
  };
  const path = join(ROOT, file);
  let stat;
  try {
    stat = lstatSync(path);
  } catch (e) {
    if (e.code !== 'ENOENT' && e.code !== 'ENOTDIR') report(file, 0, 'cannot read file', 'worktree');
  }
  if (stat?.isFile()) {
    let data;
    try {
      data = readFileSync(path);
    } catch {
      report(file, 0, 'cannot read file', 'worktree');
    }
    if (data) scan('worktree', data, blobId(data));
  }
  for (const [source, list] of [['index', index.get(file) ?? []], ['HEAD', head.get(file) ?? []]]) {
    for (const { mode, oid, unmerged } of list) {
      if (unmerged) report(file, 0, 'unmerged index', source);
      if (mode === '160000' || checked.has(oid)) continue; // a submodule is a Git commit, not a file
      let data;
      try {
        data = git(['cat-file', 'blob', oid]);
      } catch {
        report(file, 0, 'cannot read file', source);
        continue;
      }
      scan(source, data, oid);
    }
  }
}
console.log(found ? `${found} finds in ${files.size} files` : `✓ ${files.size} files: nothing private found (${own.length} own strings checked)`);
process.exit(found ? 1 : 0);
