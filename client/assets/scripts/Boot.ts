// 启动：画布与相机 → 加载页（上面盖着工作室启动画面，studio/）→ 平台、配置、存档 → 字体、文案、界面图 → 搭第一页 → 加载页淡出。
// 加载页见 docs/09：每一步按量占一段进度；哪步下载失败、卡住不动就停在那步，点「重试」从那步接着来；搭界面出了错也停在加载页、出「重试」。
// The first page is complete under the loading page (a new player's first level too, Shell.coverUp); online levels are never waited for.
// 每一段走到了记一条统计，出错另记 app_error（docs/05 第 7 节）。
// 唯一挂在场景里的脚本，界面全部由代码生成（docs/09）。
import { _decorator, Camera, Canvas, Color, Component, Game, Label, Layers, Node, ResolutionPolicy, UITransform, Widget, game, profiler, sys, tween, view } from 'cc';
import { DEBUG } from 'cc/env';
import { GamePage } from './game/gameView';
import { ResultPage } from './game/result';
import { HomePage } from './pages/home';
import { AdTestPage } from './pages/adtest';
import { LabPage } from './devtools/labPage';
import * as TestMode from './devtools/testMode';
import { lab } from './devtools/levelLab';
import { applyTier, labHooks } from './game/labHooks';
import * as Iap from './core/meta/iap';
import { PlatformDebug } from './platform/platformDebug';
import { mockAdView } from './ui/mockAd';
import { ChapterPage } from './pages/chapter';
import { LevelsPage } from './pages/levels';
import { StorePage } from './pages/store';
import { App } from './services/app';
import { nextLevel, pendingRun } from './services/run';
import { today } from './services/clock';
import { initAudio, resumeMusic, sfx, startMusic } from './services/audio';
import { stallWatch } from './services/stall';
import { captureScreen } from './services/shot';
import { findLanguage, loadStrings, matchLanguage, onLanguage, tr } from './ui/i18n';
import { forgetHiddenShapes } from './ui/drawn';
import { fitLog, setTapSound } from './ui/kit';
import * as Popups from './ui/popups';
import { switchLanguage } from './ui/popups';
import { closeAllPopups } from './ui/popup';
import { arriveHome, dailyGiftPopup } from './pages/dailyGift';
import { GiftPage } from './pages/gifts';
import { MarketPage } from './pages/market';
import * as Flow from './game/flow';
import { gameFrames, loadBootBundle, loadFont, loadFrames, resultFrames, startupFrames } from './ui/res';
import { LoadingView } from './ui/loading';
import { hideBanner } from './ui/banner';
import { thePlatform } from './platform/index';
import { loadPlatformConfig } from './platform/platformConfig';
import { Screen } from './ui/screen';
import { reportError, setErrorSink, ui } from './ui/shell';
import { showStudioSplash } from './studio/splash';

const { ccclass } = _decorator;

/** 开局用哪种语言：设置里选过、并且这一端带这种语言就用它，否则按系统语言（docs/10 第 8 节） */
function startLanguage(): string {
  const langs = App.platform.languages;
  // ?lang= (debug builds) wins over the saved choice
  const forced = findLanguage(App.flags.lang, langs);
  if (forced) return forced;
  const saved = App.save.data.settings.lang;
  if (saved && langs.includes(saved)) return saved;
  return matchLanguage(App.platform.systemLanguage(), langs);
}

/** 设计分辨率：750×1334 竖屏，适配宽度（docs/09） */
const DESIGN_WIDTH = 750;
const DESIGN_HEIGHT = 1334;

/** 加载失败后隔几秒自动再试（第 1、2、3 次……，最后一个一直用）；前 SILENT_RETRIES 次不出失败页。
 * 启动时还读不到配置（配置就在要下载的资源里），所以写在这里 */
const RETRY_WAIT = [1, 2, 4, 5];
const SILENT_RETRIES = 3;
/**
 * 加载的某一步这么多秒没有一点动静（读图那一步每读完一张都算动静；只算在前台跑着的时间）就当它卡住了：马上出提示，当失败重试。
 * 只管读不下来、不管不回来的话，哪一步的回调没回，进度条就一直停着，没有提示也没有出路
 */
const STALL_SECONDS = 20;
/** The loading page waits this many seconds at most for the first page to stand (a level that is still being read goes on without it) */
const FIRST_PAGE_SECONDS = 10;

