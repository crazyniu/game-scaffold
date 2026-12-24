#!/usr/bin/env node
// 按仓库根目录的 game.json 改写各平台的构建配置和原生工程（docs/10-scaffold.md）。
// ./package.sh 选择微信或原生平台 打包前自动跑；改了 game.json 也可以单独跑：node tools/native/apply.mjs
// 只改下面列出的那几处，别的不动；重复跑结果一样。
import { fileURLToPath } from 'node:url';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { androidLabel, androidString, between, parseStrings, plistValue, stringsLine, xml } from './text.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const CLIENT = join(ROOT, 'client');
// With the build machine's game.local.json over it
const game = createRequire(import.meta.url)('./game.cjs');
const changed = [];

function write(path, text) {
  const old = existsSync(path) ? readFileSync(path, 'utf8') : null;
  if (old === text) return;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  changed.push(path.slice(ROOT.length + 1));
}

function remove(path) {
  if (!existsSync(path)) return;
  rmSync(path);
  changed.push(path.slice(ROOT.length + 1) + '（删掉）');
}

function edit(path, fn) {
  write(path, fn(readFileSync(path, 'utf8')));
}

const json = (v) => JSON.stringify(v, null, 2) + '\n';
/** 工程名：只留字母数字（Xcode / Gradle 工程名里有空格容易出问题） */
const projectName = game.name.en.replace(/[^A-Za-z0-9]/g, '') || game.codeName;
/**
 * 游戏里的语言代码 → iOS 的 .lproj、Android 的 values 目录（繁体给台湾和香港各一份）。
 * 英文是 iOS 的 Base 和 Android 的默认 values；要加语言先在这里加一行，再把代码写进 game.json 的 languages
 */
const LOCALES = {
  en: { ios: 'en', android: [] },
  zh_CN: { ios: 'zh-Hans', android: ['zh-rCN'] },
  zh_TW: { ios: 'zh-Hant', android: ['zh-rTW', 'zh-rHK'] },
  ja: { ios: 'ja', android: ['ja'] },
  ko: { ios: 'ko', android: ['ko'] },
  de: { ios: 'de', android: ['de'] },
  fr: { ios: 'fr', android: ['fr'] },
  es: { ios: 'es', android: ['es'] },
  pt: { ios: 'pt-BR', android: ['pt'] },
  it: { ios: 'it', android: ['it'] },
  ru: { ios: 'ru', android: ['ru'] },
  tr: { ios: 'tr', android: ['tr'] },
  // 印尼文：安卓的资源目录用老代码 in（新代码 id 老系统认不出）
  id: { ios: 'id', android: ['in'] },
  bn: { ios: 'bn', android: ['bn'] },
  vi: { ios: 'vi', android: ['vi'] },
  th: { ios: 'th', android: ['th'] },
  hi: { ios: 'hi', android: ['hi'] },
  ar: { ios: 'ar', android: ['ar'] },
};
const appLangs = game.languages.app;
for (const l of appLangs) if (!LOCALES[l]) throw new Error(`game.json 的 languages.app 里有 ${l}，apply.mjs 的 LOCALES 里没有`);
// 应用名、允许跟踪弹窗的说明每种语言都要有，缺了会原样生成 undefined（苹果审核会拒）
const blank = (v) => typeof v !== 'string' || /^\s*(undefined|null)?\s*$/i.test(v);
for (const l of appLangs) {
  if (blank(game.name[l])) throw new Error(`game.json 的 name 里缺 ${l}（或者是空的）`);
  if (blank(game.ios.trackingText[l])) throw new Error(`game.json 的 ios.trackingText 里缺 ${l}（或者是空的）`);
}
/** 广告总开关（game.json 的 ads.enabled）：关掉时三端都没有广告，原生包里不带广告 SDK */
const adsOn = game.ads.enabled === true;
/**
 * 上架包（package.sh 的 iOS IPA、Android AAB，GAME_RELEASE=1）才用 AdMob 后台的真实广告位；其它包（Xcode 工程、模拟器、APK、
 * run.sh 试玩）用 game.json 的 ads.test 里 Google 官方的测试广告位：测试时点到真广告会被 AdMob 判成无效流量。
 * AdMob 应用 ID 一直用真的（UMP 的同意弹窗按它在后台的设置出）。微信的广告位只有一套（微信官方的流量主）
 */
