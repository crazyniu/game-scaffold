// 平台能力接口，见 docs/04 第 5 节。wx / tt / FBInstant / 原生调用只许出现在 platform/ 里，
// 业务代码只认这个接口，功能差异一律用 hasCapability 判断，不按平台 id 分支（CLAUDE.md 硬性约束 4）。
import { DEBUG } from 'cc/env';
import type { AdEvent } from '../core/meta/adGuard';

/**
 * 激励视频的结果：done 看完了（只有它发奖）、skipped 中途关掉。另外三种都是没播成，界面上一样处理，分开只为了看数据（docs/05 第 7 节）：
 * not_ready 没拉好、show_failed 拉好了但没播出来、busy 上一条还没回
 */
export type AdResult = 'done' | 'skipped' | 'not_ready' | 'show_failed' | 'busy';

/**
 * 插屏的结果：播出来了 / 没有可播的（没拉到、没配广告位、没同意、SDK 没启动）/ 有可播的但没播成（报错）/
 * 等太久没等到回复，先往下走了（多半还盖着屏幕，后来才知道播出来了的走 showInterstitial 的 late）
 */
export type InterstitialResult = 'shown' | 'none' | 'failed' | 'timeout';

export interface Profile {
  nickname: string;
  /** 头像图片地址；空串 = 用默认头像 */
  avatar: string;
}

/**
 * 平台游戏账号（Play 游戏 / Game Center）上的自己（个人资料页，docs/01 第 4.14 节）：
 * ok 登着（name 平台上的名字，title 头衔、level 等级只有 Play 游戏有，没有是空串、0）、signed_out 没登录、error 读不到（这一版没有）。
 * service 是哪个平台的游戏账号：'play' | 'gamecenter'；demo = 测试包（不连平台，写死的示例）
 */
export interface GamePlayer {
  status: 'ok' | 'signed_out' | 'error';
  service: 'play' | 'gamecenter' | '';
  name: string;
  title: string;
  level: number;
  demo: boolean;
}

/** 榜上的一行（排行榜，docs/01 第 4.14 节） */
export interface RankEntry {
  /** 名次，1 起 */
  rank: number;
  name: string;
  score: number;
  /** 是不是自己 */
  me: boolean;
  /** 头像号（core/meta/avatar.ts）：分数带着的、他挑的头像；没带的没有 */
  avatar?: number;
}

/**
 * 读榜的结果：ok 读到了（rows 可以是空的：还没人上榜）、signed_out 没登录平台的游戏账号、error 读不到（断网、平台报错、这一版没有榜）。
 * me 是自己在榜上的那一行（没上榜、没登录是 null），不管在不在 rows 的前几名里
 */
export interface RankList {
  status: 'ok' | 'signed_out' | 'error';
  rows: RankEntry[];
  me: RankEntry | null;
}

/** 平台能力名 */
/** 付款结果 */
export type PurchaseResult = 'ok' | 'cancel' | 'fail' | 'pending';

/** 充值的一件商品：商店后台的编号、economy.json 里写的默认价钱（调试平台当成商店给的价钱；真商店用它自己查到的当地价钱） */
export interface IapItem {
  id: string;
  price: string;
  /** 一次买断（去广告）：买过一直算数，发完货只确认、不消耗，能「恢复购买」 */
  keep?: boolean;
}

/** ads：这一版有广告（game.json 的 ads.enabled、配了广告位、包里有广告 SDK）；没有时看广告的入口整个隐藏；有的话入口一直出，暂时拉不到广告（adsAvailable 为假）时点了先等一会儿（docs/01 第 7 节） */
/** health_notice：加载页显示健康游戏忠告（中国大陆上线的版本，即微信版） */
/** leaderboard：有排行榜和成就（Android 的 Play 游戏服务、iOS 的 Game Center，后台的编号配了才有）；没有时主页不摆入口 */
/** privacy_policy：设置里有「隐私政策」，点了打开 game.json 的 privacyPolicy 网页（只有 App；微信小游戏打不开网页，不放这个入口） */
/** community: Settings has "Join our Discord", which opens game.json `discord` (apps only: WeChat mini games cannot open a web page) */
export type Capability = 'ads' | 'health_notice' | 'iap' | 'iap_restore' | 'sidebar' | 'add_to_desktop' | 'leaderboard' | 'share' | 'vibrate' | 'ad_test' | 'privacy_options' | 'privacy_policy' | 'community';

