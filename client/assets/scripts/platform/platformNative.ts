// iOS / Android 原生实现（docs/04 第 5 节）：两端共用这一份，经 Cocos 的 jsbBridgeWrapper 和原生代码收发事件。
// 原生那头在 client/native/engine/ios/game/GameBridge.mm 和 client/native/engine/android/app/src/com/cocos/game/GameBridge.java，
// 两边实现同一组事件（下面 EV），参数和回复都是 JSON 字符串。
//
//   脚本 → 原生                         原生 → 脚本
//   game.init    {ads: 广告位}             game.ads      {ready: 激励视频能播了没有, started: 广告 SDK 起来了（插屏、横幅能请求）, off: 这一版没有广告（没配广告位、包里没有 SDK）,
//                                                         consent: false = 用户没同意（或改成不同意），请求不了广告}
//                                          game.consent  {privacy: 要不要「隐私选项」入口（UMP 说需要才给，欧洲等地）}
//                                          game.adfail   {format: rewarded | interstitial | banner | consent | consent_form, code: 错误码, msg}（拉广告失败，记埋点 ad_load_fail）
//   game.rewarded {placement}              game.rewarded {result: done | skipped | not_ready | show_failed}（关掉时回；没拉好、没播成马上回）
//   game.interstitial {placement}          game.interstitial {shown: 播出来了没有}（关掉了，或者没播成）
//   game.interload {}（插屏没拉好就催一次）  game.inter    {ready: 插屏拉好了没有}
//   game.banner  {load: true}（后台拉，不显示）、{show: true | false}
//                                          game.banner   {space: 拉好了，上沿离屏幕底边占屏幕高的几分之几；0 = 没拉到}
//   game.vibrate {kind}
//   game.review  {} (the system's own rating card; no reply)
//   game.cloudsignin {} (Android: the Play Games sign-in, shown once in a player's life)
//                                          game.cloudsignin {asked: the screen came up now, ok: signed in now, before: asked at an earlier time}
//   game.consentask {} (asks for the consent again after a failure, showing nothing)
//   game.consentshow {} (shows the form or iOS's tracking question that waits)
//                                          game.consentround {state: failed | waiting | settled, ads: consent from now or before allows ads} (the end of every question, the one of the start too; core/consentRetry.ts)
//   game.adsReload {} (requests the missing ads now, not after the pause of their last failure; no reply)
//   game.privacy {}（打开隐私选项：欧洲等地的广告同意设置）  game.privacy {ok: 表单打开了没有}（脚本这边不等它）
//   game.web     {url}（在应用里打开一个网页：iOS 是 Safari 视图，Android 是浏览器的 Custom Tab，没有就用浏览器）
//   game.track   {name, params}（统计事件，记进 Firebase Analytics；包里没有 Firebase 时原生直接丢掉。收不收、每条都带的构建号由原生启动时定好，docs/10 第 5.1 节）
//   game.userprop {name, value}（用户属性，记在这个用户身上；同上）
//   game.error   {message, stack}（脚本里没接住的错误，记进 Firebase Crashlytics；同上）
//   game.iapload {ids}（查当地价钱、补交没走完的付款；启动时发，回到前台再发）
//                                          game.iap     {prices: {商品: 当地价钱}}（查成了就发，一件没有发空的、脚本清掉旧价钱；临时失败发 {retry: true}。只卖查到价钱的那几件）
//   game.buy     {id}（弹商店的付款窗）       game.buy     {result: ok | cancel | fail | pending, token: 付成的那一笔的单号}
//                                          game.iapgot  {id, token}（有一笔付过款、没发货的：刚买的，或者上次没走完的）
//   game.iapdone {token, keep}（发完货、存好档了，原生把这一笔走完；keep = 买断的商品，安卓只确认不消耗）
//   game.restore {}（恢复购买）              game.restore {ok: 查成了没有}（查到的先走 game.iapgot）
//   game.cloudload {}（开始读云存档）       game.cloud   {data: 云端那份存档}（读到了才发；别的设备改了、云端那份更好挡住了这次上传时再发）
//   game.cloud 还可能带 switched: true（iOS 换了 iCloud 账号，data 是新账号云端那份，可能是空的；
//   account、from 是新账号、本机存档原来那个账号的编号，切回原账号时脚本拿它找另存的那份）；脚本换好本机存档后发
//   game.cloudclaim {}（本机存档归现在这个账号了，原生接着传）
//   game.cloudsave {data, progress, replace?}（存档推到云端：iOS 是 iCloud 键值存储，Android 是 Play 游戏服务的云存档，docs/04 第 6 节；这一端没开云存档就不发。
//                                          先比存档版本，云端那份是以后版本的不覆盖；再比关卡，云端更好时不覆盖，但它一字不差是 replace（脚本确认的坏档）时照样覆盖）
//   game.rankload {req, id: 榜在平台后台的编号, span: all | week, top}（读排行榜，docs/01 第 4.14 节；只有上架包、只在有人调时发）
//                                          game.rank    {req, status: ok | signed_out | offline | error, rows: [{rank, name, score, me}], me: 自己那一行或 null, stale: 是本机缓存的}
//   game.ranksignin {}（请平台登录游戏账号，出平台自己的界面）  game.ranksignin {ok}
//   game.ranksubmit {id, score, until}（交分数，id 是榜在平台后台的编号，docs/01 第 4.14 节；没登录、交不上原生先记着，until 毫秒 UTC 以后就扔，0 = 一直有效；只有上架包发）
//   game.achieve {id: 成就在平台后台的编号, percent, banner}（报成就进度，100 = 达成；banner = 刚刚达成的，iOS 出系统的横幅）
import { Game, game, native, sys } from 'cc';
import { DEBUG } from 'cc/env';
import { AdResult, Capability, IapItem, InterstitialResult, PlatformBase, PurchaseResult, VibrateKind } from './platformBase';
import { ConsentRetry } from '../core/consentRetry';
import type { RankList } from '../core/meta/rank';
import { NativeReplies } from './nativeReplies';
import { rankReply } from './rankReply';
import { adUnits, GamesIds, loadPlatformConfig, PlatformConfig } from './platformConfig';

