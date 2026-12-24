// iOS 归档自检（docs/06 第 4 节）：一律从归档里那个 App 本身读，不信构建前的配置、中间产物和归档记录。只在 Mac 上跑（要 plutil、codesign）。
//
//   node tools/native/archive.mjs <app.xcarchive> [--privacy <文件>]
//
// 查：Bundle ID、版本、构建号、Team 和 game.json 一致；编包的 Xcode、iOS SDK 不低于苹果的上传门槛；每种语言的 InfoPlist.strings 有应用名和跟踪授权说明（不能空、undefined、null）；
// 隐私清单；开了的 AdMob、Firebase、iCloud 真在包里；打进去的游戏配置是上架配置（不是试玩包、不是测试广告位）。
// 过了：按 key=value 打到标准输出（package.sh 记进 release/archive.txt，上传前重读一遍比）；--privacy 把包里所有隐私清单汇总成一份。
// 不过：问题打到标准错误，退出码 1。GAME_ALLOW_INCOMPLETE=1（只打出来自己验证、不传商店）时「不是上架配置」的几项只提醒
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, readdirSync, readlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { splashCheck, switchProblems } from '../release/package_config.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const GOOGLE_TEST = 'ca-app-pub-3940256099942544';

const args = process.argv.slice(2);
const archive = args[0];
const privacyOut = args.includes('--privacy') ? args[args.indexOf('--privacy') + 1] : '';

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

if (!archive || !existsSync(archive)) fail(`归档不存在：${archive ?? '（没给路径）'}`);
const apps = join(archive, 'Products/Applications');
const appName = existsSync(apps) ? readdirSync(apps).find((n) => n.endsWith('.app')) : undefined;
if (!appName) fail(`归档里没找到 App（${apps}/）`);
const app = join(apps, appName);

const game = createRequire(import.meta.url)('./game.cjs');
/** 缺了、错了的：这样的包传上去会出事 */
const problems = [];
/** 不是上架配置（试玩、测试广告位）：只打出来自己验证时放行 */
const incomplete = [];

const plist = (path) => JSON.parse(execFileSync('plutil', ['-convert', 'json', '-o', '-', path], { encoding: 'utf8', maxBuffer: 1 << 26 }));
const blank = (v) => typeof v !== 'string' || /^\s*(undefined|null)?\s*$/i.test(v);

/** App 里的所有文件（相对路径，排好序）；符号链接不跟进去 */
function files(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (lstatSync(p).isDirectory()) out.push(...files(p));
    else out.push(p);
  }
  return out.sort();
}
const all = files(app);

// ---------------------------------------------------------------- 身份

const info = plist(join(app, 'Info.plist'));
const signing = spawnSync('codesign', ['-dv', app], { encoding: 'utf8' });
const team = /^TeamIdentifier=(.+)$/m.exec(`${signing.stdout ?? ''}\n${signing.stderr ?? ''}`)?.[1]?.trim() ?? '';
const expect = [
  ['Bundle ID', info.CFBundleIdentifier, game.ios.bundleId],
  ['版本', info.CFBundleShortVersionString, game.version],
  ['构建号', info.CFBundleVersion, String(game.ios.build ?? game.build)],
  ['签名的 Team', team, game.ios.team],
];
for (const [what, have, want] of expect) if (have !== want) problems.push(`${what}：包里是 ${have || '（没有）'}，game.json 是 ${want}`);

// 苹果的上传门槛（2026-04-28 起）：Xcode 26、iOS 26 SDK 或更新（https://developer.apple.com/support/upcoming-requirements/）。
// 说的是编包用的 SDK，不是最低系统版本。读归档里 App 自己记的 DTSDKName（iphoneos26.0）和 DTXcode（2600 = Xcode 26.0）：
// 缺了或低了就不放行（GAME_ALLOW_INCOMPLETE 也不放：这样的包传上去直接被退）。苹果再抬门槛时改这两个数
const MIN_IOS_SDK = 26;
const MIN_XCODE = 26;
const sdkMajor = Number(/^iphoneos(\d+)/.exec(String(info.DTSDKName ?? ''))?.[1] ?? 0);
const xcodeMajor = Math.floor(Number(/^\d+$/.test(String(info.DTXcode ?? '')) ? info.DTXcode : 0) / 100);
if (sdkMajor < MIN_IOS_SDK) problems.push(`编包的 SDK：包里是 ${info.DTSDKName || '（没记）'}，苹果要 iOS ${MIN_IOS_SDK} SDK 或更新`);
if (xcodeMajor < MIN_XCODE) problems.push(`编包的 Xcode：包里是 ${info.DTXcode || '（没记）'}，苹果要 Xcode ${MIN_XCODE} 或更新`);