export type VibrateKind = 'light' | 'medium' | 'heavy';

/** 屏幕上的一块区域，单位是平台的窗口坐标（微信是逻辑像素），附窗口宽高，界面层自己换算成设计单位 */
export interface WindowRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
  windowWidth: number;
  windowHeight: number;
}

export abstract class PlatformBase {
  abstract readonly id: string;

  /**
   * 开发版：编辑器预览和调试构建（cc/env 的 DEBUG），也就是 ./run.sh 打的包。./package.sh 打的包都是正式构建，不算开发版——
   * 微信上传后的开发版、体验版也不算（打包的都要隐藏，体验版、审核时不能露出来）。
   * 开发版才有的东西（难度调试页的作弊键等，devtools/）按它显示；测试模式本身看的是 platform.json 的 release（上架包没有，Boot）
   */
  isDevBuild(): boolean {
    return DEBUG;
  }

  /**
   * 难度调试页的作弊键（金币、生命、进度）出不出：开发版都出；原生平台的测试包（package.sh 打的 APK、装手机的 iOS 包）也出，
   * 只用真机测时靠它造测试场景。上架的 AAB / IPA、微信包都不出
   */
  testCheats(): boolean {
    return DEBUG;
  }

  async init(): Promise<void> {}

  /** 激励视频。必须完整看完才返回 done；看多久都等，不因为看得久就当没看完 */
  async showRewarded(_placement: string): Promise<AdResult> {
    return 'not_ready';
  }

  /** 插屏拉好了没有：没拉好就不用出遮罩等，直接往下走 */
  interstitialReady(): boolean {
    return false;
  }

  /**
   * 插屏。只有真的播出来了（shown）才记频控；没拉好的（none）顺手催一次，下一次用。
   * 返回了 timeout、后来才知道播出来了：调 late，补记频控（不记的话下一关可能又弹）
   */
  async showInterstitial(_placement: string, _late?: () => void): Promise<InterstitialResult> {
    return 'none';
  }

  /** 在后台拉底部横幅，不显示。拉好了 bannerSpace 才大于 0 */
  loadBanner(): void {}

  /**
   * 横幅拉好了：它的上沿离屏幕底边占屏幕高的几分之几（底下的手势条、导航条也算在里面）；没拉好是 0。
   * 没显示的时候也给：界面先按它留好位置再叫显示，没拉好就不留（用法见 ui/banner.ts）
   */
  bannerSpace(): number {
    return 0;
  }

  showBanner(_placement: string): void {}

  hideBanner(): void {}

  /**
   * Called once inside init(), after local storage works and before the first ad request: services/adGuard.ts reads its state here,
   * so a device that is paused never requests an ad
   */
  beforeAds: () => void = () => undefined;

  /**
   * An ad was shown or clicked (all three formats; WeChat gives no click callback, so nothing comes from there).
   * The native side repeats an event until this returned without throwing, also after the app was killed behind an ad
   */
  onAdEvent: (e: AdEvent) => void = () => undefined;

  /** Paused by the click guard */
  protected adsPaused = false;

  /**
   * Click guard (docs/01 §7.1): while paused no ad is requested or shown and a banner on screen goes away. Everything answers as
   * "no ad right now"; hasCapability('ads') stays true, so no entry changes and nothing is given away for free
   */
  setAdsPaused(on: boolean): void {
    this.adsPaused = on;
  }

  /** 广告能不能用变了（拉到了、播完要重新拉、改了同意）时调：界面层在启动时接上，重画当前页 */
  onAdsChange: () => void = () => undefined;

  /** 广告当前能不能用；不能用时界面要降级（改金币支付或隐藏入口，docs/01） */
  adsAvailable(): boolean {
    return false;
  }

  /** 头像昵称；拒绝授权时返回 null（界面用默认头像和随机昵称） */
  async getProfile(): Promise<Profile | null> {
    return null;
  }

