#!/usr/bin/env node
// Release package audit (docs/06 §6, docs/12 §3). Reads the built store package itself, never the repo's build inputs.
//
//   node tools/release/audit.mjs [--placeholder] <file.aab | file.apk | file.ipa | app.xcarchive | App.app>
//
// --placeholder: the empty package that opens a new game's Google Play entry (docs/16 section 4). It may hold no level files yet, so 1. is
// left out; everything else is checked. Never for a package players get.
//
// Checks, each printed as ✓ / ✗ / !:
//   1. level files in the package = game.json onlineLevels.bundled (10), listed by name
//   2. packaged config/platform: storeRelease true; testMode, testCheats and testOpen off; real AdMob units (not Google's
//      sample ca-app-pub-3940256099942544), and config/game_ui playtest false; with interstitials or banners the packaged
//      economy sells Remove Ads (a product with noAds: true; game.json optOut.iap gives the reason for none).
//      The engine splash (src/settings*.json) is the studio's picture, not the engine's own logo (studio/README.md)
//   3. no Google sample ad id anywhere in the game data or the manifest / Info.plist (the release config has
//      no ads.test block; game.json's ads.test never ships). Hits inside SDK code (dex, .so, frameworks)
//      are listed as warnings
//   4. no previous identity: the scaffold's com.example placeholder and every string in game.json
//      release.forbiddenIds (a reskin lists the source game's package ids, code name, publisher and AdMob / Play ids)
//      or in the list outside git that release.forbiddenIdsFile names (tools/release/forbidden.mjs; a missing list fails)
//   5. Android: package name, versionCode / versionName = game.json build / version, BILLING permission,
//      AdMob APPLICATION_ID = game.json android.admobAppId, no debuggable; AAB arm64 libraries 16 KB aligned
//   6. iOS: bundle id, CFBundleShortVersionString / CFBundleVersion, GADApplicationIdentifier =
//      game.json ios.admobAppId, NSUserTrackingUsageDescription present. Run tools/native/archive.mjs on
//      the .xcarchive as well: it checks signing, privacy manifests and every InfoPlist.strings
//
// "game.json" here is game.json with the build machine's game.local.json merged over it (tools/native/game.cjs).
//
// Tools: unzip everywhere. AAB: java + bundletool (BUNDLETOOL=<jar>, else ~/tools/bundletool.jar or the Gradle
// cache) and llvm-readelf from the NDK (ANDROID_NDK_HOME, else <sdk>/ndk/<newest>). APK: aapt2 from
// build-tools. iOS: plutil (Mac). A check whose tool is missing fails; it never passes silently.
// Exit code 1 when anything failed.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, lstatSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir, homedir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { comparable, forbidden, holds } from './forbidden.mjs';
import { splashCheck, switchProblems } from './package_config.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const game = createRequire(import.meta.url)('../native/game.cjs');
const GOOGLE_TEST = 'ca-app-pub-3940256099942544';

const PLACEHOLDER = process.argv.includes('--placeholder');
const input = process.argv.slice(2).find((a) => !a.startsWith('--'));
if (!input || !existsSync(input)) {
  console.error('Usage: node tools/release/audit.mjs [--placeholder] <file.aab | file.apk | file.ipa | app.xcarchive | App.app>');
  process.exit(2);
}

let failed = 0;
const ok = (m) => console.log(`✓ ${m}`);
const bad = (m) => { failed++; console.log(`✗ ${m}`); };
const warn = (m) => console.log(`! ${m}`);
const run = (cmd, args, opts = {}) => spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 28, ...opts });

// ---------------------------------------------------------------- unpack

const kind = input.endsWith('.aab') ? 'aab' : input.endsWith('.apk') ? 'apk' : input.endsWith('.ipa') ? 'ipa'
  : input.replace(/\/$/, '').endsWith('.xcarchive') ? 'xcarchive' : input.replace(/\/$/, '').endsWith('.app') ? 'app' : '';
if (!kind) { console.error(`Unknown package type: ${input}`); process.exit(2); }
const platform = kind === 'aab' || kind === 'apk' ? 'android' : 'ios';

let tmp = '';
let root;
if (kind === 'aab' || kind === 'apk' || kind === 'ipa') {
  tmp = mkdtempSync(join(tmpdir(), 'audit-'));
  const r = run('unzip', ['-q', '-o', input, '-d', tmp]);
  if (r.status !== 0) { console.error(`unzip failed: ${r.stderr}`); process.exit(2); }
  root = tmp;
} else root = input.replace(/\/$/, '');
process.on('exit', () => { if (tmp) rmSync(tmp, { recursive: true, force: true }); });