// ---------------------------------------------------------------- 语言

const ads = game.ads?.enabled === true;
const locales = Array.isArray(info.CFBundleLocalizations) ? info.CFBundleLocalizations : [];
if (locales.length !== game.languages.app.length) problems.push(`语言：包里的 Info.plist 列了 ${locales.length} 种，game.json 的 languages.app 是 ${game.languages.app.length} 种`);
for (const loc of ['Base', ...locales]) {
  const path = join(app, `${loc}.lproj/InfoPlist.strings`);
  if (!existsSync(path)) {
    problems.push(`缺 ${loc}.lproj/InfoPlist.strings`);
    continue;
  }
  const s = plist(path);
  if (blank(s.CFBundleDisplayName)) problems.push(`${loc}.lproj：应用名是空的或 undefined`);
  if (ads && blank(s.NSUserTrackingUsageDescription)) problems.push(`${loc}.lproj：跟踪授权说明是空的或 undefined`);
}

// ---------------------------------------------------------------- 隐私清单、SDK、权限

const manifests = all.filter((p) => p.endsWith('.xcprivacy'));
if (!existsSync(join(app, 'PrivacyInfo.xcprivacy'))) problems.push('缺 PrivacyInfo.xcprivacy');
if (ads) {
  if (info.GADApplicationIdentifier !== game.ios.admobAppId) problems.push(`AdMob 应用 ID：包里是 ${info.GADApplicationIdentifier || '（没有）'}，game.json 是 ${game.ios.admobAppId}`);
  if (blank(info.NSUserTrackingUsageDescription)) problems.push('Info.plist 缺跟踪授权说明');
  for (const fw of ['GoogleMobileAds', 'UserMessagingPlatform']) {
    if (!existsSync(join(app, `${fw}_Privacy.bundle/PrivacyInfo.xcprivacy`))) problems.push(`缺 ${fw} 的隐私清单（${fw}_Privacy.bundle）`);
  }
}
const firebase = game.firebase?.enabled === true;
if (firebase) {
  const path = join(app, 'GoogleService-Info.plist');
  if (!existsSync(path)) problems.push('开着 Firebase，包里缺 GoogleService-Info.plist（启动就崩）');
  else if (plist(path).BUNDLE_ID !== info.CFBundleIdentifier) problems.push(`GoogleService-Info.plist 是别的应用的（${plist(path).BUNDLE_ID}）`);
  if (!manifests.some((p) => /Firebase\w*_Privacy\.bundle/.test(p))) problems.push('开着 Firebase，包里没有它的隐私清单（*_Privacy.bundle）');
  if (info.FIREBASE_ANALYTICS_COLLECTION_ENABLED !== true) incomplete.push('统计没开（FIREBASE_ANALYTICS_COLLECTION_ENABLED 不是 true）');
}
if (game.ios.cloudSave === true) {
  const rights = spawnSync('codesign', ['-d', '--entitlements', '-', '--xml', app], { encoding: 'utf8' }).stdout ?? '';
  if (!rights.includes('com.apple.developer.ubiquity-kvstore-identifier')) problems.push('开着 iCloud 云存档，签名的权限里没有它');
}
// 排行榜和成就：填了 Game Center 的榜，签名的权限里要有 Game Center（没有的话登录、读榜全部失败）
if (['level', 'week'].every((b) => String(game.ios.gameCenter?.leaderboards?.[b] ?? '').trim() !== '')) {
  const rights = spawnSync('codesign', ['-d', '--entitlements', '-', '--xml', app], { encoding: 'utf8' }).stdout ?? '';
  if (!rights.includes('com.apple.developer.game-center')) problems.push('填了 Game Center 的排行榜，签名的权限里没有 Game Center');
}

// ---------------------------------------------------------------- 打进去的游戏配置

/** 在 Cocos 编出来的 JSON（可能几份并在一个文件里）里找带这个键的对象 */
function find(key) {
  const out = [];
  const walk = (v) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') {
      if (Object.hasOwn(v, key)) out.push(v);
      Object.values(v).forEach(walk);
    }
  };
  for (const p of all) {
    if (!p.endsWith('.json')) continue;
    const text = readFileSync(p, 'utf8');
    if (text.includes(`"${key}"`)) walk(JSON.parse(text));
  }
  return out;
}
const platform = find('adsEnabled');
const ui = find('playtest');
if (platform.length === 0) problems.push('包里找不到 config/platform（打进去的资源不全，或 Cocos 换了格式）');
if (ui.length === 0) problems.push('包里找不到 config/game_ui 的 playtest（打进去的资源不全，或 Cocos 换了格式）');
for (const c of platform) {
  incomplete.push(...switchProblems(c));
  if (ads) {
    for (const k of ['rewarded', 'interstitial', 'banner']) {
      const unit = String(c.ads?.ios?.[k] ?? '');
      if (!unit || unit.startsWith(GOOGLE_TEST)) incomplete.push(`广告位 ${k} ${unit ? '是 Google 的测试广告位' : '是空的'}`);
    }
  }
}
if (ui.some((c) => c.playtest !== false)) incomplete.push('试玩开关开着（config/game_ui 的 playtest：金币加满、所有关能点开）');

