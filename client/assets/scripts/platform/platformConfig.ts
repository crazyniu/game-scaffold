// 平台配置：config/platform.json（由仓库根目录的 game.json 生成，tools/native/apply.mjs），平台实现启动时自己读。
// 只放平台层要的东西：广告总开关、各平台的广告位 ID。
import { JsonAsset, resources } from 'cc';
import type { OnlineLevelsConfig } from '../core/levels/online';

export interface AdUnits {
  rewarded: string;
  interstitial: string;
  banner: string;
}

export interface GamesIds {
  leaderboards: Record<string, string>;
  achievements: Record<string, string>;
}

export interface PlatformConfig {
  name: Record<string, string>;
  version: string;
  /** 带哪些语言（game.json 的 languages.app） */
  languages?: { app?: string[] };
  /** 广告总开关（game.json 的 ads.enabled）：false = 两端都没有广告 */
  adsEnabled: boolean;
  /** 隐私政策网页（game.json 的 privacyPolicy），设置里的「隐私政策」打开它 */
  privacyPolicy?: string;
  /** Studio Discord (game.json `discord`), opened by the Settings button; empty = no button */
  discord?: string;
  /** 难度调试页（测试模式里的入口）：上架包没有；写 false 别的包也没有 */
  levelLab?: boolean;
  /** 测试包带作弊键（tools/native/apply.mjs 按 GAME_CHEATS 写）：只有原生平台认，见 PlatformBase.testCheats */
  testCheats?: boolean;
  /** Test mode at all (devtools/testMode.ts): false in a test package that should look like the store's (GAME_LOOK=release); absent = yes */
  testMode?: boolean;
  /** This package can open everything (core/meta/testOpen.ts): every native test package, also one that looks like the store's */
  testOpen?: boolean;
  /** 上架包（./package.sh 打 IPA、AAB，GAME_RELEASE=1）：没有测试模式、难度调试页、机器人代打、广告测试。别的包（网页试玩、APK、Xcode 工程）是 false */
  storeRelease?: boolean;
  ads: Record<string, AdUnits>;
  /** 哪几个平台开了云存档（game.json 的 ios.cloudSave、android.playGamesProjectId，docs/10 第 5.2 节）；没写 = 没开 */
  cloudSave?: Record<string, boolean>;
  /**
   * 排行榜、成就在平台后台的编号（game.json 的 ios.gameCenter、android.playGames，docs/01 第 4.14 节）：
   * 平台 → { leaderboards: 游戏里的榜名 → 后台编号, achievements: 游戏里的成就编号 → 后台编号 }；没写、榜是空的 = 这一端没有
   */
  games?: Record<string, GamesIds>;
  /** 商店里内购商品编号的前缀（game.json 的 ios.iapPrefix）：商店编号 = 前缀 + economy.json 的编号；没写 = 不加 */
  iapPrefix?: Record<string, string>;
  /** Online levels (game.json onlineLevels, docs/15): absent = every level ships in the package */
  onlineLevels?: OnlineLevelsConfig;
}

const EMPTY: PlatformConfig = { name: {}, version: '', adsEnabled: false, ads: {} };

let loading: Promise<PlatformConfig> | null = null;

/**
 * 读平台配置（只读一次，几处调用共用）。读失败要报错，由加载页重试：原来读不到就当空配置进游戏，
 * 整局没有广告、没有隐私入口。失败后下次调用重新读
 */
export function loadPlatformConfig(): Promise<PlatformConfig> {
  if (!loading) {
    loading = new Promise<PlatformConfig>((resolve, reject) => {
      resources.load('config/platform', JsonAsset, (err: Error | null, asset: JsonAsset) => {
        if (err) reject(err);
        else if (!asset?.json) reject(new Error('config/platform 是空的'));
        else resolve({ ...EMPTY, ...(asset.json as PlatformConfig) });
      });
    });
    loading.catch(() => (loading = null));
  }
  return loading;
}

/** 这个平台的广告位；广告总开关关着时全空（等于没有广告） */
export function adUnits(cfg: PlatformConfig, platform: string): AdUnits {
  const none = { rewarded: '', interstitial: '', banner: '' };
  return cfg.adsEnabled === true ? (cfg.ads[platform] ?? none) : none;
}