function files(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = lstatSync(p);
    if (st.isSymbolicLink()) continue;
    if (st.isDirectory()) out.push(...files(p));
    else out.push(p);
  }
  return out.sort();
}

let appDir = root;
if (kind === 'ipa') {
  const payload = join(root, 'Payload');
  const app = existsSync(payload) ? readdirSync(payload).find((n) => n.endsWith('.app')) : undefined;
  if (!app) { console.error('No Payload/*.app in the IPA'); process.exit(2); }
  appDir = join(payload, app);
} else if (kind === 'xcarchive') {
  const apps = join(root, 'Products/Applications');
  const app = existsSync(apps) ? readdirSync(apps).find((n) => n.endsWith('.app')) : undefined;
  if (!app) { console.error('No Products/Applications/*.app in the archive'); process.exit(2); }
  appDir = join(apps, app);
}
const all = files(appDir);
const rel = (p) => relative(appDir, p);
console.log(`· ${kind.toUpperCase()} ${basename(input)}: ${all.length} files`);

// Game data: what Cocos built from client/assets (AAB base/assets/, APK assets/, iOS <App>.app/data/)
const isGameData = (p) => /(^|\/)(base\/)?assets\//.test(rel(p)) || /^data\//.test(rel(p));
const gameJson = all.filter((p) => p.endsWith('.json') && isGameData(p));

// ---------------------------------------------------------------- 1. level files

const want = Number(game.onlineLevels?.bundled ?? 0);
const levelPaths = new Set();
let bundleConfigs = 0;
for (const p of gameJson) {
  if (!/\/resources\/(cc\.)?config(\.[0-9a-f]+)?\.json$/.test(p)) continue;
  bundleConfigs++;
  const c = JSON.parse(readFileSync(p, 'utf8'));
  for (const v of Object.values(c.paths ?? {})) {
    const path = Array.isArray(v) ? v[0] : v;
    if (typeof path === 'string' && /^config\/levels\/level_\d+$/.test(path)) levelPaths.add(path);
  }
}
const levels = [...levelPaths].sort().map((p) => p.split('/').pop());
if (PLACEHOLDER) warn(`--placeholder: ${levels.length} level files in the package, not checked. For internal testing only`);
else if (!bundleConfigs) bad('no resources bundle config (assets/resources/config*.json) found: cannot count level files');
else if (!want) warn('game.json onlineLevels.bundled is not set: level-file count not checked');
else if (levels.length !== want) bad(`${levels.length} level files in the package, expected ${want}: ${levels.join(' ')}`);
else ok(`${levels.length} level files: ${levels.join(' ')}`);

// ---------------------------------------------------------------- 2. packaged runtime config

