// 全局服务的入口：平台、配置、存档。启动时 Boot 调 App.start()，之后界面层从这里取。
import type { AdsConfig } from '../core/config';
import type { Capability, PlatformBase } from '../platform/platformBase';
import { createPlatform } from '../platform/index';
import * as Features from '../core/meta/features';
import * as TestMode from '../devtools/testMode';
import { AdGuardService } from './adGuard';
import { now } from './clock';
import { Config, loadBundledJson } from './config';
import { loadPlatformConfig } from '../platform/platformConfig';
import { LevelStore } from './levels';
import { LaunchFlags, parseLaunch } from './launch';
import { reportMaxLevel } from './maxLevel';
import { Save } from './save';

/** 平台初始化（只做一次；失败了清掉，加载页重试时再来） */
let platformReady: Promise<PlatformBase> | null = null;

export class App {
  static platform: PlatformBase;
  static config: Config;
  static save: Save;
  /** Pauses all ads after far too many clicks on this device (docs/01 §7.1) */
  static adGuard: AdGuardService;
  static flags: LaunchFlags;
  /** This launch is the player's very first one (Boot records the local launch marker before the first page) */
  static firstOpen = false;
  /** Level files and the level total (online levels, docs/15; pass-through to the package when the game has none) */
  static levels: LevelStore;

  /**
   * 能点开的最高一关：平时是存档进度；试玩模式（./run.sh 不带 real）所有关都能点开，进度本身不改
   * （run.sh 里所有关卡都解锁）
   */
  static reach(): number {
    return App.flags.boost ? Math.max(App.save.data.level, App.config.levelCount) : App.save.data.level;
  }

  /** 功能开没开：按存档进度；试玩模式下「选关」（地图、选关页）一直开着，好挑关 */
  static featureOpen(f: string): boolean {
    return (App.flags.boost && f === 'levelSelect') || Features.isUnlocked(App.config.eco, f, App.save.data.level);
  }

  /** 这一版有没有这个功能（economy.json 的 features 里写 0 = 不做，界面上不留入口） */
  static featureOff(f: string): boolean {
    return Features.isOff(App.config.eco, f);
  }

  /** 报最高关：打开游戏、过了主线关、换上云端存档时调。试玩模式、机器人代打、测试模式（测试包里用的是临时存档）不报 */
  static reportMaxLevel(): void {
    if (App.flags.boost || App.flags.autoplay || App.save.inSandbox || TestMode.isOn()) return;
    // 存档里的 level 是接着要打的那一关
    reportMaxLevel(App.platform, App.save.data.level - 1);
  }

  static async start(): Promise<void> {
    // 平台只建、只初始化一次：加载页重试这一步（比如后面的配置没读下来）时不再新建平台、重复向原生注册监听和初始化广告
    if (!platformReady) {
      platformReady = (async () => {
        const p = createPlatform();
        // The click guard has to know whether this device is paused before the first ad request, so before the rest of the config
        const ads = (await loadBundledJson('config/ads')) as AdsConfig | null;
        App.adGuard = new AdGuardService(p, ads?.clickGuard ?? null, now);
        await p.init();
        return p;
      })();
      platformReady.catch(() => (platformReady = null));
    }
    App.platform = await platformReady;
    App.flags = parseLaunch(App.platform.launchQuery());
    App.config = new Config();
    await App.config.load();
    App.levels = new LevelStore(App.platform, (await loadPlatformConfig()).onlineLevels, (name) => loadBundledJson(`config/levels/${name}`));
    // 试玩包（game_ui.json 的 playtest，给主人真机测关卡用）：和网页试玩一样金币、技能加满、所有关都能点；上架包不许开（tools/native/apply.mjs 会拦）
    if (App.config.ui.playtest) App.flags = { ...App.flags, boost: true };
    // 每日任务：平台没有对应能力的不进池子（如分享；cap 为 ads 的「看广告」在这一版没有广告时不进，docs/01）
    const tasks = App.config.eco.tasks;
    if (tasks) tasks.pool = tasks.pool.filter((t) => t.cap === undefined || App.platform.hasCapability(t.cap as Capability));
    App.save = new Save(App.platform);
    App.save.load(App.config.eco, App.flags);
    // 云存档（docs/04 第 6 节）：试玩模式不接，加满的金币、技能不能推到云端。放在最后：前面哪步失败了整个重来，不会接两遍
    if (!App.flags.boost) App.save.attachCloud(App.platform);
    // Online levels: fetch the manifest and changed packs in the background, the player's current level first (docs/15)
    void App.levels.refresh(App.save.data.level);
  }
}
