// For a repo that is public, or was once: look for private content in every tracked (or staged) file. Exit 1 on a find.
//   ./run.sh public-check
// Private strings of our own (real ids, machine names) are read from game.local.json `release.forbiddenIdsPrivate`, so the
// list itself is never published (docs/10 section 4). A pattern cannot know everything: still read the diff.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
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
const own = existsSync(local) ? (JSON.parse(readFileSync(local, 'utf8')).release?.forbiddenIdsPrivate ?? []) : [];
const FILES = ['game.local.json', 'google-services.json', 'GoogleService-Info.plist', '.env'];

const files = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\0').filter(Boolean);
let found = 0;
const report = (file, line, what, text) => {
  found++;
  console.log(`✗ ${file}${line ? `:${line}` : ''}  ${what}${text ? `: ${text}` : ''}`);
};
for (const file of files) {
  if (FILES.includes(file.split('/').pop()) || /\.(?:jks|keystore|p8|p12|pem|mobileprovision)$/.test(file)) report(file, 0, 'file must stay untracked');
  const path = join(ROOT, file);
  if (!existsSync(path) || !statSync(path).isFile()) continue;
  const data = readFileSync(path);
  if (data.subarray(0, 8000).includes(0)) continue;
  data.toString('utf8').split('\n').forEach((line, i) => {
    for (const [what, re] of PATTERNS) {
      if (what === 'e-mail address' && /LICENSE/.test(file)) continue; // an author's address in a licence stays
      const m = re.exec(line);
      if (m) report(file, i + 1, what, m[0].slice(0, 60));
    }
    for (const id of own) if (id && line.includes(id)) report(file, i + 1, 'own private string');
  });
}
console.log(found ? `${found} finds in ${files.length} files` : `✓ ${files.length} files: nothing private found (${own.length} own strings checked)`);
process.exit(found ? 1 : 0);