const PREFIX = 'mygame.'; // 存档键前缀 = game.json 的 codeName + '.'（./run.sh check 会查两边一致）

const EV = {
  init: 'game.init',
  ads: 'game.ads',
  adfail: 'game.adfail',
  consent: 'game.consent',
  consentask: 'game.consentask',
  consentshow: 'game.consentshow',
  consentround: 'game.consentround',
  adsReload: 'game.adsReload',
  rewarded: 'game.rewarded',
  interstitial: 'game.interstitial',
  interload: 'game.interload',
  inter: 'game.inter',
  banner: 'game.banner',
  vibrate: 'game.vibrate',
  privacy: 'game.privacy',
  web: 'game.web',
  leave: 'game.leave',
  track: 'game.track',
  userprop: 'game.userprop',
  error: 'game.error',
  iapload: 'game.iapload',
  iap: 'game.iap',
  iapgot: 'game.iapgot',
  iapdone: 'game.iapdone',
  buy: 'game.buy',
  restore: 'game.restore',
  cloudload: 'game.cloudload',
  cloud: 'game.cloud',
  cloudsave: 'game.cloudsave',
  cloudclaim: 'game.cloudclaim',
  cloudsignin: 'game.cloudsignin',
  review: 'game.review',
  rankload: 'game.rankload',
  rank: 'game.rank',
  ranksignin: 'game.ranksignin',
  ranksubmit: 'game.ranksubmit',
  achieve: 'game.achieve',
} as const;

/** 一次启动最多报几个脚本错误：每帧都抛的错误不能把崩溃报告刷满（同一个错误只报一次） */
const ERROR_MAX = 20;

/**
 * 插屏等多久：原生没加载好时马上回「没播」；播出来以后丢了关闭回调，转场最多等这么久就照常往下走。
 * 插屏真的还在播也没关系：它盖在游戏上面；这时才到的「播出来了」照样补记频控。
 * 激励视频不限时：原生一定会回（没拉好、没播成马上回，关掉时回），看得久（点进商店逛一圈再回来）看完也照发奖
 */
const INTERSTITIAL_TIMEOUT = 45;

/** 付款窗最多等多久（系统的付款窗，输密码、绑卡都在里面）；超时按没买成，真付了款的照样由 game.iapgot 发货 */
const BUY_TIMEOUT = 600;

/** Reading a board: no answer from the platform after so many seconds counts as an error; the sign-in window may stay open longer */
const RANK_TIMEOUT = 20;
const RANK_SIGN_IN_TIMEOUT = 300;

/** 回到前台时重新查商店（game.iapload）最少隔几秒：查价钱、补交没走完的付款（安卓的待付款在后台付完不会自己交过来） */
const IAP_REFRESH_GAP = 30;
/** 商店临时失败时稍等再补查一次，永久失败或成功查无商品都不补查 */
const IAP_RETRY_MS = 5000;