// Engine splash: our picture, not the engine's logo (studio/README.md)
const settings = all.filter((p) => /\/src\/settings(\.[0-9a-f]+)?\.json$/.test(p));
if (!settings.length) problems.push('src/settings*.json not found in the package: engine splash not checked');
for (const p of settings) {
  const { level, text } = splashCheck(JSON.parse(readFileSync(p, 'utf8')), 'ios', readFileSync(join(ROOT, 'client/settings/splash-logo.png')));
  if (level === 'bad') problems.push(text);
  else if (level === 'warn') console.error(`! ${text}`);
}

// ---------------------------------------------------------------- symbols

// Without the dSYM of this very build Apple's and Firebase's crash reports show addresses only (package.sh IOS_SYMBOLS). A warning:
// it does not keep the build out of the store
const uuids = (path) => (spawnSync('dwarfdump', ['--uuid', path], { encoding: 'utf8' }).stdout ?? '').match(/[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}/g) ?? [];
const dsyms = existsSync(join(archive, 'dSYMs')) ? readdirSync(join(archive, 'dSYMs')).flatMap((n) => uuids(join(archive, 'dSYMs', n))) : [];
const wanted = uuids(join(app, info.CFBundleExecutable));
if (wanted.length === 0 || wanted.some((u) => !dsyms.includes(u))) {
  console.error(`! No dSYM of this app in the archive (app ${wanted.join(' ') || 'without a UUID'}, dSYMs ${dsyms.join(' ') || 'none'}): crash reports will be unreadable`);
}

// ---------------------------------------------------------------- 结果

if (incomplete.length && process.env.GAME_ALLOW_INCOMPLETE === '1') console.error(`! 这个包只能自己验证，不要传商店：\n  ${incomplete.join('\n  ')}`);
else problems.push(...incomplete);
if (problems.length) fail(`归档里的 App 有问题（${app}）：\n  ${problems.join('\n  ')}`);

/** 整个 App 的指纹：每个文件的路径和内容。上传前重算，和打包时记的对不上说明归档换过、改过 */
const hash = createHash('sha256');
for (const p of all) {
  const body = lstatSync(p).isSymbolicLink() ? Buffer.from(readlinkSync(p)) : readFileSync(p);
  hash.update(`${relative(app, p)}\0${createHash('sha256').update(body).digest('hex')}\n`);
}

if (privacyOut) {
  const lines = [`归档里的隐私清单汇总（${appName} ${info.CFBundleShortVersionString} (${info.CFBundleVersion})）。`, '苹果格式的报告在 Xcode → Organizer → 右键归档 → Generate Privacy Report。', ''];
  for (const p of manifests) {
    const m = plist(p);
    lines.push(relative(app, p), `  跟踪：${m.NSPrivacyTracking === true ? '是' : '否'}${m.NSPrivacyTrackingDomains?.length ? `，跟踪域名 ${m.NSPrivacyTrackingDomains.join(' ')}` : ''}`);
    for (const d of m.NSPrivacyCollectedDataTypes ?? []) {
      const short = (s) => String(s).replace(/^NSPrivacyCollectedDataType(Purpose)?/, '');
      lines.push(
        `  收集 ${short(d.NSPrivacyCollectedDataType)}：${d.NSPrivacyCollectedDataTypeLinked ? '关联到用户' : '不关联'}，${d.NSPrivacyCollectedDataTypeTracking ? '用于跟踪' : '不用于跟踪'}，用途 ${(d.NSPrivacyCollectedDataTypePurposes ?? []).map(short).join(' ')}`,
      );
    }
    lines.push('');
  }
  writeFileSync(privacyOut, lines.join('\n'));
}

console.log(
  [
    `bundleId=${info.CFBundleIdentifier}`,
    `version=${info.CFBundleShortVersionString}`,
    `build=${info.CFBundleVersion}`,
    `team=${team}`,
    `sdk=${info.DTSDKName ?? '未知'}`,
    `xcode=${info.DTXcode ?? '未知'}`,
    `languages=${locales.join(',')}`,
    `privacyManifests=${manifests.length}`,
    `appHash=${hash.digest('hex')}`,
  ].join('\n'),
);