  /**
   * 读排行榜的前 top 名（docs/01 第 4.14 节）。board 是游戏里的榜名（level 通关榜、week 本周放走的动物），
   * 平台后台的编号由平台实现自己查（platform.json 的 games）
   */
  async getRankList(_board: string, _top: number): Promise<RankList> {
    return { status: 'error', rows: [], me: null };
  }

  /** 榜上的数据是不是写死的示例（测试包、调试平台：不连平台的真榜），榜单页标一句「测试数据」 */
  rankDemo(): boolean {
    return false;
  }

  /** 请平台登录游戏账号（榜单页没登录时的「登录」键）。返回登上了没有 */
  async rankSignIn(): Promise<boolean> {
    return false;
  }

  /** 平台游戏账号上的自己（个人资料页）。没有游戏账号的平台回 error */
  async gamePlayer(): Promise<GamePlayer> {
    return { status: 'error', service: '', name: '', title: '', level: 0, demo: false };
  }

  /** 报一个成就的进度（percent 0–100，100 = 达成）。id 是游戏里的编号；重复报没关系 */
  reportAchievement(_id: string, _percent = 100): void {}

  /** 打开平台自带的成就界面。返回打开了没有（没登录、这一版没有是 false） */
  async showAchievements(): Promise<boolean> {
    return false;
  }

  /** 本地存档读写 */
  loadData(_key: string): string {
    return '';
  }

  saveData(_key: string, _value: string): void {}

  /**
   * 云存档（docs/04 第 6 节）：iOS 是 iCloud 键值存储，Android 是 Play 游戏服务的云存档；没开的、没有的平台什么也不做。
   * 平台读到云端那份就交给 onData（JSON 文本）：启动后才到、来不止一次（别的设备改了、换了账号）都有可能，挑哪份由存档服务定。
   * switched = 换了云存档账号、本机这份是上一个账号的（iOS，见 services/save.ts 的 offerSwitch）；
   * 这时 accounts 是本机存档原来归哪个账号（from）、现在是哪个（to）的编号（只在这台设备上有意义，旧原生没有就是空串）
   */
  cloudWatch(_onData: (text: string, switched?: boolean, accounts?: { from: string; to: string }) => void): void {}

  /** 本机存档换成现在这个云存档账号的了（只有 iOS 的原生那头要知道，见 GameBridge.mm 的 game.cloudclaim） */
  cloudClaim(): void {}

  /**
   * 把存档推到云端。progress 是进度（关卡），平台那头用它把关：云端已经是更大的进度时不覆盖，改成把云端那份交给 onData
   * （重装后刚开局写的第 1 关不会冲掉云端的进度）。平台自己决定多久真的上传一次。
   * replace：云端那份一字不差是这段原文时，比这份好也照样覆盖（脚本确认是坏档、本机已经另存了，services/save.ts 的 replaceBroken）；
   * 云端那份是以后版本存的，无论如何不覆盖
   */
  cloudSave(_text: string, _progress: number, _replace?: string): void {}

  /** 调起普通分享（不发奖励：微信禁止诱导分享，docs/01）。true 表示平台报告分享完成 */
  async share(_payload: Record<string, unknown>): Promise<boolean> {
    return false;
  }

  /**
   * 交一个榜的分数（只增不减，平台留最高的）。没登录、这一版没有榜就丢掉。
   * until：这个分数交到哪一刻为止（毫秒，UTC；0 = 一直有效）。周榜的分数只属于那一周，原生记着没交上的过了这一刻就扔。
   * avatar：头像号（core/meta/avatar.ts，0 = 不带），跟着分数交上去，别人读榜时看得到（Game Center 的 context、Play 游戏服务的 scoreTag）
   */
  submitScore(_board: string, _value: number, _until = 0, _avatar = 0): void {}

  vibrate(_kind: VibrateKind): void {}

  track(_event: string, _params: Record<string, unknown> = {}): void {}

  /** 用户属性：记在这个用户身上，之后的每条统计都带着（docs/05 第 7 节）。名字不超过 24 个字符、值不超过 36 个字符，值一律是文字 */
  setUserProperty(_name: string, _value: string): void {}

  /** 原生广告现在的状态（SDK、同意、拉没拉到、最近的失败错误码），广告测试页显示；没有就空 */
  adStatus(): string[] {
    return [];
  }