/** 从脚本开始跑到现在几秒（一位小数），统计用 */
function sinceStart(): number {
  return Math.round((globalThis.performance?.now() ?? 0) / 100) / 10;
}

function windowSize(): string {
  const f = view.getFrameSize();
  return `${f.width}x${f.height}`;
}

/** 按现在的窗口定设计分辨率，量屏幕和引擎给的安全区 */
function fitScreen(): void {
  view.setDesignResolutionSize(DESIGN_WIDTH, DESIGN_HEIGHT, Screen.wide() ? ResolutionPolicy.FIXED_HEIGHT : ResolutionPolicy.FIXED_WIDTH);
  Screen.init();
}

/** 回到前台以后接着看几秒安全区变没变（换导航方式、折叠以后，系统要过一会儿才给新的值） */
const LOOK_SECONDS = 3;

@ccclass('Boot')
export class Boot extends Component {
  /** 现在的版面是按哪种窗口、安全区排的（Screen.measure） */
  private shape = '';
  /** 上一秒看到的新样子：连着两秒一样才算停下来了 */
  private nextShape = '';
  private frame = '';
  /** 还要看几秒 */
  private look = 0;
  /** boot 试了几次（出错后点「重试」再来） */
  private tries = 0;
  /** boot 里只能做一次的那几样做过了哪些（出错重来时不重复做） */
  private wired = new Set<string>();
  /** 界面搭好了（boot 走完）；搭到一半出错、拆掉以后是 false：只接一次的那些监听这时不动界面 */
  private live = false;

  protected override onLoad(): void {
    this.fit();
    profiler.hideStats();
    const canvas = this.createCanvas();
    if (DEBUG && sys.isBrowser) forgetHiddenShapes();
    if (DEBUG) this.errorOverlay(canvas);
    // 没接住的错误：正式包里也报一条统计（docs/05 第 7 节）；调试构建另外画在屏幕顶上。平台还没初始化，这几样不靠初始化
    const early = thePlatform();
    early.watchErrors(reportError);
    App.track('load_start');
    const loading = new LoadingView(canvas, matchLanguage(early.systemLanguage(), early.languages), early.languages[0]);
    // 工作室启动画面（studio/README.md）：接着引擎插屏画同一个画面（眨眼、淡出）。每次冷启动一次
    // （onLoad 只跑一次，从后台切回不再出），盖在界面最上层（界面相机在两台 3D 相机之后画），和下面的加载并行、放完自己走。
    // 盖着的时候加载页的进度条不走，开始淡出时从 0 追上去（真实加载不等它）
    loading.hold();
    const reveal = (): void => loading.release();
    void showStudioSplash(canvas, reveal).then(reveal, reveal);
    loadBootBundle()
      .then((b) => loading.useBundle(b))
      .catch((e: unknown) => console.warn('boot 包读不出来', e));
    void this.startUp(canvas, loading);
  }

  /** 加载 → 搭第一页 → 收起加载页 */
  private async startUp(canvas: Node, loading: LoadingView): Promise<void> {
    await this.load(loading);
    App.track('load_done', { seconds: sinceStart() });
    for (;;) {
      try {
        this.boot(canvas);
        break;
      } catch (e) {
        // 搭界面出了错：拆掉搭了一半的界面，出提示和「重试」，点了从头再搭（不能停在 100% 上没有出路）
        this.unboot();
        const again = new Promise<void>((retry) => loading.showFail(retry, 'BOOT_ERROR'));
        // 调试构建画在屏幕顶上的错误要盖在加载页上面，所以放在出提示之后
        reportError('boot', e);
        await again;
      }
    }
    await Promise.race([ui.pageReady(), new Promise<void>((done) => setTimeout(done, FIRST_PAGE_SECONDS * 1000))]);
    await loading.finish(() => ui.uncover());
    if (App.save.restoredEarly) ui.toast(tr('CLOUD_RESTORED'));
    // 从脚本开始跑到玩家看见第一页用了几秒：低端机加载慢会让人还没开局就走（docs/05 第 7 节）
    App.track('app_ready', { seconds: sinceStart(), page: ui.currentName });
    // 首页用不到的大图：第一页出来以后在后台接着读，先读局内的，再读结算用的。
    // 读不下来的用到时再读（进关前 gameView 会等局内的图）
    const later = (keys: string[]) => loadFrames(keys).catch((e: unknown) => console.warn('后台读图没读完，用到时再读', e));
    void later([...gameFrames(), ...App.config.ui.pieces]).then(() => later(resultFrames()));
  }