const release = process.env.GAME_RELEASE === '1';
const units = (platform) => (release || !game.ads.test?.[platform] ? game.ads[platform] : game.ads.test[platform]);
if (adsOn) console.log(release ? '· 上架包：用 AdMob 的真实广告位' : '· 测试包：用 Google 的测试广告位（上架包才用真实的）');

/**
 * Firebase（统计 + 崩溃报告，game.json 的 firebase.enabled）：开着、并且仓库根目录的 firebase/ 里放了这个平台的配置文件
 * （Firebase 控制台下载的 google-services.json / GoogleService-Info.plist，不进仓库）才编进这个平台的包。
 * 开着却没放：测试包照样打、只是没有 Firebase；上架包（GAME_TARGET 是这个平台）停下，免得传上去的包没有统计
 */
const FIREBASE = {
  android: { file: join(ROOT, 'firebase/google-services.json'), to: join(CLIENT, 'native/engine/android/app/google-services.json') },
  ios: { file: join(ROOT, 'firebase/GoogleService-Info.plist'), to: join(CLIENT, 'native/engine/ios/GoogleService-Info.plist') },
};
const firebaseWanted = game.firebase?.enabled === true;
/**
 * 统计（Firebase Analytics）只有上架包收：自己测试、Firebase Test Lab 里的机器人不混进真实玩家的数（docs/10 第 5.1 节）。
 * 上架包装到自己手机上照样收，DebugView 看得到；测试包要看 DebugView 就带着 GAME_STATS=1 打。崩溃报告不受它影响
 */
const stats = release || process.env.GAME_STATS === '1';
if (firebaseWanted) console.log(stats ? '· Firebase 统计：收' : '· Firebase 统计：不收（上架包才收；测试包要看 DebugView 就加 GAME_STATS=1）');
/** 换统计开关的值；找不到就停：清单改了格式、换不到的话，上架包会悄悄没有统计，发出去才看得出来 */
function setStats(s, re) {
  if (!re.test(s)) throw new Error(`没找到统计开关（${re}）：上架包会没有统计`);
  return between(s, re, String(stats));
}
const target = process.env.GAME_TARGET ?? '';
function firebaseOn(platform) {
  if (!firebaseWanted) return false;
  const { file } = FIREBASE[platform];
  if (existsSync(file)) return true;
  const msg = `game.json 开了 firebase，但没有 ${file.slice(ROOT.length + 1)}（Firebase 控制台 → 项目设置 → 你的应用 → 下载配置文件，docs/10 第 5.1 节）`;
  if (release && target === platform) throw new Error(`${msg}：上架包不能没有统计，放好再打`);
  console.log(`! ${msg}，这次 ${platform} 不带 Firebase`);
  return false;
}
/** 配置文件里的包名要和 game.json 的一致：不一致时 Android 编译报错看不懂、iOS 静默收不到数据，这里先查 */
function checkFirebaseApp(platform) {
  const { file } = FIREBASE[platform];
  const text = readFileSync(file, 'utf8');
  if (platform === 'android') {
    const names = (JSON.parse(text).client ?? []).map((c) => c.client_info?.android_client_info?.package_name);
    if (!names.includes(game.android.packageName)) {
      throw new Error(`firebase/google-services.json 里没有 ${game.android.packageName} 这个应用（里面是 ${names.join('、') || '空的'}）：在 Firebase 控制台按 game.json 的 android.packageName 加 Android 应用，重新下载`);
    }
  } else {
    const id = /<key>BUNDLE_ID<\/key>\s*<string>([^<]*)<\/string>/.exec(text)?.[1];
    if (id !== game.ios.bundleId) {
      throw new Error(`firebase/GoogleService-Info.plist 是 ${id ?? '?'} 的，game.json 的 ios.bundleId 是 ${game.ios.bundleId}：在 Firebase 控制台按 bundleId 加 iOS 应用，重新下载`);
    }
  }
  return text;
}
/** 把配置文件拷到原生工程里（拷过去的也不进仓库）；这个平台不带 Firebase 时删掉拷过去的那份 */
function placeFirebase(platform, on) {
  const { to } = FIREBASE[platform];
  if (on) write(to, checkFirebaseApp(platform));
  else remove(to);
}

