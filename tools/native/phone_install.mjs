#!/usr/bin/env node
// Puts the signed test app on the owner's iPhone: ./run.sh phone-install (on the Mac). Building never installs: ./package.sh 2 -> 5 only
// builds and signs. On 2026-12-24 at 17:49 a build put itself on the phone, because an iPhone happened to answer, while the owner used it.
//
//   ./run.sh phone-install                 install over the app that is there; the save is copied before and after and compared
//   ./run.sh phone-install --open          and start it afterwards (default: the owner opens it)
//   ./run.sh phone-install --first         the game was never opened on this phone: there is no save to copy
//   ./run.sh phone-install --backup        only copy the save off the phone and say what is in it
//   ... --app=<path to .app>               another signed app than the one of the last build
//
// One session at a time: the lock /tmp/owner-iphone.lock is taken for the few seconds this runs and given back at the end, also after a fault.
// The app stays the same one (same bundle id, never uninstalled). Copies of the save lie in ~/.local/state/phone-saves/<code name>/<time>/.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const LOCK = '/tmp/owner-iphone.lock';
/** Cocos keeps localStorage in this SQLite file, table data(key, value) */
const STORE = ['jsb.sqlite', 'jsb.sqlite-wal', 'jsb.sqlite-shm'];

/** Keys whose value differs or is missing on one side; [] = the save is untouched */
export function saveDiff(before, after) {
  const [a, b] = [before, after].map((rows) => new Map(rows.map((r) => [r.key, r.value])));
  return [...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k) !== b.get(k)).sort();
}

const object = (text) => { try { const v = JSON.parse(text); return v && typeof v === 'object' ? v : null; } catch { return null; } };

/** A migrated object may have defaults in newly introduced fields, but existing values must be preserved. */
function keepsFields(before, after) {
  if (before && typeof before === 'object' && !Array.isArray(before) && after && typeof after === 'object' && !Array.isArray(after)) {
    return Object.keys(before).every((key) => Object.hasOwn(after, key) && keepsFields(before[key], after[key]));
  }
  return isDeepStrictEqual(before, after);
}

/** At the same timestamp only the unfinished round, playing marker, launch count and added migration defaults may differ. */
function sameStampProgress(before, after) {
  const { round: _round, playing: _playing, opens, ...kept } = before;
  const { round: _nextRound, playing: _nextPlaying, opens: nextOpens, ...next } = after;
  if (opens !== undefined && (!Number.isSafeInteger(nextOpens) || nextOpens < opens)) return false;
  return keepsFields(kept, next);
}

/** Best combo, best stars of each level and unlocked achievements never decrease during play (Cloud.mergeRecords).
 * Missing old fields and repaired numeric strings are allowed, just as PlayerData.load allows them.
 */
function keepsRecords(before, after) {
  const combo = (v) => typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  const oldCombo = combo(before.bestCombo);
  const newCombo = combo(after.bestCombo);
  if (Number.isFinite(oldCombo) && oldCombo > 0 && (!Number.isFinite(newCombo) || newCombo < oldCombo)) return false;
  const stars = (line, index) => typeof line === 'string' && /^[1-3]$/.test(line[index] ?? '') ? Number(line[index]) : 0;
  if (typeof before.starLine === 'string') {
    for (let i = 0; i < before.starLine.length; i++) if (stars(after.starLine, i) < stars(before.starLine, i)) return false;
  }
  const oldIds = before.home?.achieved;
  const newIds = after.home?.achieved;
  if (Array.isArray(oldIds) && oldIds.some((id) => typeof id === 'string' && (!Array.isArray(newIds) || !newIds.includes(id)))) return false;
  return true;
}

/**
 * The save differs because the game was played on while it was installed: no key is gone, every save that changed is as far or further
 * (core/meta/save.ts: level, savedAt, purchases). Nothing is lost then
 */