  /** Lays out for the window of now and notes which one that was */
  private fit(): void {
    fitScreen();
    this.frame = windowSize();
  }

  /**
   * 加载的几步（[名字, 进度占比, 做什么]）；失败、卡住都停在那一步，显示「重试」，点了从那一步接着来。
   * 每一步都可能被叫第二遍（上一遍卡住没回来），所以要能重复做：读过的资源引擎不会再读，App.start 自己只跑一份
   */
  private load(view: LoadingView): Promise<void> {
    let lang = 'en';
    let hung = false;
    const steps: [string, number, (p: (done: number, total: number) => void) => Promise<void>][] = [
      [
        'app',
        0.08,
        async () => {
          await App.start();
          // The window changed since onLoad (foldable opened, split screen entered while the game starts): `shape` below would call the
          // old layout one for the window of now, and it stayed wrong for good
          if (windowSize() !== this.frame) this.fit();
          Screen.applyPlatform(App.platform);
          this.shape = Screen.measure(App.platform);
          lang = startLanguage();
          view.setLanguage(lang);
          const c = await loadPlatformConfig();
          view.setVersion(c.version);
          // 测试模式（设置标题 10 秒内连点 10 下，devtools/testMode.ts）：难度调试页、机器人代打、广告测试都藏在里面。
          // 上架包（./package.sh 打 IPA、AAB，platform.json 的 storeRelease）整个没有：不留隐藏功能，也不让代打在真广告位上刷展示；
          // 以前开过测试模式的手机装上架包也不认那个标记。game.json 的 levelLab 写 false 连别的包也没有难度调试页
          const test = c.storeRelease !== true && c.testMode !== false;
          TestMode.init(App.platform, test);
          if (test && c.levelLab !== false) lab.init(App.platform, applyTier);
        },
      ],
      ['font', 0.04, () => loadFont(lang).then(() => undefined)],
      ['strings', 0.02, () => loadStrings(lang)],
      [
        'frames',
        0.75,
        (p) => {
          // ?fail=hang: the first time this step does not come back
          if (App.flags.fail === 'hang' && !hung) {
            hung = true;
            return new Promise<void>(() => undefined);
          }
          // A new device has nothing of its own yet: its cloud copy may come while the pictures load, so the player never sees level 1 first.
          // A later answer is taken on home (App.save.tryRestore)
          const cloud = App.save.cloudUnknown ? App.save.cloudReady(App.config.ui.cloud.bootWait) : null;
          return loadFrames(startupFrames(), p).then(() => cloud ?? undefined);
        },
      ],
    ];
    let i = 0;
    let base = 0;
    // 读失败自动重试。前 SILENT_RETRIES 次不出失败页、进度条停着悄悄再试；
    // 之后出「网络不太好」和「重试」，后台照样隔一会儿自己再试，网络好了直接进游戏。
    // 卡住不动的（STALL_SECONDS 秒没动静）已经等了很久：马上出提示，同样隔一会儿自己再试
    let fails = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let waiting = false;
    const calm = (): void => {
      waiting = false;
      if (timer) clearTimeout(timer);
      timer = null;
    };
    return new Promise((resolve) => {
      /** 再试一次：玩家点的「重试」（提示已经收了）、到点自动试的（提示留着，不一闪一闪） */
      const retry = (): void => {
        if (!waiting) return;
        calm();
        next();
      };
      /** 这一步成了：往下走。之前在等重试、出着提示的一起收掉 */
      const advance = (): void => {
        calm();
        view.hideFail();
        fails = 0;
        base += steps[i][1];
        view.setProgress(base);
        i++;
        next();
      };
      const failed = (name: string, e: unknown, stalled: boolean): void => {
        console.warn(`加载失败（${name}）`, e);
        App.trackError(`load_${name}`, e);
        fails++;
        waiting = true;
        if (stalled || fails > SILENT_RETRIES) view.showFail(retry, stalled ? 'BOOT_ERROR' : 'BOOT_FAIL');
        timer = setTimeout(retry, RETRY_WAIT[Math.min(fails, RETRY_WAIT.length) - 1] * 1000);
      };
      const next = (): void => {
        if (i >= steps.length) return resolve();
        const step = i;
        const [name, w, run] = steps[step];
        /** 这一遍已经算过失败（报了错或当它卡住了）：之后它又成了照样算数，再失败不重复算 */
        let over = false;
        const fail = (e: unknown, stalled: boolean): void => {
          if (step !== i || over) return;
          over = true;
          failed(name, e, stalled);
        };
        // 只算在前台跑着的时间：切到后台再回来，人不在的那一段不当成卡住（services/stall.ts）
        const watch = stallWatch(STALL_SECONDS, () => fail(new Error('timeout'), true));
        run((done, total) => {
          if (step !== i) return;
          watch.alive();
          view.setProgress(base + (w * done) / Math.max(1, total));
        }).then(
          () => {
            watch.stop();
            // 这一步可能跑了两遍（上一遍卡住后又叫了一遍）：先回来的那遍往下走，后回来的不管
            if (step === i) advance();
          },
          (e: unknown) => {
            watch.stop();
            fail(e, false);
          },
        );
      };
      next();
    });
  }