/**
 * AdMob 的应用 ID、三个广告位有什么问题（上架包用）：没填、格式不对、还是 Google 的示例 / 测试的、广告位和应用 ID 不是同一个账号。
 * 原来只查是不是测试的前缀，空着的照样放行
 */
function admobProblems(platform, testPub) {
  const out = [];
  const app = String(game[platform]?.admobAppId ?? '');
  const pub = /^ca-app-pub-(\d{16})~\d+$/.exec(app)?.[1];
  if (!pub) out.push(`${platform}.admobAppId ${app ? `格式不对（${app}，应该是 ca-app-pub-<16 位数字>~<数字>）` : '没填'}`);
  else if (pub === testPub.slice('ca-app-pub-'.length)) out.push(`${platform}.admobAppId 还是 Google 的示例应用 ID`);
  for (const k of ['rewarded', 'interstitial', 'banner']) {
    const v = String(game.ads[platform]?.[k] ?? '');
    const unitPub = /^ca-app-pub-(\d{16})\/\d+$/.exec(v)?.[1];
    if (!unitPub) out.push(`ads.${platform}.${k} ${v ? `格式不对（${v}，应该是 ca-app-pub-<16 位数字>/<数字>）` : '没填'}`);
    else if (v.startsWith(testPub)) out.push(`ads.${platform}.${k} 还是测试广告位`);
    else if (pub && unitPub !== pub) out.push(`ads.${platform}.${k} 和 ${platform}.admobAppId 不是同一个 AdMob 账号（${unitPub} / ${pub}）`);
  }
  return out;
}

/**
 * 每个游戏上架时必须带的（docs/00「每个游戏都要带的」）：广告、统计、云存档、内购和付费去广告。缺一样上架包就打不出来，
 * 免得哪个游戏漏了。主人决定某一款不带某样，在 game.json 的 optOut.<项> 写上原因（空字符串 = 要带）
 */
function essentialProblems(platform) {
  const out = [];
  const skipped = (k) => {
    if (blank(game.optOut?.[k])) return false;
    console.log(`· 这一款不带 ${k}：${game.optOut[k]}`);
    return true;
  };
  if (!skipped('ads')) {
    if (!adsOn) out.push('ads.enabled 没开（广告）');
    else out.push(...admobProblems(platform, 'ca-app-pub-3940256099942544'));
  }
  // 配置文件放没放在上面 placeFirebase 里查（开着没放，上架包直接停下）
  if (!skipped('analytics') && game.firebase?.enabled !== true) out.push('firebase.enabled 没开（统计和崩溃报告）');
  if (!skipped('cloudSave')) {
    if (platform === 'ios' && game.ios.cloudSave !== true) out.push('ios.cloudSave 没开（iCloud 云存档）');
    if (platform === 'android' && !/^\d+$/.test(String(game.android.playGamesProjectId ?? ''))) out.push('android.playGamesProjectId 没填（Play 游戏服务的云存档，docs/10 第 5.2 节）');
  }
  if (!skipped('iap')) {
    const products = JSON.parse(readFileSync(join(CLIENT, 'assets/resources/config/economy.json'), 'utf8')).iap?.products ?? [];
    if (!products.some((p) => !p.noAds)) out.push('config/economy.json 的 iap.products 里没有卖金币、道具的商品（内购）');
    if (adsOn && !products.some((p) => p.noAds)) out.push('config/economy.json 的 iap.products 里没有去广告（noAds: true）');
  }
  return out;
}