export function playedOn(before, after) {
  const b = new Map(after.map((r) => [r.key, r.value]));
  let saves = 0;
  for (const { key, value } of before) {
    if (b.get(key) === value) continue;
    if (!b.has(key)) return false;
    const [x, y] = [object(value), object(b.get(key))];
    if (typeof x?.level !== 'number') continue;
    if (typeof y?.level !== 'number' || y.level < x.level || (y.savedAt ?? 0) < (x.savedAt ?? 0)) return false;
    if ((x.noAds && !y.noAds) || (x.iapAll ?? []).some((id) => !(y.iapAll ?? []).includes(id))) return false;
    if ((x.savedAt ?? 0) === (y.savedAt ?? 0) && !sameStampProgress(x, y)) return false;
    if (!keepsRecords(x, y)) return false;
    saves++;
  }
  return saves > 0;
}

/** One line a person can check: the plain numbers of every stored object that looks like a save (it has a level or coins) */
export function saveSummary(rows) {
  const out = [];
  for (const { key, value } of rows) {
    const v = object(value);
    if (!v || !('level' in v || 'coins' in v)) continue;
    const nums = Object.entries(v).filter(([, x]) => typeof x === 'number' || typeof x === 'boolean').map(([k, x]) => `${k} ${x}`);
    out.push(`${key}: ${nums.slice(0, 12).join(', ')}`);
  }
  return out.join(' | ') || `${rows.length} keys, none of them a save`;
}

/** The iPhones of `devicectl list devices` that are paired and can be reached now. Xcode 27 lists the simulators of the Mac there too */
export function iphones(json) {
  return (json.result?.devices ?? [])
    .filter((d) => d.hardwareProperties?.deviceType === 'iPhone' && d.hardwareProperties.reality !== 'simulated' && d.connectionProperties?.pairingState === 'paired' && d.connectionProperties?.tunnelState !== 'unavailable')
    .map((d) => ({ udid: d.hardwareProperties.udid, name: d.deviceProperties?.name ?? 'iPhone' }));
}