  /** 打开广告的隐私选项（欧洲等地的同意设置）；hasCapability('privacy_options') 时设置里才有入口 */
  openPrivacyOptions(): void {}

  /** 打开隐私政策；hasCapability('privacy_policy') 时设置里才有入口 */
  openPrivacyPolicy(): void {}

  /** Opens the studio Discord in the system browser; the Settings button shows with hasCapability('community') */
  openCommunity(): void {}

  /**
   * 充值：买一件商品（economy.json 的 iap.products 里的 id）。hasCapability('iap') 时界面才有入口。
   * 'ok' = 付成的这一笔货已经由 got 发了、写进本机了，这里只管提示。
   * 'pending' = 还没到账（等家长同意、便利店付款；付了钱但存档没写成），到账了由 iapStart 的 got 发货
   */
  async purchase(_productId: string): Promise<PurchaseResult> {
    return 'fail';
  }

  /**
   * 启动时调一次：连商店、查当地价钱。got：收到一笔付过款的就调，发好货、存好档返回 true（平台才把这一笔走完）；
   * 返回 false（没写成存档、不认得这件商品）平台留着这一笔，下次启动、回到前台再交
   */
  iapStart(_items: readonly IapItem[], _got: (id: string, token: string) => boolean): void {}

  /** 回到前台时调：价钱还没查到的再查一次（启动时断网、商店没连上），没走完的付款再交一次。平台自己控制多久真的查一次 */
  iapRefresh(): void {}

  /**
   * 恢复购买：向商店重新要一遍这个账号名下买断的商品（去广告），交给 iapStart 的 got。换机、重装后用；
   * 苹果审核要求有非消耗型商品的 App 带这个按钮（3.1.1）。返回查成了没有（查成了也可能一件都没有）
   */
  async restorePurchases(): Promise<boolean> {
    return false;
  }

  /** 查到的价钱变了（第一次查到、后来补查到）时调：界面层在启动时接上，没有充值入口的页面补上入口、充值页重画价钱 */
  onIapChange: () => void = () => undefined;

  /** 这件商品的当地价钱；没查到是空（没查到价钱的商品不摆出来卖） */
  iapPrice(_id: string): string {
    return '';
  }

  hasCapability(_cap: Capability): boolean {
    return false;
  }

  /**
   * 右上角平台自带的按钮（微信小游戏的「胶囊」：··· 和关闭），游戏的顶栏要让开它。没有返回 null
   */
  menuButton(): WindowRect | null {
    return null;
  }

  /**
   * 安全区（刘海、灵动岛、状态栏、底部手势条之外的区域）。返回 null = 用引擎的 sys.getSafeAreaRect()。
   * 调试平台用它模拟刘海屏
   */
  safeArea(): WindowRect | null {
    return null;
  }

  /** 这一端带的语言（game.json 的 languages，各平台 init 时按自己那份填好），第一个是认不出系统语言时的默认语言 */
  languages: string[] = ['zh_CN', 'en'];

  /** 系统语言，原样返回平台给的写法（zh-Hant-TW、zh_TW、ja-JP、en…），由 ui/i18n 的 matchLanguage 认；拿不到返回 '' */
  systemLanguage(): string {
    return '';
  }

  /**
   * GET a text file (online levels, docs/15): the body, or null on any failure (offline, non-2xx, timeout).
   * Web and native both have XMLHttpRequest; WeChat overrides with wx.request
   */
  httpGet(url: string, timeoutMs = 10000): Promise<string | null> {
    return new Promise((resolve) => {
      if (typeof XMLHttpRequest === 'undefined') return resolve(null);
      const xhr = new XMLHttpRequest();
      xhr.open('GET', url, true);
      xhr.timeout = timeoutMs;
      xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300 ? xhr.responseText : null);
      xhr.onerror = xhr.ontimeout = xhr.onabort = () => resolve(null);
      try {
        xhr.send();
      } catch {
        resolve(null);
      }
    });
  }

  /** 启动参数：网页是地址栏的 ?level=65&autoplay=1，小游戏是启动 query */
  launchQuery(): Record<string, string> {
    return {};
  }
}
