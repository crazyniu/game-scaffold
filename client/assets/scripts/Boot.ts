// 启动：画布与相机 → 加载页（上面盖着工作室启动画面，studio/）→ 资源包（微信版从网上下）→ 平台、配置、存档 → 文案、字体、界面图 → 界面外壳 → 主页。
// 加载页见 docs/09：每一步按量占一段进度；哪步下载失败就停在那步，点「重试」从那步接着来。
// 唯一挂在场景里的脚本，界面全部由代码生成（docs/09）。
import { _decorator, Camera, Canvas, Color, Component, Game, Label, Layers, Node, ResolutionPolicy, UITransform, Widget, game, profiler, tween, view } from 'cc';
import { DEBUG } from 'cc/env';
import { GamePage } from './game/gameView';
import { ResultPage } from './game/result';
import { ResultLabPage } from './pages/resultLab';
import { HomePage } from './pages/home';
import { AdTestPage } from './pages/adtest';
import { LabPage } from './devtools/labPage';
import * as TestMode from './devtools/testMode';
import { lab } from './devtools/levelLab';
import { applyTier, labHooks } from './game/labHooks';
import * as Iap from './core/meta/iap';
import * as Lives from './core/meta/lives';
import { PlatformDebug } from './platform/platformDebug';
import { mockAdView } from './ui/mockAd';
import { CollectPage } from './pages/collect';
import { DailyPage } from './pages/daily';
import { LevelCardsPage } from './pages/levelCards';
import { LevelsPage } from './pages/levels';
import { RankPage } from './pages/rank';
import { TasksPage } from './pages/tasks';
import { WheelPage } from './pages/wheel';
import { ShopPage } from './pages/shop';
import { StorePage } from './pages/store';
import { LockPage } from './pages/lock';
import { App } from './services/app';
import { now, today } from './services/clock';
import { initAudio, sfx, startMusic } from './services/audio';
import { loadStrings, matchLanguage, onLanguage, tr } from './ui/i18n';
import { candyUi, fitLog, onUiTheme, setTapSound, setUiTheme } from './ui/kit';
import * as Popups from './ui/popups';
import { livesPopup, settingsPopup, switchLanguage } from './ui/popups';
import { closeAllPopups } from './ui/popup';
import { arriveHome, dailyGiftPopup } from './pages/side';
import { AchievementsPage } from './pages/achievements';
import { PicturesPage } from './pages/pictures';
import { GiftPage, MarketPage, ProfilePage } from './pages/sidePages';
import * as Flow from './game/flow';
import { ensureResources, gameFrames, loadBootBundle, loadFont, loadFrames, rewardFrames, startupFrames } from './ui/res';
import { LoadingView } from './ui/loading';
import { hideBanner } from './ui/banner';
import { loadPlatformConfig } from './platform/platformConfig';
import { Screen } from './ui/screen';
import { reportError, setErrorSink, ui } from './ui/shell';
import { showStudioSplash } from './studio/splash';
import { hasEngineSplash } from './platform/index';

const { ccclass } = _decorator;

/** 开局用哪种语言：设置里选过、并且这一端带这种语言就用它，否则按系统语言（docs/10 第 8 节） */
function startLanguage(): string {
  const langs = App.platform.languages;
  const saved = App.save.data.settings.lang;
  if (saved && langs.includes(saved)) return saved;
  return matchLanguage(App.platform.systemLanguage(), langs);
}

/** UI theme to start with (kit uiTheme): the one picked in settings when this build can switch, else home.json `theme` */
function startTheme(store: boolean): number {
  const home = App.config.home;
  const picked = App.save.data.settings.theme;
  return home.themeSwitch === true && !store && picked !== undefined ? picked : (home.theme ?? 2);
}

/** 设计分辨率：750×1334 竖屏，适配宽度（docs/09） */
const DESIGN_WIDTH = 750;
const DESIGN_HEIGHT = 1334;

/** 加载失败后隔几秒自动再试（第 1、2、3 次……，最后一个一直用）；前 SILENT_RETRIES 次不出失败页。
 * 启动时还读不到配置（配置就在要下载的资源里），所以写在这里 */