  /**
   * A new player's very first launch goes straight into the current level (docs/01 §5); every later launch opens on home
   * (owner 2026-12-10), even if the first level was not cleared. 试玩模式也一样（测试包看到的就是新玩家看到的）
   */
  private direct(): boolean {
    const { flags, save, config } = App;
    const { level } = save.data;
    return !flags.page && App.firstOpen && level <= (config.ui.directStart ?? 0) && level <= config.levelCount;
  }

  /** boot 里只能做一次的事：出错重来时做过的不再做（加两遍监听、两个音源） */
  private once(key: string, f: () => void): void {
    if (this.wired.has(key)) return;
    f();
    this.wired.add(key);
  }

  /** boot 搭到一半出了错：拆掉搭了一半的界面；接在存档、平台上的回调要用界面，也先摘掉（重来时 boot 再接上） */
  private unboot(): void {
    this.live = false;
    ui.reset();
    App.save.onFail = null;
    App.save.canRestore = () => false;
    App.save.onRestore = () => undefined;
    App.save.onCarry = null;
    App.platform.onAdsChange = () => undefined;
    App.platform.calm = () => false;
    App.platform.onIapChange = () => undefined;
  }

  /** 搭界面、打开第一页。中途抛错由 startUp 接住；可以从头再来一遍 */
  private boot(canvas: Node): void {
    this.tries++;
    // 音效不挡启动：后台读，读到之前没声音
    this.once('audio', () => void initAudio(this.node));
    setTapSound((n) => sfx(n));
    App.save.onFail = () => ui.toast(tr('SAVE_FAIL'));
    startMusic();
    ui.init(canvas);
    // The first page builds itself under the loading page; what the player should see begin waits until that fades
    ui.coverUp();
    // 充值（含付费去广告）：连商店、查价钱；收到付过款的就发货、马上存档（上次没走完的、恢复购买的也从这里来，哪一页都能到）。
    // 发货、记单号都改真存档（测试模式试玩用的临时存档开着也一样，回主页换回去时不能跟着丢），写进本机成了才回 true，
    // 平台这才结束这一笔；没写成留着，下次启动、回到前台再交过来，单号认得出就不重复发
    this.once('iap', () => App.platform.iapStart(Iap.products(App.config.eco).map((p) => ({ id: p.id, price: p.price, keep: p.noAds })), (id, token) => {
      const save = App.save;
      if (!Iap.find(App.config.eco, id)) return false;
      const got = Iap.deliver(save.realData, App.config.eco, id, token);
      if (got) {
        // 临时存档那份也加上，界面上马上看得到
        if (save.inSandbox) Iap.grant(save.data, App.config.eco, id);
        // 去广告：正露着的横幅马上收起
        if (got.noAds) hideBanner();
        App.platform.track('iap_done', { product: id });
        if (ui.currentName !== 'game') ui.refresh();
      }
      return save.commit();
    }));
    // 价钱查到了（常常比主页晚）：主页补上充值、去广告入口，充值页换成当地价钱
    App.platform.onIapChange = () => {
      if (ui.currentName !== 'game') ui.refresh();
    };
    // 云端的存档比本机的好（重装、换手机）：局内和结算页不换，回到别的页面时（下面每秒查一次）换上，页面全部重画回主页
    App.save.canRestore = () => ui.currentName !== 'game' && ui.currentName !== 'result';
    App.save.onCarry = () => {
      // 从别的设备带来了去广告：正露着的横幅收起
      if (App.save.data.noAds) hideBanner();
      if (ui.currentName !== 'game') ui.refresh();
    };
    App.save.onRestore = () => {
      App.reportMaxLevel();
      ui.rebuild();
      ui.go('home');
      ui.toast(tr('CLOUD_RESTORED'));
    };
    // 放在进第一页之前，这次打开的统计都带着它；加载途中就换上的云端存档也算在里面
    App.reportMaxLevel();
    // Online levels (docs/15): a new manifest or packs that arrived change the level total; open pages draw again at once
    this.once('levels', () =>
      App.levels.onChange(() => {
        if (this.live && ui.currentName !== 'game' && ui.currentName !== 'result') ui.refresh();
      }),
    );
    // 广告拉到了 / 改了同意：已经打开的页面跟着重画（局内不重画）。只通知页面自己（Page.adsChanged），
    // 没有广告入口的页面覆盖成什么都不做。看广告的按钮不看拉没拉到（docs/01 第 7 节），弹窗不用管
    App.platform.onAdsChange = () => {
      if (ui.currentName !== 'game') ui.adsChanged();
    };
    App.platform.calm = () => ui.calm;
    // Back from background on home: the daily gift pops only if it hasn't popped in this launch yet (pages/side.ts arriveHome)；接着看几秒安全区变没变
    // 商店再查一次（启动时没连上的价钱、在后台付完的待付款）
    this.once('front', () => {
      // 切到后台（可能接着被系统杀掉）：再写一次，写档失败的那段时间的进度也不丢
      game.on(Game.EVENT_HIDE, () => {
        if (this.live) ui.hidden();
        App.save.write();
      });
      game.on(Game.EVENT_SHOW, () => {
        // 系统在后台可能停了音乐
        resumeMusic();
        App.platform.iapRefresh();
        this.look = LOOK_SECONDS;
        if (this.live && ui.currentName === 'home') void arriveHome(() => ui.refresh());
      });
    });
    // 调试平台：广告弹模拟广告页（docs/01）；机器人代打时照样弹（看得到广告节奏），模拟页自己关（ui/mockAd.ts）
    if (App.platform instanceof PlatformDebug) App.platform.view = mockAdView(() => ui.toasts);
    ui.register('home', () => new HomePage());
    ui.register('game', () => new GamePage());
    ui.register('result', () => new ResultPage());
    ui.register('store', () => new StorePage());
    // 主页左列的礼包、集市（pages/sidePages.ts）
    ui.register('gift', () => new GiftPage());
    ui.register('market', () => new MarketPage());
    ui.register('levels', () => new LevelsPage());
    ui.register('chapter', () => new ChapterPage());
    if (TestMode.isAvailable()) {
      ui.register('adtest', () => new AdTestPage());
      ui.register('lab', () => new LabPage(labHooks));
    }
    this.once('language', () => onLanguage(() => this.live && ui.rebuild()));
    // 调试构建：控制台里 gsDebug.ui.go('market')、gsDebug.Popups.settingsPopup('home') 直接打开页面、弹窗（截图审查用，./run.sh cdp eval）
    if (DEBUG) (globalThis as unknown as Record<string, unknown>).gsDebug = { ui, App, Popups, Flow, dailyGiftPopup, closeAllPopups, fitLog, setLanguage: switchLanguage };
    // 调试：直接进关（./run.sh level N、./run.sh auto）；没给关卡号就进当前关
    // Route first launch without writing or uploading the current gameplay snapshot.
    this.once('launch', () => (App.firstOpen = App.save.recordLaunch()));
    const run = pendingRun();
    if (App.flags.play) ui.go('game', { level: App.flags.level > 0 ? App.flags.level : nextLevel() });
    else if (App.flags.page && App.flags.pageAt > 0) {
      ui.go('home');
      setTimeout(() => ui.go(App.flags.page), App.flags.pageAt * 1000);
    } else if (App.flags.page) ui.go(App.flags.page);
    // The game was closed in the middle of a level: it goes on there
    else if (run?.moved) Flow.startLevel(run.level);
    else if (this.direct()) Flow.startLevel(App.save.data.level);
    else ui.go('home');
    // Test packages: the screen as a file a few seconds later, for the Mac to copy off the phone (services/shot.ts)
    if (App.flags.shot > 0) setTimeout(() => void captureScreen('shot').then((f) => console.warn('shot', f || 'failed')), App.flags.shot * 1000);
    // ?fail=boot: the first try goes wrong here, to see the way out
    if (App.flags.fail === 'boot' && this.tries === 1) throw new Error('fail=boot');
    this.live = true;
    this.once('second', () => this.everySecond());
  }