export class PlatformNative extends PlatformBase {
  readonly id: string;
  private cfg: PlatformConfig | null = null;
  /** 激励视频现在能播 */
  private ready = false;
  /** 这次启动里广告 SDK 起来过（用户同意了）：插屏、横幅按它判断，不跟着激励视频此刻有没有加载好走 */
  private started = false;
  /** 广告请求资格已关闭（原生报了 consent: false，还没收到新的 started）：期间晚到的 ready 一律不算 */
  private denied = false;
  /** 插屏拉好了 */
  private inter = false;
  /** 横幅拉好了，占屏幕高的几分之几（bannerSpace） */
  private bannerPart = 0;
  /** 脚本要过横幅（loadBanner）：SDK 还没起来时先记着，起来了补拉 */
  private wantBanner = false;
  /** 原生说这一版没有广告（game.json 关了广告、包里没有广告 SDK） */
  private off = false;
  /** UMP 说这个用户要有「隐私选项」入口（欧洲等地）；没说之前不出入口 */
  private privacyRequired = false;
  /** 这一局已经记过的拉广告失败（种类 + 错误码）：失败会隔一阵重试，同一种只记一次 */
  private failsLogged = new Set<string>();
  /** 每种广告最近一次失败（广告测试页看，查「为什么没有广告」）：format → 「错误码 说明」 */
  private lastFail = new Map<string, string>();
  /** Asks for the consent again after a failure and requests missing ads when the network or the player is back */
  private consent = new ConsentRetry({
    ask: () => native.jsbBridgeWrapper.dispatchEventToNative(EV.consentask, '{}'),
    show: () => native.jsbBridgeWrapper.dispatchEventToNative(EV.consentshow, '{}'),
    missing: () => this.canAsk && (!this.ready || !this.inter),
    reload: () => native.jsbBridgeWrapper.dispatchEventToNative(EV.adsReload, '{}'),
    calm: () => this.calm(),
    online: () => sys.getNetworkType() !== sys.NetworkType.NONE,
    // reason and ready are registered in Google Analytics already (docs/05 §7)
    report: (r) => this.track('ad_consent', { result: r.result, reason: r.online ? 'online' : 'offline', ready: r.ads, seconds: r.seconds }),
  });
  /** 商品的当地价钱；空 = 商店没连上（不能充值） */
  private prices: Record<string, string> = {};
  /** 充值的商品编号（iapStart 给的），回到前台重新查时用；上次查的时间（秒，performance.now） */
  private iapIds: string[] = [];
  private iapAskedAt = 0;
  private iapRetry: ReturnType<typeof setTimeout> | null = null;
  private iapCanRetry = true;
  /** 这次启动里发了货、写进本机了的付款单号：付款结果回 ok 时对上了才算到账 */
  private paidSaved = new Set<string>();
  /** Questions to the native side and their answers, paired (nativeReplies.ts) */
  private replies = new NativeReplies((ev, payload) => native.jsbBridgeWrapper.dispatchEventToNative(ev, payload));
  private errorsSent = new Set<string>();
  /** 云存档：存档服务接上之前到的那份先留着，接上时交过去 */
  private cloudText: string | null = null;
  private cloudSwitched = false;
  private cloudAccounts: { from: string; to: string } | undefined;
  private onCloud: ((text: string, switched?: boolean, accounts?: { from: string; to: string }) => void) | null = null;
  /** Reads under way: number -> what to do with the answer (several boards may be read at once) */
  private rankWaiting = new Map<number, (r: Record<string, unknown>) => void>();
  private rankReq = 0;

  constructor() {
    super();
    this.id = sys.os === sys.OS.IOS ? 'ios' : 'android';
  }

  /** 引擎给的系统语言：iOS 是 zh-Hant-TW 这种，Android 是 zh-TW / zh_TW_#Hant 这种 */
  override systemLanguage(): string {
    return String(sys.languageCode ?? '');
  }

  override testCheats(): boolean {
    return DEBUG || this.cfg?.testCheats === true;
  }

  private launch: Record<string, string> | null = null;