function findWithKey(key) {
  const out = [];
  const walk = (v) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') {
      if (Object.hasOwn(v, key)) out.push(v);
      Object.values(v).forEach(walk);
    }
  };
  for (const p of gameJson) {
    const text = readFileSync(p, 'utf8');
    if (text.includes(`"${key}"`)) { try { walk(JSON.parse(text)); } catch { /* not JSON data */ } }
  }
  return out;
}
const platformCfg = findWithKey('adsEnabled');
const uiCfg = findWithKey('playtest');
if (!platformCfg.length) bad('config/platform not found in the package');
for (const c of platformCfg) {
  const on = switchProblems(c);
  on.length ? on.forEach(bad) : ok('config/platform is a store release: test mode, cheats, level lab and the switch that opens every level are off');
  c.version === game.version ? ok(`config/platform version ${c.version}`) : bad(`config/platform version ${c.version}, game.json ${game.version}`);
  if (c.adsEnabled) {
    const before = failed;
    for (const k of ['rewarded', 'interstitial', 'banner']) {
      const unit = String(c.ads?.[platform]?.[k] ?? '');
      const expect = String(game.ads?.[platform]?.[k] ?? '');
      if (!unit || unit.startsWith(GOOGLE_TEST)) bad(`ads.${platform}.${k} ${unit ? 'is a Google sample unit' : 'is empty'}`);
      else if (unit !== expect) bad(`ads.${platform}.${k} ${unit}, game.json has ${expect}`);
    }
    if (c.ads?.test) bad('config/platform carries an ads.test block');
    const shops = findWithKey('iap').filter((e) => Array.isArray(e.iap?.products));
    const removeAds = shops.flatMap((e) => e.iap.products).filter((p) => p.noAds === true).map((p) => p.id);
    const forced = ['interstitial', 'banner'].filter((k) => c.ads?.[platform]?.[k]);
    if (forced.length && !removeAds.length) {
      const why = String(game.optOut?.iap ?? '').trim();
      const line = `${forced.join(' and ')} ads, but no product with noAds in ${shops.length ? 'iap.products' : 'the package (no economy config found)'}: nobody can buy Remove Ads`;
      why ? warn(`${line} (optOut.iap: ${why})`) : bad(line);
    } else if (forced.length) ok(`Remove Ads is sold: ${removeAds.join(', ')}`);
    if (failed === before) ok(`AdMob units ${platform}: ${['rewarded', 'interstitial', 'banner'].map((k) => c.ads?.[platform]?.[k]).join(', ')}`);
  } else warn('config/platform adsEnabled is false: this package shows no ads');
}
const settings = all.filter((p) => /(^|\/)src\/settings(\.[0-9a-f]+)?\.json$/.test(rel(p)));
const ourLogo = readFileSync(join(ROOT, 'client/settings/splash-logo.png'));
if (!settings.length) bad('src/settings*.json not found in the package: engine splash not checked');
for (const p of settings) {
  const { level, text } = splashCheck(JSON.parse(readFileSync(p, 'utf8')), platform, ourLogo);
  ({ ok, warn, bad })[level](text);
}
if (!uiCfg.length) bad('config/game_ui (playtest) not found in the package');
else if (uiCfg.some((c) => c.playtest !== false)) bad('config/game_ui playtest is on');
else ok('config/game_ui playtest = false');

// ---------------------------------------------------------------- 3 + 4. string scans

const testHits = [];
const oldHits = new Map();
const { list: oldIds, outside, problem: listProblem } = forbidden(game);
if (listProblem) bad(listProblem);
const needles = oldIds.map((s) => ({ ...s, bytes: comparable(s.text) }));
for (const p of all) {
  const buf = readFileSync(p);
  if (buf.includes(GOOGLE_TEST)) testHits.push(p);
  const low = comparable(buf);
  for (const n of needles) if (holds(low, n.bytes, game)) (oldHits.get(n.label) ?? oldHits.set(n.label, []).get(n.label)).push(rel(p));
}
const testInData = testHits.filter((p) => isGameData(p) || /AndroidManifest|Info\.plist$/.test(p));
const testInCode = testHits.filter((p) => !testInData.includes(p));
if (testInData.length) bad(`Google sample ad id ${GOOGLE_TEST} in game data / manifest: ${testInData.map(rel).join(', ')}`);
else ok('no Google sample ad id in game data, manifest or Info.plist');
if (testInCode.length) warn(`Google sample ad id inside SDK code (expected for the Ads SDK, check it is not ours): ${testInCode.map(rel).join(', ')}`);
if (oldHits.size) for (const [n, ps] of oldHits) bad(`previous publisher string ${n} in: ${ps.slice(0, 8).join(', ')}${ps.length > 8 ? ` (+${ps.length - 8})` : ''}`);
else if (!listProblem) ok(`no previous identity (${oldIds.slice(0, oldIds.length - outside).map((s) => s.label).join(', ')}${outside ? `, ${outside} strings of ${game.release.forbiddenIdsFile}` : ''})`);

// ---------------------------------------------------------------- 5. Android manifest, 16 KB

function androidSdk() {
  for (const c of [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, join(homedir(), 'Library/Android/sdk'), join(homedir(), 'Android/Sdk')]) {
    if (c && existsSync(join(c, 'platforms'))) return c;
  }
  if (existsSync('/Volumes')) for (const v of readdirSync('/Volumes')) if (existsSync(`/Volumes/${v}/Android/sdk/platforms`)) return `/Volumes/${v}/Android/sdk`;
  return '';
}
const newest = (dir) => (existsSync(dir) ? readdirSync(dir).sort().reverse().map((n) => join(dir, n)) : []);