/**
 * 上架包（GAME_RELEASE=1）要齐的东西，缺了停下：隐私政策网址空着时设置里没有「隐私政策」（两个商店都要求 App 内能打开）；
 * AdMob 的应用 ID、三个广告位空着、格式不对、还是 Google 的示例 / 测试的、不是同一个账号的，就没有收入；
 * 还有上面每个游戏都要带的几样。只是打一个上架配置的包来验证、不传商店时，带 GAME_ALLOW_INCOMPLETE=1
 */
if (release && (target === 'android' || target === 'ios')) {
  const missing = [];
  if (!/^https:\/\/\S+$/.test(game.privacyPolicy ?? '')) missing.push('privacyPolicy（隐私政策网址）没填');
  // 试玩包的开关（金币加满、所有关都能点）不能带上架
  if (JSON.parse(readFileSync(join(CLIENT, 'assets/resources/config/game_ui.json'), 'utf8')).playtest) missing.push('client/assets/resources/config/game_ui.json 的 playtest 还开着（试玩包的开关，上架前改成 false）');
  missing.push(...essentialProblems(target));
  const msg = `上架包还缺：\n  ${missing.join('\n  ')}`;
  if (missing.length && process.env.GAME_ALLOW_INCOMPLETE !== '1') throw new Error(`${msg}\n只是打包验证、不传商店：前面加 GAME_ALLOW_INCOMPLETE=1`);
  if (missing.length) console.log(`! ${msg}\n! 这个包只能自己验证，不要传商店`);
}

/**
 * 云存档（docs/10 第 5.2 节），每个游戏都开：iOS 是 iCloud 键值存储（ios.cloudSave 写 true），
 * Android 是 Play 游戏服务的「已保存的游戏」（android.playGamesProjectId 填项目 ID，空着就不带 SDK）
 */
const gamesId = String(game.android.playGamesProjectId ?? '').trim();
if (gamesId && !/^\d+$/.test(gamesId)) throw new Error(`game.json 的 android.playGamesProjectId 应该是一串数字（Play 管理中心 → Play 游戏服务 → 设置与管理 → 配置），现在是 ${gamesId}`);
const cloud = { ios: game.ios.cloudSave === true, android: gamesId !== '' };

/**
 * 排行榜和成就（docs/01 第 4.14 节，docs/10 第 5.4 节）：iOS 是 Game Center（ios.gameCenter），Android 是 Play 游戏服务（android.playGames，
 * 和云存档同一个项目）。各填平台后台建好的排行榜、成就的编号；两个榜的编号都填了这一端才有排行榜，空着就没有入口。
 * 成就的编号可以只填一部分：没填的那几个只在游戏里弹提示，不报给平台
 */
const RANK_BOARDS = ['level', 'week'];
const filled = (o) =>
  Object.fromEntries(
    Object.entries(o ?? {})
      .filter(([k, v]) => !k.startsWith('_') && typeof v === 'string' && v.trim() !== '')
      .map(([k, v]) => [k, v.trim()]),
  );