  /**
   * Test packages only: launch flags for one start (the web build's ?page=store&level=12) that a tool on the Mac wrote into the save under
   * the key `launch`, because an iPhone cannot be tapped from there (docs/05 section 9). Read once and removed, the next start is normal
   */
  override launchQuery(): Record<string, string> {
    if (this.launch) return this.launch;
    this.launch = {};
    if (!this.testCheats()) return this.launch;
    const raw = this.loadData('launch');
    if (!raw) return this.launch;
    sys.localStorage.removeItem(this.storeKey('launch'));
    // As ./run.sh real: coins and boosters are only filled up when the flags ask for it
    this.launch.real = '1';
    for (const part of raw.split('&')) {
      const i = part.indexOf('=');
      if (i > 0) this.launch[decodeURIComponent(part.slice(0, i))] = decodeURIComponent(part.slice(i + 1));
    }
    return this.launch;
  }

  override leaveApp(): void {
    if (this.id === 'android') native.jsbBridgeWrapper.dispatchEventToNative(EV.leave, '');
  }

  override async init(): Promise<void> {
    this.cfg = await loadPlatformConfig();
    if (this.cfg.languages?.app?.length) this.languages = this.cfg.languages.app;
    const bridge = native.jsbBridgeWrapper;
    bridge.addNativeEventListener(EV.ads, (arg: string) => {
      const r = parse(arg);
      const was = this.ready;
      const wasStarted = this.started;
      if (r.off === true) this.off = true;
      if (r.consent === false) {
        // 没同意（或在隐私选项里改成不同意）：插屏、横幅也停，已显示的横幅收掉。之后只有新的 started（原生重新确认同意、SDK 启动）能恢复；
        // 资格关闭前发出的加载请求晚到的 ready: true 不算
        this.denied = true;
        this.started = false;
        this.ready = false;
        native.jsbBridgeWrapper.dispatchEventToNative(EV.banner, JSON.stringify({ show: false }));
      } else {
        if (r.started === true) this.denied = false;
        if (this.denied) this.ready = false;
        else {
          this.ready = r.ready === true;
          // started：原生初始化完成时单独发，激励视频加载好也算
          if (this.ready || r.started === true) this.started = true;
        }
      }
      // 冷启动直接进关时，开局那一下 loadBanner SDK 还没起来、发不出去：这会儿补上，
      // 不然要等第一次暂停、过关才开始拉，那一次横幅就没有
      if (!wasStarted && this.canAsk && this.wantBanner) bridge.dispatchEventToNative(EV.banner, JSON.stringify({ load: true }));
      if (was !== this.ready) this.onAdsChange();
    });
    bridge.addNativeEventListener(EV.inter, (arg: string) => {
      this.inter = parse(arg).ready === true;
    });
    bridge.addNativeEventListener(EV.banner, (arg: string) => {
      const v = parse(arg).space;
      // 不该有这么高的横幅：当没拉到，不留位也不显示
      this.bannerPart = typeof v === 'number' && v > 0 && v < 0.4 ? v : 0;
    });
    bridge.addNativeEventListener(EV.consent, (arg: string) => {
      const was = this.privacyRequired;
      this.privacyRequired = parse(arg).privacy === true;
      if (was !== this.privacyRequired) this.onAdsChange();
    });
    bridge.addNativeEventListener(EV.consentround, (arg: string) => {
      const r = parse(arg);
      if (r.state === 'failed') this.consent.failed(clock(), r.ads === true);
      else if (r.state === 'waiting') this.consent.waiting();
      else this.consent.settled(clock());
      console.log(`[ads] consent: ${this.consent.status(clock())}, ads ${r.ads === true ? 'allowed' : 'not allowed'}`);
    });
    // 拉广告失败（「为什么没有广告」）：记一条埋点，同一种广告、同一个错误码这一局只记一次（失败后会隔 15 秒起加倍重试）
    bridge.addNativeEventListener(EV.adfail, (arg: string) => {
      const r = parse(arg);
      const format = String(r.format ?? '');
      const code = typeof r.code === 'number' ? r.code : -1;
      this.lastFail.set(format, `${code} ${String(r.msg ?? '')}`.slice(0, 120));
      const key = `${format}:${code}`;
      if (this.failsLogged.has(key)) return;
      this.failsLogged.add(key);
      console.warn(`[ads] ${format} 拉取失败 ${code} ${String(r.msg ?? '')}`);
      this.track('ad_load_fail', { format, code: String(code) });
    });
    bridge.addNativeEventListener(EV.cloud, (arg: string) => {
      const r = parse(arg);
      const data = typeof r.data === 'string' ? r.data : '';
      const switched = r.switched === true;
      if (!switched && data === '' && r.empty !== true) return;
      this.cloudText = data;
      this.cloudSwitched = switched;
      this.cloudAccounts = switched
        ? { from: typeof r.from === 'string' ? r.from : '', to: typeof r.account === 'string' ? r.account : '' }
        : undefined;
      this.onCloud?.(data, switched, this.cloudAccounts);
    });
    bridge.addNativeEventListener(EV.rank, (arg: string) => {
      const r = parse(arg);
      const req = typeof r.req === 'number' ? r.req : -1;
      const done = this.rankWaiting.get(req);
      this.rankWaiting.delete(req);
      done?.(r);
    });
    for (const ev of [EV.rewarded, EV.interstitial, EV.buy, EV.restore, EV.ranksignin, EV.cloudsignin]) {
      bridge.addNativeEventListener(ev, (arg: string) => this.replies.receive(ev, parse(arg)));
    }
    bridge.dispatchEventToNative(EV.init, JSON.stringify({ ads: adUnits(this.cfg, this.id) }));
    game.on(Game.EVENT_SHOW, () => this.consent.wake(clock()));
    game.on(Game.EVENT_HIDE, () => this.consent.leave(clock()));
    // The engine stops this timer in the background
    setInterval(() => this.consent.tick(clock()), 1000);
  }