  private everySecond(): void {
    // 过了零点开着的页面换到新的一天（每日礼包、集市、礼包红点）
    let day = today();
    // 加载途中变过的也看得到：版面是按加载时量的排的
    this.look = LOOK_SECONDS;
    tween(this.node)
      .repeatForever(
        tween(this.node)
          .delay(1)
          .call(() => {
            if (!this.live || App.save.tryRestore()) return;
            this.watchScreen();
            if (today() !== day) {
              day = today();
              ui.refresh();
            }
          }),
      )
      .start();
  }

  /**
   * 窗口大小、安全区变了就重排（折叠屏开合、分屏、电脑上拉窗口、换导航方式）：平时每秒只看一眼窗口大小；
   * 窗口变了、或者刚回到前台，再看几秒安全区。停下来了（连着两秒一样）、界面也闲着（ui.canRelayout）才动手
   */
  private watchScreen(): void {
    const size = windowSize();
    if (this.frame !== '' && size !== this.frame) this.look = LOOK_SECONDS;
    this.frame = size;
    if (this.look <= 0) return;
    const now = Screen.measure(App.platform);
    if (now === this.shape) {
      this.look--;
      return;
    }
    if (now !== this.nextShape) {
      this.nextShape = now;
      return;
    }
    if (!ui.canRelayout) return;
    fitScreen();
    Screen.applyPlatform(App.platform);
    this.shape = Screen.measure(App.platform);
    this.nextShape = '';
    ui.relayout();
  }