function findJava() {
  for (const c of [process.env.JAVA_HOME && join(process.env.JAVA_HOME, 'bin/java'),
    '/Applications/Android Studio.app/Contents/jbr/Contents/Home/bin/java']) if (c && existsSync(c)) return c;
  const r = run('java', ['-version']);
  return r.status === 0 ? 'java' : '';
}
function findBundletool() {
  if (process.env.BUNDLETOOL && existsSync(process.env.BUNDLETOOL)) return process.env.BUNDLETOOL;
  if (existsSync(join(homedir(), 'tools/bundletool.jar'))) return join(homedir(), 'tools/bundletool.jar');
  const caches = [join(homedir(), '.gradle/caches/modules-2/files-2.1/com.android.tools.build/bundletool')];
  if (existsSync('/Volumes')) for (const v of readdirSync('/Volumes')) caches.push(`/Volumes/${v}/Android/gradle/caches/modules-2/files-2.1/com.android.tools.build/bundletool`);
  for (const c of caches) for (const ver of newest(c)) for (const h of newest(ver)) {
    const jar = readdirSync(h).find((n) => /^bundletool-[\d.]+\.jar$/.test(n));
    if (jar) return join(h, jar);
  }
  return '';
}

/** { pkg, code, name, text }: text is the whole manifest dump, searched for the permission, the AdMob id and debuggable */
function androidManifest() {
  if (kind === 'aab') {
    const java = findJava();
    const jar = findBundletool();
    if (!java || !jar) { bad(`cannot read the AAB manifest: ${!java ? 'java' : 'bundletool (set BUNDLETOOL=<jar>)'} not found`); return null; }
    const r = run(java, ['-jar', jar, 'dump', 'manifest', '--bundle', input]);
    if (r.status !== 0) { bad(`bundletool dump manifest failed: ${r.stderr.trim().split('\n')[0]}`); return null; }
    const m = r.stdout;
    const attr = (name) => new RegExp(`${name}="([^"]*)"`).exec(m)?.[1];
    return { pkg: attr('package'), code: attr('android:versionCode'), name: attr('android:versionName'), text: m };
  }
  const sdk = androidSdk();
  const aapt2 = newest(join(sdk, 'build-tools')).map((d) => join(d, 'aapt2')).find(existsSync);
  if (!aapt2) { bad('cannot read the APK manifest: aapt2 not found in <sdk>/build-tools'); return null; }
  const badging = run(aapt2, ['dump', 'badging', input]);
  const tree = run(aapt2, ['dump', 'xmltree', '--file', 'AndroidManifest.xml', input]);
  if (badging.status !== 0 || tree.status !== 0) { bad(`aapt2 dump failed: ${(badging.stderr || tree.stderr).trim().split('\n')[0]}`); return null; }
  const head = /^package: (.*)$/m.exec(badging.stdout)?.[1] ?? '';
  const field = (k) => new RegExp(`${k}='([^']*)'`).exec(head)?.[1];
  return { pkg: field('name'), code: field('versionCode'), name: field('versionName'), text: `${badging.stdout}\n${tree.stdout}` };
}