  override adsAvailable(): boolean {
    return this.ready;
  }

  override async showRewarded(placement: string): Promise<AdResult> {
    if (!this.ready) return 'not_ready';
    const { busy, result } = await this.replies.ask(EV.rewarded, { placement });
    if (busy === true) return 'busy';
    return result === 'done' || result === 'skipped' || result === 'not_ready' ? result : 'show_failed';
  }

  /** 广告能请求（SDK 按同意启动了、这一版有广告）；插屏、横幅按它，不看激励视频此刻好没好 */
  private get canAsk(): boolean {
    return this.started && !this.off;
  }

  override interstitialReady(): boolean {
    return this.canAsk && this.inter;
  }

  override async showInterstitial(placement: string, late?: () => void): Promise<InterstitialResult> {
    if (!this.interstitialReady()) {
      if (this.canAsk) native.jsbBridgeWrapper.dispatchEventToNative(EV.interload, '{}');
      return 'none';
    }
    const { shown, timeout } = await this.replies.ask(EV.interstitial, { placement }, INTERSTITIAL_TIMEOUT, (r) => {
      if (r.shown === true) late?.();
    });
    if (timeout === true) return 'timeout';
    return shown === true ? 'shown' : 'failed';
  }

  override loadBanner(): void {
    this.wantBanner = true;
    if (this.canAsk) native.jsbBridgeWrapper.dispatchEventToNative(EV.banner, JSON.stringify({ load: true }));
  }

  override bannerSpace(): number {
    return this.canAsk ? this.bannerPart : 0;
  }

  override showBanner(_placement: string): void {
    if (this.canAsk) native.jsbBridgeWrapper.dispatchEventToNative(EV.banner, JSON.stringify({ show: true }));
  }

  override hideBanner(): void {
    native.jsbBridgeWrapper.dispatchEventToNative(EV.banner, JSON.stringify({ show: false }));
  }

  /** 商店里的商品编号 = 前缀 + 游戏里的编号（App Store 的编号整个开发者账号不能重复，game.json 的 ios.iapPrefix） */
  private get iapPre(): string {
    return this.cfg?.iapPrefix?.[this.id] ?? '';
  }

  private toStoreId(id: string): string {
    return this.iapPre + id;
  }

  private fromStoreId(sid: string): string {
    const pre = this.iapPre;
    return pre && sid.startsWith(pre) ? sid.slice(pre.length) : sid;
  }

  override iapStart(items: readonly IapItem[], got: (id: string, token: string) => boolean): void {
    const bridge = native.jsbBridgeWrapper;
    this.iapIds = items.map((p) => p.id);
    // 买断的商品：走完这一笔时告诉原生别消耗掉（安卓消耗掉就没有记录、恢复不回来）
    const keep = new Set(items.filter((p) => p.keep).map((p) => p.id));
    bridge.addNativeEventListener(EV.iap, (arg: string) => {
      const reply = parse(arg);
      if (reply.retry === true) {
        if (!this.iapCanRetry) return;
        this.iapCanRetry = false;
        this.iapRetry = setTimeout(() => {
          this.iapRetry = null;
          this.askIap();
        }, IAP_RETRY_MS);
        return;
      }
      const p = reply.prices;
      if (typeof p !== 'object' || p === null) return;
      this.clearIapRetry();
      this.iapCanRetry = false;
      const next: Record<string, string> = {};
      for (const [sid, v] of Object.entries(p as Record<string, unknown>)) if (typeof v === 'string' && v !== '') next[this.fromStoreId(sid)] = v;
      const changed = JSON.stringify(next) !== JSON.stringify(this.prices);
      this.prices = next;
      // 价钱到得比主页晚（主页启动时就建好了）：通知界面补上充值入口、重画价钱
      if (changed) this.onIapChange();
    });
    // 发货在 got 里：发好货、记下单号、写进存档都成了才回 game.iapdone，原生这才结束这一笔（iOS finishTransaction、安卓 consume）。
    // 没写成就不回，原生留着，下次启动、回到前台（iapRefresh）再交一次
    bridge.addNativeEventListener(EV.iapgot, (arg: string) => {
      const r = parse(arg);
      const token = String(r.token ?? '');
      const id = this.fromStoreId(String(r.id ?? ''));
      if (!token || !got(id, token)) return;
      this.paidSaved.add(token);
      native.jsbBridgeWrapper.dispatchEventToNative(EV.iapdone, JSON.stringify({ token, keep: keep.has(id) }));
    });
    this.askIap();
  }