  private createCanvas(): Node {
    const canvasNode = new Node('Canvas');
    canvasNode.layer = Layers.Enum.UI_2D;
    canvasNode.addComponent(UITransform);
    this.node.scene.addChild(canvasNode);
    const cameraNode = new Node('UICamera');
    cameraNode.layer = Layers.Enum.UI_2D;
    cameraNode.setPosition(0, 0, 1000);
    canvasNode.addChild(cameraNode);
    const camera = cameraNode.addComponent(Camera);
    camera.projection = Camera.ProjectionType.ORTHO;
    camera.visibility = Layers.Enum.UI_2D;
    camera.clearFlags = Camera.ClearFlag.SOLID_COLOR;
    camera.clearColor = new Color(18, 74, 160, 255);
    camera.near = 1;
    camera.far = 2000;
    const canvas = canvasNode.addComponent(Canvas);
    canvas.cameraComponent = camera;
    const widget = canvasNode.addComponent(Widget);
    widget.isAlignTop = widget.isAlignBottom = widget.isAlignLeft = widget.isAlignRight = true;
    widget.top = widget.bottom = widget.left = widget.right = 0;
    return canvasNode;
  }

  /** 调试构建：没接住的错误画在屏幕顶上，截图就能看到 */
  private errorOverlay(canvas: Node): void {
    const n = new Node('errors');
    n.layer = Layers.Enum.UI_2D;
    const t = n.addComponent(UITransform);
    t.setContentSize(Screen.W - 20, 10);
    t.setAnchorPoint(0.5, 1);
    canvas.addChild(n);
    n.setPosition(0, Screen.H / 2 - 10, 0);
    const l = n.addComponent(Label);
    l.fontSize = 20;
    l.lineHeight = 24;
    l.color = new Color(255, 60, 60, 255);
    l.overflow = Label.Overflow.RESIZE_HEIGHT;
    l.enableWrapText = true;
    l.string = '';
    const lines: string[] = [];
    setErrorSink((msg) => {
      lines.push(msg);
      l.string = lines.slice(-4).join('\n');
      n.setSiblingIndex(canvas.children.length - 1);
    });
  }
}
