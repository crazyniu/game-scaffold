// 全局服务的入口：平台、配置、存档。启动时 Boot 调 App.start()，之后界面层从这里取。
import type { PlatformBase } from '../platform/platformBase';
import { thePlatform } from '../platform/index';
import * as Features from '../core/meta/features';
import * as Review from '../core/meta/review';
import { testOpen, testOpenAvailable } from '../core/meta/testOpen';
import { DEBUG } from 'cc/env';
import * as Round from '../core/play/round';
import * as TestMode from '../devtools/testMode';
import { today } from './clock';
import { Config, loadBundledJson } from './config';
import { loadPlatformConfig } from '../platform/platformConfig';
import { ErrorReporter } from './errorReport';
import { LevelStore } from './levels';
import { LaunchFlags, parseLaunch } from './launch';
import { reportMaxLevel } from './maxLevel';
import { trackAbandoned } from './run';
import { Save } from './save';

/** The tester's switch "everything open", kept on the device (not in the save) */
const OPEN_ON_KEY = 'test_open_on';

/** 平台初始化（只做一次；失败了清掉，加载页重试时再来） */
let platformReady: Promise<void> | null = null;
/** The App.start that is running now (cleared when it ends or fails) */
let starting: Promise<void> | null = null;
/** 出错报统计 app_error（docs/05 第 7 节） */
const errors = new ErrorReporter(() => thePlatform());

export class App {
  static platform: PlatformBase;
  static config: Config;
  static save: Save;
  static flags: LaunchFlags;
  /** This launch is the player's very first one (Boot records the local launch marker before the first page) */
  static firstOpen = false;
  /** The day this launch began: the rating card never comes on the first one, even past midnight (core/meta/review.ts) */
  static launchDay = -1;
  /** Level files and the level total (online levels, docs/15; pass-through to the package when the game has none) */
  static levels: LevelStore;

  /** Everything is open: the web's trial mode, or a test build whose tester switched it on (core/meta/testOpen.ts) */
  static openAll = false;
  /** This build can open everything, so Settings carries the hidden switch (hold the version) */
  static canOpenAll = false;
  private static openSource = { storeRelease: true, testBuild: false, urlOpen: false };

  static switchTestOpen(): void {
    App.platform.saveData(OPEN_ON_KEY, App.platform.loadData(OPEN_ON_KEY) === '1' ? '' : '1');
    App.applyTestOpen();
  }

  private static applyTestOpen(): void {
    App.canOpenAll = testOpenAvailable(App.openSource);
    const on = App.openSource.urlOpen || App.platform.loadData(OPEN_ON_KEY) === '1';
    App.openAll = App.flags.boost || testOpen({ ...App.openSource, switchedOff: !on });
    Features.setOpenAll(App.openAll);
  }

  /** A statistic; works from the first line of the loading page on */
  static track(event: string, params: Record<string, unknown> = {}): void {
    thePlatform().track(event, params);
  }

  /** 出了错报一条 app_error：stage 是出在哪一步。去重、限条数、不带玩家信息都在 services/errorReport.ts */
  static trackError(stage: string, e: unknown): void {
    errors.report(stage, e);
  }

  /**
   * 能点开的最高一关：平时是存档进度；试玩模式（./run.sh 不带 real）所有关都能点开，进度本身不改
   * （run.sh 里所有关卡都解锁）
   */
  static reach(): number {
    return App.openAll ? Math.max(App.save.data.level, App.config.levelCount) : App.save.data.level;
  }

  /** 报最高关：打开游戏、过了主线关、换上云端存档时调。试玩模式、机器人代打、测试模式（测试包里用的是临时存档）不报 */
  static reportMaxLevel(): void {
    if (App.flags.boost || App.flags.autoplay || App.save.inSandbox || TestMode.isOn()) return;
    // 存档里的 level 是接着要打的那一关
    reportMaxLevel(App.platform, App.save.data.level - 1);
  }

  /**
   * Platform, configuration, save. Only one runs at a time: when the loading page takes it for stuck and calls again (Boot), it waits for the
   * one already running. Two of them would make two saves and connect the cloud twice, the later one throwing the first away
   */
  static start(): Promise<void> {
    if (!starting) {
      const run = App.run();
      starting = run;
      const clear = (): void => {
        if (starting === run) starting = null;
      };
      run.then(clear, clear);
    }
    return starting;
  }

  private static async run(): Promise<void> {
    App.platform = thePlatform();
    // 只初始化一次：加载页重试这一步（比如后面的配置没读下来）时不再重复向原生注册监听和初始化广告
    if (!platformReady) {
      platformReady = App.platform.init();
      platformReady.catch(() => (platformReady = null));
    }
    await platformReady;
    // A native test package takes launch flags too, once, from its save (platformNative.launchQuery)
    const query = App.platform.launchQuery();
    App.flags = parseLaunch(query, DEBUG || Object.keys(query).length > 0);
    App.config = new Config();
    await App.config.load();
    const built = await loadPlatformConfig();
    App.levels = new LevelStore(App.platform, built.onlineLevels, (name) => loadBundledJson(`config/levels/${name}`));
    // 试玩包（game_ui.json 的 playtest，给主人真机测关卡用）：和网页试玩一样金币、技能加满、所有关都能点；上架包不许开（tools/native/apply.mjs 会拦）
    if (App.config.ui.playtest) App.flags = { ...App.flags, boost: true };
    App.openSource = { storeRelease: built.storeRelease === true, testBuild: App.platform.testCheats() || built.testOpen === true, urlOpen: App.flags.open };
    App.applyTestOpen();
    App.save = new Save(App.platform);
    App.save.load(App.config.eco, App.flags);
    const save = App.save.data;
    // Remains of a level that can't go on (written by another version, or half gone)
    if (!Round.pending(save) && (save.playing !== 0 || save.round)) Round.clear(save);
    App.launchDay = today();
    Review.noteLaunch(save, App.launchDay);
    // Cloud save (docs/04 §6), not in the playtest: its filled-up coins must never get there. Last: a step that fails before starts all of
    // this again, and it must not be connected twice
    if (!App.flags.boost && App.platform.hasCapability('cloud_save')) App.save.attachCloud(App.platform, { pending: Round.pending, abandon: trackAbandoned });
    // Online levels: the manifest and the changed packs come in the background, the player's current level first (docs/15). Never waited for:
    // the game starts with the levels in the package or in the cache, and open pages draw again when more arrive (Boot, App.levels.onChange)
    void App.levels.refresh(App.save.data.level);
  }
}