  /** 向原生要价钱、补交没走完的付款（game.iapload；两端重复发都没关系） */
  private askIap(): void {
    if (this.iapIds.length === 0) return;
    this.iapAskedAt = clock();
    native.jsbBridgeWrapper.dispatchEventToNative(EV.iapload, JSON.stringify({ ids: this.iapIds.map((id) => this.toStoreId(id)) }));
  }

  private clearIapRetry(): void {
    if (this.iapRetry !== null) clearTimeout(this.iapRetry);
    this.iapRetry = null;
  }

  override iapRefresh(): void {
    if (clock() - this.iapAskedAt < IAP_REFRESH_GAP) return;
    this.clearIapRetry();
    this.iapCanRetry = true;
    this.askIap();
  }

  override iapPrice(id: string): string {
    return this.prices[id] ?? '';
  }

  override async purchase(id: string): Promise<PurchaseResult> {
    if (!this.prices[id]) return 'fail';
    const r = await this.replies.ask(EV.buy, { id: this.toStoreId(id) }, BUY_TIMEOUT);
    const what = r.result;
    // 付成了：原生先交货（game.iapgot）再回结果。这一笔没写进本机（写存档失败）就按处理中说，下次启动、回到前台再交
    if (what === 'ok') return this.paidSaved.has(String(r.token ?? '')) ? 'ok' : 'pending';
    return what === 'cancel' || what === 'pending' ? what : 'fail';
  }

  override async restorePurchases(): Promise<boolean> {
    const r = await this.replies.ask(EV.restore, {}, BUY_TIMEOUT);
    return r.ok === true;
  }

  override vibrate(kind: VibrateKind): void {
    native.jsbBridgeWrapper.dispatchEventToNative(EV.vibrate, JSON.stringify({ kind }));
  }

  /** 统计事件：名字、参数按 Firebase Analytics 的规矩整理好再发（原生那头没有 Firebase 就丢掉） */
  override track(event: string, params: Record<string, unknown> = {}): void {
    const ev = analyticsEvent(event, params);
    if (ev) native.jsbBridgeWrapper.dispatchEventToNative(EV.track, JSON.stringify(ev));
  }

  override setUserProperty(name: string, value: string): void {
    native.jsbBridgeWrapper.dispatchEventToNative(EV.userprop, JSON.stringify({ name, value }));
  }

  /**
   * 脚本里没接住的错误（包括没人接的 Promise 失败）：引擎在原生那头抓到后调全局的 __errorHandler(文件, 行, 消息, 调用栈)，
   * 转给原生记进崩溃报告。同一个错误只报一次，一次启动最多报 ERROR_MAX 个
   */
  override watchErrors(report: (kind: 'error' | 'promise', e: unknown) => void): void {
    const g = globalThis as unknown as { __errorHandler?: (file: string, line: number, message: string, stack: string) => void };
    const previous = g.__errorHandler;
    g.__errorHandler = (file, line, message, stack) => {
      previous?.(file, line, message, stack);
      report('error', { message, stack, location: `${file}:${line}` });
      const msg = String(message ?? '').trim();
      const key = `${msg}|${String(stack ?? '').split('\n')[1] ?? ''}`;
      if (this.errorsSent.has(key) || this.errorsSent.size >= ERROR_MAX) return;
      this.errorsSent.add(key);
      native.jsbBridgeWrapper.dispatchEventToNative(EV.error, JSON.stringify({ message: msg.slice(0, 500), stack: String(stack ?? '').slice(0, 8000) }));
    };
  }