const RETRY_WAIT = [1, 2, 4, 5];
const SILENT_RETRIES = 3;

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

  protected override onLoad(): void {
    fitScreen();
    profiler.hideStats();
    const canvas = this.createCanvas();
    if (DEBUG) this.errorOverlay(canvas);
    const loading = new LoadingView(canvas);
    // 工作室启动画面（studio/README.md）：有引擎插屏的平台接着它画同一个画面（眨眼、淡出），微信自己淡入。每次冷启动一次
    // （onLoad 只跑一次，从后台切回不再出），盖在界面最上层（界面相机在两台 3D 相机之后画），和下面的加载并行、放完自己走。
    // 盖着的时候加载页的进度条不走，开始淡出时从 0 追上去（真实加载不等它）
    loading.hold();
    const reveal = (): void => loading.release();
    void showStudioSplash(canvas, hasEngineSplash(), reveal).then(reveal);
    loadBootBundle()
      .then((b) => loading.useBundle(b))
      .catch((e: unknown) => console.warn('boot 包读不出来', e));
    this.load(loading)
      .then(() => this.boot(canvas))
      .then(() => loading.finish())
      .catch((e: unknown) => {
        if (DEBUG) reportError('启动失败', e);
        console.error(e);
      });
  }

  /** 加载的几步（[进度占比, 做什么]）；失败停在那一步，显示「重试」，点了从那一步接着来 */
  private load(view: LoadingView): Promise<void> {
    let lang = 'zh_CN';
    const steps: [number, (p: (done: number, total: number) => void) => Promise<void>][] = [
      [0.04, () => ensureResources()],
      [
        0.04,
        async () => {
          await App.start();
          Screen.applyPlatform(App.platform);
          this.shape = Screen.measure(App.platform);
          lang = startLanguage();
          view.setLanguage(lang, App.platform.hasCapability('health_notice'));
          setUiTheme(startTheme((await loadPlatformConfig()).release === true));
          void loadPlatformConfig().then((c) => {
            view.setVersion(c.version);
            // 测试模式（设置标题 10 秒内连点 10 下，devtools/testMode.ts）：难度调试页、机器人代打、广告测试都藏在里面。
            // 上架包（./package.sh 打 IPA、AAB，platform.json 的 release）整个没有：不留隐藏功能，也不让代打在真广告位上刷展示；
            // 以前开过测试模式的手机装上架包也不认那个标记。game.json 的 levelLab 写 false 连别的包也没有难度调试页
            const store = c.release === true;
            TestMode.init(App.platform, !store);
            if (!store && c.levelLab !== false) lab.init(App.platform, applyTier);
          }).catch(() => undefined);
        },
      ],
      [0.02, () => loadStrings(lang)],
      [0.04, () => loadFont(lang).then(() => undefined)],
      [
        0.75,
        (p) => {
          return loadFrames([...startupFrames(), ...this.startupCards()], p);
        },
      ],
    ];
    let i = 0;
    let base = 0;
    // 下载失败自动重试（微信审核驳回过「打不开」：审核员的手机刚启动时微信报「offline mode」、
    // 资源一个都没下下来，停在失败页没人点重试）。前 SILENT_RETRIES 次不出失败页、进度条停着悄悄再试；
    // 之后出「网络不太好」和「重试」，后台照样隔一会儿自己再试，网络好了直接进游戏
    let fails = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let waiting = false;
    return new Promise((resolve) => {
      const retry = (): void => {
        if (!waiting) return;
        waiting = false;
        if (timer) clearTimeout(timer);
        timer = null;
        view.hideFail();
        next();
      };
      const next = (): void => {
        if (i >= steps.length) return resolve();
        const [w, run] = steps[i];
        run((done, total) => view.setProgress(base + (w * done) / Math.max(1, total)))
          .then(() => {
            fails = 0;
            base += w;
            view.setProgress(base);
            i++;
            next();
          })
          .catch((e: unknown) => {
            console.warn('加载失败', e);
            fails++;
            waiting = true;
            if (fails > SILENT_RETRIES) view.showFail(retry);
            timer = setTimeout(retry, RETRY_WAIT[Math.min(fails, RETRY_WAIT.length) - 1] * 1000);
          });
      };
      next();
    });
  }

  /** 首页出来之前读好的卡面：主页中间展示的、头像（其余卡面在首页出来后后台读） */
  private startupCards(): string[] {
    const { config, save } = App;
    const ids = config.ui.homeDeco.hero.map(([id]) => id);
    if (save.data.avatar) ids.push(save.data.avatar);
    return ids.map((id) => `card/${id}`);
  }

  /**
   * A new player's very first launch goes straight into the current level (docs/01 §5); every later launch opens on home
   * (owner 2026-12-10), even if the first level was not cleared. 试玩模式也一样（测试包看到的就是新玩家看到的）
   */
  private direct(): boolean {
    const { flags, save, config } = App;
    const { level } = save.data;
    return !flags.page && App.firstOpen && level <= (config.ui.directStart ?? 0) && level <= config.levelCount && Lives.canStart(save.data, config.eco, level, now());
  }

  private async boot(canvas: Node): Promise<void> {
    // 音效不挡启动：后台读，读到之前没声音
    void initAudio(this.node);
    setTapSound((n) => sfx(n));
    App.save.onFail = () => ui.toast(tr('SAVE_FAIL'));
    startMusic();
    // 充值（含付费去广告）：连商店、查价钱；收到付过款的就发货、马上存档（上次没走完的、恢复购买的也从这里来，哪一页都能到）。
    // 发货、记单号都改真存档（测试模式试玩用的临时存档开着也一样，回主页换回去时不能跟着丢），写进本机成了才回 true，
    // 平台这才结束这一笔；没写成留着，下次启动、回到前台再交过来，单号认得出就不重复发
    App.platform.iapStart(Iap.products(App.config.eco).map((p) => ({ id: p.id, price: p.price, keep: p.noAds })), (id, token) => {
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
    });
    const topActions = {
      coins: () => ui.go('shop'),
      lives: () => livesPopup(),
      settings: () => settingsPopup('home'),
      profile: () => ui.go('profile'),
    };
    ui.init(canvas, topActions);
    // 价钱查到了（常常比主页晚）：主页补上充值、去广告入口，充值页换成当地价钱；商城的入口建页面时定，下次进商城时重建
    App.platform.onIapChange = () => {
      ui.stale('shop');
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
      ui.rebuild(topActions);
      ui.go('home');
      ui.toast(tr('CLOUD_RESTORED'));
    };
    // 放在进第一页之前，这次打开的统计都带着它；加载途中就换上的云端存档也算在里面
    App.reportMaxLevel();
    // 广告拉到了 / 改了同意：已经打开的页面跟着重画（局内不重画）。只通知页面自己（Page.adsChanged），
    // 没有广告入口的页面覆盖成什么都不做。看广告的按钮不看拉没拉到（docs/01 第 7 节），弹窗不用管
    App.platform.onAdsChange = () => {
      if (ui.currentName !== 'game') ui.adsChanged();
    };
    // Back from background on home: the daily gift pops only if it hasn't popped in this launch yet (pages/side.ts arriveHome)；接着看几秒安全区变没变
    // 商店再查一次（启动时没连上的价钱、在后台付完的待付款）
    game.on(Game.EVENT_SHOW, () => {
      if (ui.currentName === 'home') void arriveHome(() => ui.refresh());
      this.look = LOOK_SECONDS;
      App.platform.iapRefresh();
    });
    // 调试平台：广告弹模拟广告页（docs/01）；机器人代打时照样弹（看得到广告节奏），模拟页自己关（ui/mockAd.ts）
    if (App.platform instanceof PlatformDebug) App.platform.view = mockAdView(() => ui.toasts);
    ui.register('home', () => new HomePage());
    ui.register('game', () => new GamePage());
    ui.register('result', () => new ResultPage());
    ui.register('lock', () => new LockPage());
    ui.register('shop', () => new ShopPage());
    ui.register('store', () => new StorePage());
    ui.register('collect', () => new CollectPage());
    ui.register('tasks', () => new TasksPage());
    // 主页左列的礼包、集市，头像进的个人资料页（pages/sidePages.ts）；页签栏里的排行榜（pages/rank.ts）
    ui.register('gift', () => new GiftPage());
    ui.register('market', () => new MarketPage());
    ui.register('profile', () => new ProfilePage());
    ui.register('achievements', () => new AchievementsPage());
    ui.register('pictures', () => new PicturesPage());
    ui.register('rank', () => new RankPage());
    ui.register('levels', () => (candyUi() ? new LevelCardsPage() : new LevelsPage()));
    ui.register('daily', () => new DailyPage());
    ui.register('wheel', () => new WheelPage());
    ui.register('adtest', () => new AdTestPage());
    ui.register('lab', () => new LabPage(labHooks));
    ui.register('resultlab', () => new ResultLabPage());
    onLanguage(() => ui.rebuild(topActions));
    // Theme switch in test builds (settings): every page redrawn in the other theme, like a language change
    onUiTheme(() => ui.rebuild(topActions));
    // 调试构建：控制台里 gsDebug.ui.go('tasks')、gsDebug.Popups.livesPopup() 直接打开页面、弹窗（截图审查用，./run.sh cdp eval）
    if (DEBUG) (globalThis as unknown as Record<string, unknown>).gsDebug = { ui, App, Popups, Flow, dailyGiftPopup, closeAllPopups, fitLog, setLanguage: switchLanguage };
    // 调试：直接进关（./run.sh level N、./run.sh auto）；没给关卡号就进当前关
    // Route first launch without writing or uploading the current gameplay snapshot.
    App.firstOpen = App.save.recordLaunch();
    if (App.flags.play) ui.go('game', { level: App.flags.level > 0 ? App.flags.level : App.save.data.level });
    else if (App.flags.page) ui.go(App.flags.page);
    else if (this.direct()) Flow.startLevel(App.save.data.level);
    else ui.go('home');
    // 从脚本开始跑到第一页出来用了几秒：低端机加载慢会让人还没开局就走（docs/05 第 7 节）
    App.platform.track('app_ready', { seconds: Math.round((globalThis.performance?.now() ?? 0) / 100) / 10 });
    // 首页用不到的大图和卡面：首页出来以后在后台接着读，先读局内的，再读结算、开箱用的。
    // 读不下来的用到时再读（进关前 gameView 会等局内的图）
    const later = (keys: string[]) => loadFrames(keys).catch((e: unknown) => console.warn('后台读图没读完，用到时再读', e));
    void later([...gameFrames(), ...App.config.cards.map((c) => `card/${c.id}`)]).then(() => later(rewardFrames()));
    // 顶栏的生命倒计时、无限生命每秒走一次；过了零点开着的页面换到新的一天（每日挑战、任务、抽奖、礼包红点）
    let day = today();
    // 加载途中变过的也看得到：版面是按加载时量的排的
    this.look = LOOK_SECONDS;
    tween(this.node)
      .repeatForever(
        tween(this.node)
          .delay(1)
          .call(() => {
            if (App.save.tryRestore()) return;
            this.watchScreen(topActions);
            if (today() !== day) {
              day = today();
              ui.refresh();
            } else if (ui.topbar.node.active) ui.topbar.refresh();
          }),
      )
      .start();
  }

  /**
   * 窗口大小、安全区变了就重排（折叠屏开合、分屏、电脑上拉窗口、换导航方式）：平时每秒只看一眼窗口大小；
   * 窗口变了、或者刚回到前台，再看几秒安全区。停下来了（连着两秒一样）、界面也闲着（ui.canRelayout）才动手
   */
  private watchScreen(topActions: Parameters<typeof ui.relayout>[0]): void {
    const f = view.getFrameSize();
    const size = `${f.width}x${f.height}`;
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
    ui.relayout(topActions);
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
    const g = globalThis as unknown as { addEventListener?: (t: string, f: (e: { error?: unknown; reason?: unknown; message?: string }) => void) => void };
    g.addEventListener?.('error', (e) => reportError('error', e.error ?? e.message));
    g.addEventListener?.('unhandledrejection', (e) => reportError('promise', e.reason));
  }
}