function checkAndroid() {
  const man = androidManifest();
  if (man) {
    const { pkg, code, name, text: m } = man;
    pkg === game.android.packageName ? ok(`package ${pkg}`) : bad(`package ${pkg}, game.json ${game.android.packageName}`);
    String(code) === String(game.build) ? ok(`versionCode ${code}`) : bad(`versionCode ${code}, game.json build ${game.build}`);
    name === game.version ? ok(`versionName ${name}`) : bad(`versionName ${name}, game.json version ${game.version}`);
    m.includes('com.android.vending.BILLING') ? ok('BILLING permission present') : bad('no com.android.vending.BILLING permission (in-app purchases)');
    const appIds = [...new Set(m.match(/ca-app-pub-\d{16}~\d+/g) ?? [])];
    if (!appIds.length) bad('no AdMob APPLICATION_ID in the manifest');
    else if (appIds.some((a) => a.startsWith(GOOGLE_TEST))) bad(`AdMob APPLICATION_ID is Google's sample app (${appIds.join(', ')})`);
    else appIds.length === 1 && appIds[0] === game.android.admobAppId ? ok(`AdMob APPLICATION_ID ${appIds[0]}`) : bad(`AdMob APPLICATION_ID ${appIds.join(', ')}, game.json ${game.android.admobAppId}`);
    /android:debuggable="true"|debuggable\(0x[0-9a-f]+\)=\(type 0x12\)0xffffffff|application-debuggable/.test(m) ? bad('the package is debuggable') : ok('not debuggable');
  }

  if (kind !== 'aab') { warn('16 KB alignment is checked on the AAB only (Play builds the APKs from it)'); return; }
  const sdk = androidSdk();
  const ndk = process.env.ANDROID_NDK_HOME || newest(join(sdk, 'ndk'))[0] || '';
  const readelf = newest(join(ndk, 'toolchains/llvm/prebuilt')).map((d) => join(d, 'bin/llvm-readelf')).find(existsSync);
  if (!readelf) { bad(`llvm-readelf not found (NDK ${ndk || 'missing'}): cannot check 16 KB pages`); return; }
  const libs = all.filter((p) => /\/lib\/arm64-v8a\/[^/]+\.so$/.test(p));
  if (!libs.length) { bad('no arm64-v8a native libraries in the AAB: cannot check 16 KB pages'); return; }
  let misaligned = 0;
  for (const so of libs) {
    const r = run(readelf, ['-lW', so]);
    const aligns = r.status === 0 ? r.stdout.split('\n').filter((l) => /^\s*LOAD\s/.test(l)).map((l) => l.trim().split(/\s+/).pop()) : [];
    if (!aligns.length) { bad(`${basename(so)}: readelf found no LOAD segments`); misaligned++; }
    else if (aligns.some((a) => !/^0x(4000|8000|10000)$/.test(a))) { bad(`${basename(so)} not 16 KB aligned (${[...new Set(aligns)].join(' ')})`); misaligned++; }
  }
  if (!misaligned) ok(`16 KB pages: all ${libs.length} arm64 libraries aligned`);
}

// ---------------------------------------------------------------- 6. iOS Info.plist

function checkIos() {
  const plistPath = join(appDir, 'Info.plist');
  const r = run('plutil', ['-convert', 'json', '-o', '-', plistPath]);
  if (r.status !== 0) { bad(`cannot read Info.plist (plutil${r.error ? ' missing: run this on the Mac' : ` failed: ${r.stderr.trim()}`})`); return; }
  const info = JSON.parse(r.stdout);
  info.CFBundleIdentifier === game.ios.bundleId ? ok(`bundle id ${info.CFBundleIdentifier}`) : bad(`bundle id ${info.CFBundleIdentifier}, game.json ${game.ios.bundleId}`);
  info.CFBundleShortVersionString === game.version ? ok(`CFBundleShortVersionString ${game.version}`) : bad(`CFBundleShortVersionString ${info.CFBundleShortVersionString}, game.json ${game.version}`);
  // Each system counts its builds for itself (docs/06 §4)
  const build = String(game.ios.build ?? game.build);
  String(info.CFBundleVersion) === build ? ok(`CFBundleVersion ${build}`) : bad(`CFBundleVersion ${info.CFBundleVersion}, game.json ios.build ${build}`);
  const gad = String(info.GADApplicationIdentifier ?? '');
  if (!gad) bad('no GADApplicationIdentifier');
  else if (gad.startsWith(GOOGLE_TEST)) bad(`GADApplicationIdentifier is Google's sample app ${gad}`);
  else gad === game.ios.admobAppId ? ok(`GADApplicationIdentifier ${gad}`) : bad(`GADApplicationIdentifier ${gad}, game.json ${game.ios.admobAppId}`);
  const att = String(info.NSUserTrackingUsageDescription ?? '');
  /^\s*(undefined|null)?\s*$/i.test(att) ? bad('NSUserTrackingUsageDescription missing or empty') : ok('NSUserTrackingUsageDescription present');
  if (kind === 'xcarchive') {
    const a = run('node', [join(ROOT, 'tools/native/archive.mjs'), input]);
    a.status === 0 ? ok('tools/native/archive.mjs passed (signing, privacy manifests, InfoPlist.strings, SDKs)') : bad(`tools/native/archive.mjs: ${(a.stderr || a.stdout).trim()}`);
  } else warn('run tools/native/archive.mjs on the .xcarchive too (signing, privacy manifests, per-language InfoPlist.strings)');
}

platform === 'android' ? checkAndroid() : checkIos();

console.log(failed ? `\n✗ ${failed} problem(s): do not upload this package` : PLACEHOLDER ? '\n✓ placeholder audit passed: internal testing only, its level files were not checked' : '\n✓ release package audit passed');
process.exitCode = failed ? 1 : 0;