  /**
   * 本地存档的键：测试包（不是上架包）另用一套「mygame.test.」开头的键。iPhone 上同一个包名的测试包换成 TestFlight / App Store 包时
   * 应用数据留着，共用一套键的话正式包会读到作弊键改过的金币、进度，再推到正式云档。旧的测试存档不搬过去
   */
  private storeKey(key: string): string {
    return this.cfg?.storeRelease === true ? PREFIX + key : PREFIX + 'test.' + key;
  }

  override loadData(key: string): string {
    const v: unknown = sys.localStorage.getItem(this.storeKey(key));
    return typeof v === 'string' ? v : '';
  }

  override saveData(key: string, value: string): void {
    sys.localStorage.setItem(this.storeKey(key), value);
  }

  /**
   * 云存档只在上架包（IPA、AAB，release）里接：测试包和上架包同一个包名、同一个 iCloud 键 / Play 游戏项目，
   * 调试页的作弊键、跳关改的进度不能推到正式云档，也不拉正式云档下来。云存档在 TestFlight / Play 内测上验
   */
  private get hasCloud(): boolean {
    return this.cfg?.storeRelease === true && this.cfg?.cloudSave?.[this.id] === true;
  }

  override cloudWatch(onData: (text: string, switched?: boolean, accounts?: { from: string; to: string }) => void): void {
    if (!this.hasCloud) return;
    this.onCloud = onData;
    if (this.cloudText !== null) onData(this.cloudText, this.cloudSwitched, this.cloudAccounts);
    native.jsbBridgeWrapper.dispatchEventToNative(EV.cloudload, '{}');
  }

  override cloudClaim(): void {
    this.cloudSwitched = false;
    this.cloudAccounts = undefined;
    if (this.hasCloud) native.jsbBridgeWrapper.dispatchEventToNative(EV.cloudclaim, '{}');
  }

  override cloudSave(text: string, progress: number, replace?: string): void {
    if (this.hasCloud) native.jsbBridgeWrapper.dispatchEventToNative(EV.cloudsave, JSON.stringify({ data: text, progress, replace }));
  }

  override async cloudSignIn(): Promise<{ asked: boolean; ok: boolean; before?: boolean }> {
    if (!this.hasCapability('cloud_signin')) return { asked: false, ok: false };
    const r = await this.replies.ask(EV.cloudsignin, {});
    return { asked: r.asked === true, ok: r.ok === true, before: r.before === true };
  }

  override requestReview(): void {
    native.jsbBridgeWrapper.dispatchEventToNative(EV.review, '{}');
  }

  /** 这一端的排行榜、成就在平台后台的编号（没配是空的） */
  private get games(): GamesIds {
    return this.cfg?.games?.[this.id] ?? { leaderboards: {}, achievements: {} };
  }

  /**
   * 报不报给平台的榜和成就：只有上架包报（和云存档一个道理：测试包和上架包同一个包名，作弊键、跳关改的分数不能进正式的榜），
   * 而且后台的编号配了。没配编号的游戏没有榜，别的都照常
   */
  private get rankLive(): boolean {
    return this.cfg?.storeRelease === true && Object.keys(this.games.leaderboards).length + Object.keys(this.games.achievements).length > 0;
  }