function gamesOf(where, v) {
  const out = { leaderboards: filled(v?.leaderboards), achievements: filled(v?.achievements) };
  const have = RANK_BOARDS.filter((b) => out.leaderboards[b]);
  if (have.length > 0 && have.length < RANK_BOARDS.length) throw new Error(`game.json 的 ${where}.leaderboards 只填了 ${have.join('、')}：${RANK_BOARDS.join('、')} 要一起填（榜单页两个页签都要有）`);
  const known = JSON.parse(readFileSync(join(CLIENT, 'assets/resources/config/home.json'), 'utf8')).achievements.list.map((d) => d.id);
  const stray = Object.keys(out.achievements).filter((k) => !known.includes(k));
  if (stray.length) throw new Error(`game.json 的 ${where}.achievements 里有 home.json 没有的成就：${stray.join('、')}`);
  // 榜没配：成就也不报（脚本那头按「有没有榜」决定连不连平台）
  return have.length === RANK_BOARDS.length ? out : { leaderboards: {}, achievements: {} };
}
const games = { ios: gamesOf('ios.gameCenter', game.ios.gameCenter), android: gamesOf('android.playGames', game.android.playGames) };
const rank = { ios: Object.keys(games.ios.leaderboards).length > 0, android: Object.keys(games.android.leaderboards).length > 0 };
if (rank.android && !cloud.android) throw new Error('game.json 填了 android.playGames 的排行榜，但 android.playGamesProjectId 空着（排行榜和云存档用同一个 Play 游戏项目）');
if (release && (target === 'android' || target === 'ios') && !rank[target]) console.log(`! 这个上架包没有排行榜和成就：game.json 的 ${target === 'ios' ? 'ios.gameCenter' : 'android.playGames'} 还没填（docs/10 第 5.4 节）`);

// Online levels (docs/15): on = the game reads all levels and the total from R2, the package ships levels 1..bundled
function onlineLevels() {
  const o = game.onlineLevels;
  if (!o?.enabled) return undefined;
  const int = (v) => Number.isInteger(v) && v > 0;
  if (!/^[a-z][a-z0-9-]{1,31}$/.test(game.codeName)) throw new Error(`game.json codeName "${game.codeName}" can't be an online-levels game id (a-z, 0-9, -)`);
  if (!int(o.rules) || !int(o.bundled)) throw new Error('game.json onlineLevels.rules and .bundled must be positive integers');
  if (!/^https:\/\/[^/]+$/.test(o.url ?? '')) throw new Error('game.json onlineLevels.url must be https://host with no trailing slash');
  return { url: o.url, game: game.codeName, rules: o.rules, bundled: o.bundled };
}

// 1. 游戏运行时读的平台配置（platform/platformConfig.ts）
write(
  join(CLIENT, 'assets/resources/config/platform.json'),
  json({
    name: game.name,
    version: game.version,
    languages: { app: game.languages.app, wechat: game.languages.wechat },
    adsEnabled: adsOn,
    // 设置里「隐私政策」打开的网页
    privacyPolicy: game.privacyPolicy ?? '',
    // Settings "Join our Discord"
    discord: game.discord ?? '',
    // 难度调试页（测试模式里的入口）开不开；上架包不管它，一律没有（下面的 storeRelease）
    levelLab: game.levelLab !== false,
    // 测试包（package.sh 打的 APK、给手机装的 iOS 包，不是上架的 AAB / IPA）的难度调试页带作弊键（金币、生命、进度），
    // 真机上造测试场景用（docs/10 第 9 节）。只有原生平台认它，微信包写了也不出
    testCheats: process.env.GAME_CHEATS === '1' && !release,
    // 上架包（IPA、AAB）：没有测试模式、难度调试页、机器人代打、广告测试（Boot.ts）
    storeRelease: release,
    ads: { ios: units('ios'), android: units('android'), wechat: game.ads.wechat },
    // 哪几端开了云存档：没开的不用每次写存档都把整份传给原生
    cloudSave: cloud,
    // 排行榜、成就在各平台后台的编号（没配的那一端是空的：没有排行榜入口）
    games,
    // 商店里内购商品编号的前缀（ios.iapPrefix）：App Store 的编号整个开发者账号不能重复，同一账号的游戏各加各的前缀
    iapPrefix: { ios: String(game.ios.iapPrefix ?? ''), android: String(game.android.iapPrefix ?? '') },
    // Online levels (docs/15); absent = every level ships in the package
    onlineLevels: onlineLevels(),
  }),
);

