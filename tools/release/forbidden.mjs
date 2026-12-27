// Strings of a previous identity that must never ship (docs/06 §6, docs/16): the scaffold's com.example, game.json
// `release.forbiddenIds`, and, for a reskin in a public repository, a list kept outside git: game.json
// `release.forbiddenIdsFile` names a file in ~/.config/littlejoy/ (or $FORBIDDEN_IDS_DIR). That file is JSON: any mix of
// lists and named groups of strings, keys that start with _ are notes. What it holds is never printed: a hit is reported by
// group and number, so a public log says where to look and not whom the game came from.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';

export const LIST_DIR = join(homedir(), '.config/littlejoy');

/** Every string of the list with the group it stands in */
function strings(v, group, out = []) {
  if (typeof v === 'string') { if (v.trim()) out.push({ text: v.trim(), group }); }
  else if (Array.isArray(v)) v.forEach((x) => strings(x, group, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (!k.startsWith('_')) strings(x, group ? `${group}.${k}` : k, out);
  return out;
}

/** What to search a package for: [{ text, label }]; problem = why the outside list could not be read ('' = fine or none named) */
export function forbidden(game, dir = process.env.FORBIDDEN_IDS_DIR || LIST_DIR) {
  const open = ['com.example', ...(game.release?.forbiddenIds ?? [])].filter((s) => typeof s === 'string' && s.trim()).map((s) => ({ text: s.trim(), label: `"${s.trim()}"` }));
  const file = String(game.release?.forbiddenIdsFile ?? '').trim();
  if (!file) return { list: open, outside: 0, problem: '' };
  const fail = (why) => ({ list: open, outside: 0, problem: `release.forbiddenIdsFile ${file}: ${why}` });
  if (basename(file) !== file) return fail('only a file name, the folder is fixed');
  let raw;
  try { raw = readFileSync(join(dir, file), 'utf8'); } catch { return fail('not on this machine; copy it there before auditing'); }
  let found;
  try { found = strings(JSON.parse(raw), ''); } catch { return fail('not valid JSON'); }
  if (!found.length) return fail('holds no strings');
  // a very short string would hit by chance in compiled code
  if (found.some((s) => s.text.length < 3)) return fail('a string shorter than three characters');
  return { list: [...open, ...found.map((s, i) => ({ text: s.text, label: `${file} ${s.group || 'list'} #${i + 1}` }))], outside: found.length, problem: '' };
}

/** Our own ids: a previous one may be the beginning of ours (`mygame` and `mygame2`), which is no find */
const ours = (game) => [game.codeName, game.ios?.bundleId, game.android?.packageName, game.ios?.iapPrefix, ...Object.values(game.name ?? {})].filter(Boolean).map((s) => comparable(String(s)));

/** Is the string in the file, other than as a part of one of our own ids? Both as `comparable` gives them */
export function holds(file, text, game) {
  if (!file.includes(text)) return false;
  const own = ours(game).filter((id) => id !== text && id.includes(text)).sort((a, b) => b.length - a.length);
  return own.reduce((rest, id) => rest.split(id).join('\0'), file).includes(text);
}

/** A string or a file as it is compared: its UTF-8 bytes, letters without case */
export const comparable = (v) => (typeof v === 'string' ? Buffer.from(v, 'utf8') : v).toString('latin1').toLowerCase();