  override getRankList(board: string, top: number): Promise<RankList> {
    const id = this.games.leaderboards[board];
    if (!this.rankLive || !id) return super.getRankList(board, top);
    const req = ++this.rankReq;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.rankWaiting.delete(req);
        resolve(rankReply({}));
      }, RANK_TIMEOUT * 1000);
      this.rankWaiting.set(req, (r) => {
        clearTimeout(timer);
        resolve(rankReply(r));
      });
      native.jsbBridgeWrapper.dispatchEventToNative(EV.rankload, JSON.stringify({ req, id, span: board === 'week' ? 'week' : 'all', top }));
    });
  }

  override async rankSignIn(): Promise<boolean> {
    if (!this.rankLive) return false;
    const r = await this.replies.ask(EV.ranksignin, {}, RANK_SIGN_IN_TIMEOUT);
    return r.ok === true;
  }

  override submitScore(board: string, value: number, until = 0): void {
    const id = this.games.leaderboards[board];
    if (!(value > 0) || !this.rankLive || !id) return;
    native.jsbBridgeWrapper.dispatchEventToNative(EV.ranksubmit, JSON.stringify({ id, score: Math.floor(value), until: Math.floor(until) }));
  }

  override reportAchievement(id: string, percent = 100, banner = false): void {
    const sid = this.games.achievements[id];
    if (!this.rankLive || !sid) return;
    native.jsbBridgeWrapper.dispatchEventToNative(EV.achieve, JSON.stringify({ id: sid, percent: Math.max(0, Math.min(100, percent)), banner }));
  }

  override hasCapability(cap: Capability): boolean {
    if (cap === 'ads') return this.hasAds();
    if (cap === 'leaderboard') return this.rankLive;
    if (cap === 'cloud_save') return this.hasCloud;
    if (cap === 'cloud_signin') return this.id === 'android' && this.hasCloud;
    // 隐私选项入口：有广告、而且 UMP 说这个用户需要（欧洲等地）才出；有广告就出的话，台湾等地的玩家看到一个点了没反应的按钮
    if (cap === 'privacy_options') return this.hasAds() && this.privacyRequired;
    // 广告测试页：入口只在测试模式里出（devtools/testMode.ts；上架包没有测试模式），测试包里能看原生广告状态
    if (cap === 'ad_test') return this.hasAds();
    // 隐私政策和有没有广告无关，一直要有（苹果 5.1.1、Google Play 用户数据政策）
    if (cap === 'privacy_policy') return !!this.cfg?.privacyPolicy;
    if (cap === 'community') return !!this.cfg?.discord;
    // 充值：商店查到价钱了才算能用
    if (cap === 'iap_restore') return true;
    if (cap === 'iap') return Object.keys(this.prices).length > 0;
    return cap === 'vibrate' || cap === 'review';
  }

  override adStatus(): string[] {
    const unit = this.cfg ? adUnits(this.cfg, this.id).rewarded : '';
    const lines = [
      `SDK ${this.started ? '已启动' : '未启动'} · 同意 ${this.denied ? '拿不到（consent:false）' : '正常'} · 激励视频 ${this.ready ? '已拉到' : '没拉到'}`,
      `插屏 ${this.inter ? '已拉到' : '没拉到'} · 横幅 ${this.bannerPart > 0 ? `已拉到，占屏幕高 ${(this.bannerPart * 100).toFixed(1)}%` : '没拉到'}`,
      `激励视频广告位 ${unit.includes('3940256099942544') ? '（Google 测试位）' : ''}${unit || '（没配）'}`,
    ];
    lines.push(`consent: ${this.consent.status(clock())}`);
    if (this.lastFail.size === 0) lines.push('还没有失败记录');
    for (const [f, m] of this.lastFail) lines.push(`${f} 失败：${m}`);
    return lines;
  }

  private hasAds(): boolean {
    return !this.off && this.cfg !== null && adUnits(this.cfg, this.id).rewarded !== '';
  }

  override openPrivacyOptions(): void {
    native.jsbBridgeWrapper.dispatchEventToNative(EV.privacy, '{}');
  }

  /** 在应用里打开隐私政策网页 */
  override openPrivacyPolicy(): void {
    if (this.cfg?.privacyPolicy) native.jsbBridgeWrapper.dispatchEventToNative(EV.web, JSON.stringify({ url: this.cfg.privacyPolicy }));
  }

  override openCommunity(): void {
    if (this.cfg?.discord) sys.openURL(this.cfg.discord);
  }
}

/**
 * Firebase Analytics 的规矩：事件名、参数名只能是字母数字下划线、字母开头、最长 40；不能用 firebase_ / google_ / ga_ 开头；
 * 一个事件最多 25 个参数；字符串值最长 100。参数值只留字符串、有限的数字、布尔。布尔发成文字 '1' / '0'：数字参数登记成 GA 的维度后全是 (not set)，要当维度看的一律发文字（docs/05 第 7 节）。名字不合规矩的事件整个不发
 */
export function analyticsEvent(event: string, params: Record<string, unknown>): { name: string; params: Record<string, string | number> } | null {
  const ok = (n: string) => /^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(n) && !/^(firebase_|google_|ga_)/.test(n);
  if (!ok(event)) return null;
  const out: Record<string, string | number> = {};
  let n = 0;
  for (const [k, v] of Object.entries(params)) {
    if (n >= 25 || !ok(k)) continue;
    if (typeof v === 'string') out[k] = v.slice(0, 100);
    else if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    else if (typeof v === 'boolean') out[k] = v ? '1' : '0';
    else continue;
    n++;
  }
  return { name: event, params: out };
}

/** Seconds since the start, only forward */
function clock(): number {
  return (globalThis.performance?.now() ?? Date.now()) / 1000;
}

function parse(arg: string): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(arg || '{}');
    return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