// 2. 各平台的 Cocos 构建配置
const buildConfig = (platform) => join(CLIENT, 'build-config', `${platform}.json`);
for (const platform of ['ios', 'android', 'wechatgame']) {
  const path = buildConfig(platform);
  if (!existsSync(path)) continue;
  edit(path, (s) => {
    const c = JSON.parse(s);
    c.packages = c.packages ?? {};
    if (platform === 'ios') {
      c.name = projectName;
      c.packages.ios = { ...c.packages.ios, packageName: game.ios.bundleId, developerTeam: game.ios.team ?? '', targetVersion: game.ios.minVersion };
    } else if (platform === 'android') {
      c.name = projectName;
      c.packages.android = { ...c.packages.android, packageName: game.android.packageName, apiLevel: game.android.targetSdk };
    } else {
      c.packages.wechatgame = { ...c.packages.wechatgame, appid: game.wechat.appid };
    }
    return json(c);
  });
}

// 3. iOS：Info.plist 的版本号、统计开关、广告那几项（AdMob 应用 ID、跟踪授权说明、SKAdNetwork）；各语言的应用名；链不链广告 SDK
const ios = join(CLIENT, 'native/engine/ios');
if (existsSync(ios)) {
  // 广告那几项：开着广告时放在 ITSAppUsesNonExemptEncryption 前面；关掉时整段去掉
  // （没有跟踪授权弹窗却写了 NSUserTrackingUsageDescription，审核会问）
  const AD_KEYS = /\t<key>GADApplicationIdentifier<\/key>[\s\S]*?<key>SKAdNetworkItems<\/key>\s*<array>[\s\S]*?<\/array>\n/;
  const adKeys = [
    '\t<key>GADApplicationIdentifier</key>',
    `\t<string>${xml(game.ios.admobAppId)}</string>`,
    '\t<key>NSUserTrackingUsageDescription</key>',
    `\t<string>${xml(game.ios.trackingText.en)}</string>`,
    '\t<key>SKAdNetworkItems</key>',
    '\t<array>',
    '\t\t<dict>',
    '\t\t\t<key>SKAdNetworkIdentifier</key>',
    '\t\t\t<string>cstr6suwn9.skadnetwork</string>',
    '\t\t</dict>',
    '\t</array>',
    '',
  ].join('\n');
  edit(join(ios, 'Info.plist'), (s) => {
    // 支持的语言：系统设成这些语言时，系统界面（应用名、权限弹窗）跟着用这种语言
    const locs = appLangs.map((l) => `\t\t<string>${LOCALES[l].ios}</string>`).join('\n');
    s = between(s, /(<key>CFBundleLocalizations<\/key>\s*<array>)[\s\S]*?(\s*<\/array>)/, `\n${locs}`);
    s = plistValue(s, 'CFBundleDisplayName', game.name.en);
    s = plistValue(s, 'CFBundleShortVersionString', game.version);
    // iOS 的构建号单独记在 game.json 的 ios.build（两端各加各的，docs/06 第 4 节），没有就用全局的 build
    s = plistValue(s, 'CFBundleVersion', String(game.ios.build ?? game.build));
    s = setStats(s, /(<key>FIREBASE_ANALYTICS_COLLECTION_ENABLED<\/key>\s*<)(?:true|false)(\/>)/);
    s = s.replace(AD_KEYS, '');
    // 用函数替换：授权说明里的 $& 之类不能被当成替换模式展开（issue #7）
    const anchor = '\t<key>ITSAppUsesNonExemptEncryption</key>';
    if (adsOn) s = s.replace(anchor, () => adKeys + anchor);
    return s;
  });
  // 双引号、反斜杠、换行按 .strings 的格式转义；写完读回来和原文对一遍，对不上就停（issue #7：原来不转义，带引号的译文会写出坏文件）
  const strings = (lang) => {
    const want = { CFBundleDisplayName: game.name[lang] };
    if (adsOn) want.NSUserTrackingUsageDescription = game.ios.trackingText[lang];
    const text = '/* 由 tools/native/apply.mjs 按 game.json 生成 */\n' + Object.entries(want).map(([k, v]) => stringsLine(k, v)).join('');
    if (JSON.stringify(parseStrings(text)) !== JSON.stringify(want)) throw new Error(`${lang} 的 InfoPlist.strings 写出来读不回原文`);
    return text;
  };
  // 各语言的 InfoPlist.strings 由 CMakeLists 构建完拷进 .app（GAME_LPROJ 列目录；Cocos 的模板不带它们，不拷的话各语言的应用名进不了包）
  const lproj = ['Base', ...appLangs.map((l) => LOCALES[l].ios)].join(' ');
  // 工程名：Cocos 构建时也会这样改写，先写好免得每次构建都有改动；GAME_ADS：链不链广告 SDK；GAME_FIREBASE：链不链 Firebase；GAME_CLOUD：带不带 iCloud 云存档；GAME_CENTER：带不带 Game Center（排行榜和成就）
  const fbIos = firebaseOn('ios');
  placeFirebase('ios', fbIos);
  edit(join(ios, 'CMakeLists.txt'), (s) =>
    s
      .replace(/set\(APP_NAME "[^"]*"/, `set(APP_NAME "${projectName}"`)
      .replace(/set\(GAME_ADS (ON|OFF)\)/, `set(GAME_ADS ${adsOn ? 'ON' : 'OFF'})`)
      .replace(/set\(GAME_FIREBASE (ON|OFF)\)/, `set(GAME_FIREBASE ${fbIos ? 'ON' : 'OFF'})`)
      .replace(/set\(GAME_CLOUD (ON|OFF)\)/, `set(GAME_CLOUD ${cloud.ios ? 'ON' : 'OFF'})`)
      .replace(/set\(GAME_CENTER (ON|OFF)\)/, `set(GAME_CENTER ${rank.ios ? 'ON' : 'OFF'})`)
      .replace(/set\(GAME_LPROJ [^)]*\)/, `set(GAME_LPROJ ${lproj})`),
  );
  // App 的权限（签名时用，CMakeLists 的 CODE_SIGN_ENTITLEMENTS）：开了哪样带哪样
  const rights = [
    cloud.ios ? '\t<key>com.apple.developer.ubiquity-kvstore-identifier</key>\n\t<string>$(TeamIdentifierPrefix)$(CFBundleIdentifier)</string>\n' : '',
    rank.ios ? '\t<key>com.apple.developer.game-center</key>\n\t<true/>\n' : '',
  ].join('');
  write(
    join(ios, 'app.entitlements'),
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<!-- App 的权限，tools/native/apply.mjs 按 game.json 生成（别手改）；开了云存档或 Game Center 时由 CMakeLists 的 CODE_SIGN_ENTITLEMENTS 接上。
     iCloud 键值存储：云存档（ios.cloudSave，game/GameBridge.mm，docs/04 第 6 节）。
     Game Center：排行榜和成就（ios.gameCenter，game/GameRank.mm，docs/01 第 4.14 节）。
     自动签名（./package.sh 的真机版、IPA，带 -allowProvisioningUpdates）时 Xcode 按这里给 App ID 打开对应的能力 -->
<plist version="1.0">
<dict>
${rights}</dict>
</plist>
`,
  );
  write(join(ios, 'Base.lproj/InfoPlist.strings'), strings('en'));
  for (const l of appLangs) write(join(ios, `${LOCALES[l].ios}.lproj/InfoPlist.strings`), strings(l));
}

// 4. Android：版本号、AdMob 应用 ID、统计开关、各语言的应用名；带不带广告 SDK（GAME_ADS）和广告 ID 权限；带不带 Firebase（GAME_FIREBASE）、Play 游戏服务（GAME_CLOUD，云存档）
const android = join(CLIENT, 'native/engine/android');
if (existsSync(android)) {
  const fbAndroid = firebaseOn('android');
  placeFirebase('android', fbAndroid);
  edit(join(android, 'app/build.gradle'), (s) =>
    s
      .replace(/versionCode \d+/, `versionCode ${game.build}`)
      .replace(/versionName "[^"]*"/, () => `versionName "${game.version}"`)
      .replace(/def GAME_ADS = (true|false)/, `def GAME_ADS = ${adsOn}`)
      .replace(/def GAME_FIREBASE = (true|false)/, `def GAME_FIREBASE = ${fbAndroid}`)
      .replace(/def GAME_CLOUD = (true|false)/, `def GAME_CLOUD = ${cloud.android}`),
  );
  // Play 游戏服务的项目 ID（云存档）：清单的 com.google.android.gms.games.APP_ID 读它（要是字符串资源，直接写数字会被当成整数）
  const gamesXml = join(android, 'res/values/game_services.xml');
  if (cloud.android) {
    write(
      gamesXml,
      `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <!-- Play 游戏服务的项目 ID（云存档），tools/native/apply.mjs 按 game.json 的 android.playGamesProjectId 生成 -->\n    <string name="game_services_project_id" translatable="false">${gamesId}</string>\n</resources>\n`,
    );
  } else remove(gamesXml);
  // 广告 ID 权限：关掉广告时显式去掉（tools:node="remove"），Play 后台的「广告 ID」声明就能选不用
  const AD_ID = /<uses-permission android:name="com\.google\.android\.gms\.permission\.AD_ID"[^>]*\/>/;
  edit(join(android, 'app/AndroidManifest.xml'), (s) =>
    setStats(s, /(android:name="firebase_analytics_collection_enabled"\s*android:value=")[^"]*(")/)
      .replace(/(android:name="com\.google\.android\.gms\.ads\.APPLICATION_ID"\s*android:value=")[^"]*(")/, (_m, a, b) => a + xml(game.android.admobAppId) + b)
      .replace(AD_ID, `<uses-permission android:name="com.google.android.gms.permission.AD_ID"${adsOn ? '' : ' tools:node="remove"'}/>`)
      .replace(
        /<meta-data\s+android:name="com\.google\.android\.gms\.games\.APP_ID"[^>]*\/>/,
        `<meta-data android:name="com.google.android.gms.games.APP_ID"\n            ${cloud.android ? 'android:value="@string/game_services_project_id"' : 'tools:node="remove"'} />`,
      )
      // AdMob 的全屏广告页换了铺进刘海的主题；关掉广告时没有广告 SDK、也就没有这个类，整个声明去掉
      .replace(
        /<activity\s+android:name="com\.google\.android\.gms\.ads\.AdActivity"[^>]*\/>/,
        adsOn
          ? '<activity\n            android:name="com.google.android.gms.ads.AdActivity"\n            android:theme="@style/GameAdTheme"\n            tools:replace="android:theme"/>'
          : '<activity\n            android:name="com.google.android.gms.ads.AdActivity"\n            tools:node="remove"/>',
      ),
  );
  edit(join(android, 'res/values/strings.xml'), (s) => androidLabel(s, game.name.en));
  const localeXml = (name) =>
    `<resources>\n    <!-- 这种系统语言下的应用名（tools/native/apply.mjs 按 game.json 生成） -->\n    <string name="game_app_name">${androidString(name)}</string>\n</resources>\n`;
  for (const l of appLangs) for (const q of LOCALES[l].android) write(join(android, `res/values-${q}/strings.xml`), localeXml(game.name[l]));
}

console.log(changed.length ? `✓ 按 game.json 改了：\n  ${changed.join('\n  ')}` : '✓ 各平台配置和 game.json 一致');
