#!/usr/bin/env node
// New-game checklist issue (CLAUDE.md hard rule 16, template .github/ISSUE_TEMPLATE/new-game.md). Called by ./run.sh:
//   ./run.sh setup-issue [--reskin]                 create the checklist issue in this repo (title carries game.json's English name);
//                                                   --reskin uses the shorter reskin list (.github/ISSUE_TEMPLATE/reskin.md, docs/16)
//   ./run.sh setup-tick <issue> <codes...>          tick these items (e.g. A1 A2 C3)
//   ./run.sh setup-tick <issue> <codes...> --na "<reason>"   item really not done: tick, strike through, record the reason
//   ./run.sh setup-left <issue>                     list the items still open (items under "## After launch" are not counted:
//                                                   they can only be done once the listing is public and never block submission;
//                                                   nor are items that start with "Optional:")
// Needs gh (GitHub CLI) installed and logged in; run it in the new game's repo, not the scaffold. Node built-ins only.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TEMPLATES = { new: join(ROOT, '.github', 'ISSUE_TEMPLATE', 'new-game.md'), reskin: join(ROOT, '.github', 'ISSUE_TEMPLATE', 'reskin.md') };
const gh = (args, input) => execFileSync('gh', args, { cwd: ROOT, encoding: 'utf8', input, stdio: [input ? 'pipe' : 'ignore', 'pipe', 'inherit'] }).trim();
const die = (m) => { console.error(m); process.exit(1); };

/** Split the template into frontmatter fields and body */
export function parseTemplate(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error('template has no frontmatter');
  const meta = Object.fromEntries(m[1].split('\n').map((l) => l.split(/:\s*/)).map(([k, ...v]) => [k, v.join(': ')]));
  return { meta, body: m[2].replace(/^\n+/, '') };
}

const ITEM = /^- \[( |x)\] (~~)?\*\*([A-Z]\d+)\*\*/;

/** Tick the items in codes; with na, strike them through and add the reason. Returns the new body and codes not found */
export function tick(body, codes, na) {
  const want = new Set(codes.map((c) => c.toUpperCase()));
  const found = new Set();
  const lines = body.split('\n').map((line) => {
    const m = line.match(ITEM);
    if (!m || !want.has(m[3])) return line;
    found.add(m[3]);
    if (!na) return line.replace('- [ ] ', '- [x] ');
    const text = line.replace(/^- \[( |x)\] /, '').replace(/^~~(.*?)~~ \(not done: .*\)$/, '$1');
    return `- [x] ~~${text}~~ (not done: ${na})`;
  });
  return { body: lines.join('\n'), missing: [...want].filter((c) => !found.has(c)) };
}

/** Open items (whole lines) before submission; the "## After launch" section and items that start with "Optional:" do not count */
export function left(body) {
  let after = false;
  return body.split('\n').filter((l) => {
    if (/^## /.test(l)) after = /^## After launch/i.test(l);
    return !after && /^- \[ \] \*\*[A-Z]\d+\*\*(?! Optional:)/.test(l);
  });
}

function readIssue(n) {
  return gh(['issue', 'view', String(n), '--json', 'body', '-q', '.body']);
}

function writeIssue(n, body) {
  const dir = mkdtempSync(join(tmpdir(), 'setup-issue-'));
  try {
    const f = join(dir, 'body.md');
    writeFileSync(f, body);
    gh(['issue', 'edit', String(n), '--body-file', f]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function gameName() {
  const raw = readFileSync(join(ROOT, 'game.json'), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  const g = JSON.parse(raw);
  return { name: g.name?.en ?? g.codeName, code: g.codeName };
}

function main(argv) {
  const [cmd, ...rest] = argv;
  if (cmd === 'create') {
    const reskin = rest.includes('--reskin');
    const { meta, body } = parseTemplate(readFileSync(reskin ? TEMPLATES.reskin : TEMPLATES.new, 'utf8'));
    const { name, code } = gameName();
    if (code === 'mygame') console.warn('note: game.json codeName is still mygame (item A1); creating the checklist anyway');
    const title = `${meta.title} (${name})`;
    const label = meta.labels || 'setup';
    let labelOk = true;
    try { gh(['label', 'create', label, '--color', '0E8A16', '--description', 'New game checklist', '--force']); } catch { labelOk = false; /* no permission to create labels: go without */ }
    const dir = mkdtempSync(join(tmpdir(), 'setup-issue-'));
    try {
      const f = join(dir, 'body.md');
      writeFileSync(f, body);
      const url = gh(['issue', 'create', '--title', title, '--body-file', f, ...(labelOk ? ['--label', label] : [])]);
      console.log(url);
      console.log(`${left(body).length} items. When one is done: ./run.sh setup-tick ${url.split('/').pop()} <code>`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    return;
  }
  if (cmd === 'tick') {
    const n = rest.shift();
    const i = rest.indexOf('--na');
    let na = '';
    if (i >= 0) { na = rest[i + 1] ?? ''; rest.splice(i, 2); if (!na) die('--na needs a reason'); }
    if (!n || !rest.length) die('usage: ./run.sh setup-tick <issue> <codes...> [--na "<reason>"]');
    const r = tick(readIssue(n), rest, na);
    if (r.missing.length) die(`no such codes in the checklist: ${r.missing.join(' ')} (issue not changed)`);
    writeIssue(n, r.body);
    const l = left(r.body);
    console.log(`ticked ${rest.join(' ')}${na ? ` (not done: ${na})` : ''}; ${l.length} left`);
    return;
  }
  if (cmd === 'left') {
    const n = rest[0];
    if (!n) die('usage: ./run.sh setup-left <issue>');
    const l = left(readIssue(n));
    console.log(l.length ? l.join('\n') : 'all done');
    console.log(`${l.length} left`);
    return;
  }
  die('usage: issue.mjs create [--reskin] | tick <issue> <codes...> [--na "<reason>"] | left <issue>');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main(process.argv.slice(2));