function main() {
  const args = process.argv.slice(2);
  const known = /^--(open|first|backup|app=.+)$/;
  const odd = args.find((a) => !known.test(a));
  const stop = (m) => { throw new Error(m); };
  if (odd) stop(`unknown option ${odd} (see the top of tools/native/phone_install.mjs)`);
  const has = (o) => args.includes(`--${o}`);
  const game = createRequire(import.meta.url)('./game.cjs');
  const id = game.ios.bundleId;
  const run = (cmd, a) => spawnSync(cmd, a, { encoding: 'utf8', maxBuffer: 1 << 28 });
  const device = (...a) => run('xcrun', ['devicectl', 'device', ...a]);

  let app = '';
  if (!has('backup')) {
    const given = args.find((a) => a.startsWith('--app='))?.slice(6);
    const dirs = ['client/build/ios/proj/Release-iphoneos', 'client/build/ios/derived-phone/Build/Products/Release-iphoneos'].map((d) => join(ROOT, d)).filter(existsSync);
    const apps = given ? [resolve(given)] : dirs.flatMap((d) => readdirSync(d).filter((n) => n.endsWith('.app')).map((n) => join(d, n))).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
    app = apps[0] ?? '';
    if (!app || !existsSync(app)) stop('no signed app: ./package.sh 2 -> 5 builds it');
    const info = JSON.parse(run('plutil', ['-convert', 'json', '-o', '-', join(app, 'Info.plist')]).stdout || '{}');
    if (info.CFBundleIdentifier !== id) stop(`${app} is ${info.CFBundleIdentifier}, game.json says ${id}`);
    console.log(`· ${info.CFBundleDisplayName} ${info.CFBundleShortVersionString} (${info.CFBundleVersion}), built ${statSync(join(app, '_CodeSignature', 'CodeResources')).mtime.toLocaleString()}`);
    if (info.CFBundleShortVersionString !== game.version || info.CFBundleVersion !== String(game.ios.build ?? game.build)) stop(`this is an older build: game.json is at ${game.version} (${game.ios.build ?? game.build}). Build again: ./package.sh 2 -> 5`);
  }

  // 'wx': made only when nobody holds it, whether the other session made a file or a folder
  try {
    writeFileSync(LOCK, `${game.codeName} ${new Date().toISOString()}\n`, { flag: 'wx' });
  } catch {
    const st = statSync(LOCK);
    const who = st.isDirectory() ? 'another session' : readFileSync(LOCK, 'utf8').trim();
    stop(`the phone is taken: ${who}, for ${Math.round((Date.now() - st.mtimeMs) / 60000)} min (${LOCK}). Wait; after 20 min without a sign of life ask that session, then remove the lock`);
  }
  try {
    const list = join(mkdtempSync(join(tmpdir(), 'phone-')), 'devices.json');
    run('xcrun', ['devicectl', 'list', 'devices', '--json-output', list]);
    const found = existsSync(list) ? iphones(JSON.parse(readFileSync(list, 'utf8'))) : [];
    if (found.length !== 1) stop(found.length ? `${found.length} iPhones answer: ${found.map((d) => d.name).join(', ')}. Only one may be connected` : 'no iPhone answers: it must be unlocked, on a cable or in the same network, paired in Xcode -> Devices, Developer Mode on. Do not work around it, tell the owner');
    const { udid } = found[0];
    const keep = join(homedir(), '.local/state/phone-saves', game.codeName, new Date().toISOString().replace(/[:.]/g, '-'));
    /** Copies the store off the phone; null = nothing there */
    const take = (name) => {
      const dir = join(keep, name);
      mkdirSync(dir, { recursive: true });
      for (const f of STORE) device('copy', 'from', '--device', udid, '--domain-type', 'appDataContainer', '--domain-identifier', id, '--source', `Documents/${f}`, '--destination', join(dir, f));
      if (!existsSync(join(dir, STORE[0]))) return null;
      // Read a copy: opening the store merges the -wal file into it
      const work = mkdtempSync(join(tmpdir(), 'phone-save-'));
      for (const f of STORE) if (existsSync(join(dir, f))) writeFileSync(join(work, f), readFileSync(join(dir, f)));
      const r = run('sqlite3', ['-json', join(work, STORE[0]), 'select key, value from data']);
      rmSync(work, { recursive: true, force: true });
      if (r.status !== 0) stop(`the save was copied to ${dir} but cannot be read: ${r.stderr.trim()}`);
      return JSON.parse(r.stdout.trim() || '[]');
    };
    const before = take('before');
    if (before) console.log(`· before: ${saveSummary(before)}`);
    if (has('backup')) return before ? console.log(`✓ save copied to ${keep}`) : stop(`no save of ${id} could be copied`);
    if (!before && !has('first')) stop(`no save of ${id} could be copied, so nothing was installed. Never opened on this phone: --first. The store's own version: its save cannot be read from here, ask the owner before it is replaced`);
    const put = device('install', 'app', '--device', udid, app);
    if (put.status !== 0) stop(`not installed: ${(put.stderr || put.stdout).trim().split('\n').slice(-4).join(' ')}`);
    if (before) {
      const after = take('after');
      const changed = saveDiff(before, after ?? []);
      if (changed.length && playedOn(before, after ?? [])) console.log(`✓ installed. The game was played on meanwhile, nothing is lost: ${saveSummary(after)} (copies in ${keep})`);
      else if (changed.length) stop(`installed, but THE SAVE DIFFERS in ${changed.join(', ')}. Do not open the game. The copy from before: ${join(keep, 'before')} (back with devicectl device copy to)`);
      else console.log(`✓ installed, the save is the same (${before.length} keys; copy in ${keep})`);
    } else console.log('✓ installed (first time, no save)');
    if (has('open')) {
      const go = device('process', 'launch', '--device', udid, id);
      console.log(go.status === 0 ? '✓ started' : '· could not start it (the phone is locked?): tap the icon');
    }
  } finally {
    rmSync(LOCK, { force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (e) {
    console.error(`✗ ${e.message}`);
    process.exit(1);
  }
}
