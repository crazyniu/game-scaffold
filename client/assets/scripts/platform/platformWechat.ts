// 微信小游戏实现（docs/04 第 5 节、docs/06 第 2 节）。wx 只许出现在 platform/ 里。
// 广告位在 game.json 的 ads.wechat（开通流量主后在后台建好填进来）；空着就当没有广告，看广告的入口自动隐藏（docs/01）。
import { sys } from 'cc';
import { AdResult, Capability, InterstitialResult, PlatformBase, VibrateKind, WindowRect } from './platformBase';
import { adUnits, AdUnits, loadPlatformConfig } from './platformConfig';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const wx: any;

const PREFIX = 'mygame.'; // 存档键前缀 = game.json 的 codeName + '.'（./run.sh check 会查两边一致）

/** 是不是在微信小游戏里跑 */
export function inWechat(): boolean {
  return typeof wx !== 'undefined' && typeof wx.getSystemInfoSync === 'function';
}


/**
 * 广告的兜底（秒）：show() 多久还没播出来就不等了（插屏、激励视频都用）；插屏播出来以后多久还没收到关闭也不等了。都按没播算（不记频控）。
 * 播出来以前卡住是最常见的（拉不到、SDK 不回），玩家对着遮罩最多等 10 秒；播出来以后广告盖着整个屏幕，30 秒后就算没收到关闭，游戏在广告底下照常往下走
 */
const AD_SHOW_TIMEOUT = 10;
const INTERSTITIAL_CLOSE_TIMEOUT = 30;
/** 激励视频播出来以后最多等多久收到关闭（视频本身十几到三十秒）。原生不限时，微信偶尔不回调，得有个上限 */
const REWARDED_CLOSE_TIMEOUT = 120;

export class PlatformWechat extends PlatformBase {
  readonly id = 'wechat';
  private units: AdUnits = { rewarded: '', interstitial: '', banner: '' };
  private rewarded: any = null;
  private rewardedReady = false;
  private playingRewarded = false;
  private interstitial: any = null;
  private interstitialLoaded = false;
  private banner: any = null;
  private bannerLoaded = false;
  /** 横幅的实际大小（onResize 给的）；还没给是 0 */
  private bannerW = 0;
  private bannerH = 0;
  private title = '';

  private setReady(on: boolean): void {
    const was = this.rewardedReady;
    this.rewardedReady = on;
    if (was !== on) this.onAdsChange();
  }

  override async init(): Promise<void> {
    const cfg = await loadPlatformConfig();
    this.units = adUnits(cfg, 'wechat');
    if (cfg.languages?.wechat?.length) this.languages = cfg.languages.wechat;
    this.title = cfg.name.zh_CN ?? '';
    // 右上角菜单里的「转发」「分享到朋友圈」（不给奖励，docs/01）
    try {
      wx.showShareMenu({ withShareTicket: false, menus: ['shareAppMessage', 'shareTimeline'] });
      wx.onShareAppMessage(() => ({ title: this.title }));
    } catch {
      /* 老版本基础库没有 */
    }
    this.createAds();
  }

  private createAds(): void {
    if (this.units.rewarded && typeof wx.createRewardedVideoAd === 'function') {
      this.rewarded = wx.createRewardedVideoAd({ adUnitId: this.units.rewarded });
      this.rewarded.onLoad(() => this.setReady(true));
      this.rewarded.onError(() => this.setReady(false));
      const preload = () => {
        if (!this.rewardedReady && !this.playingRewarded) this.rewarded.load().catch(() => (this.rewardedReady = false));
      };
      preload();
      wx.onShow(preload);
    }
    if (this.units.interstitial && typeof wx.createInterstitialAd === 'function') {
      // 建好以后微信自己拉第一条；关掉以后要自己再拉
      this.interstitial = wx.createInterstitialAd({ adUnitId: this.units.interstitial });
      this.interstitial.onLoad(() => (this.interstitialLoaded = true));
      this.interstitial.onError(() => (this.interstitialLoaded = false));
      this.interstitial.onClose(() => this.loadInterstitial());
    }
  }

  private loadInterstitial(): void {
    this.interstitialLoaded = false;
    // 基础库里 load() 返回 Promise；老版本没有这个方法就等它自己拉
    this.interstitial?.load?.()?.catch?.(() => undefined);
  }

  override adsAvailable(): boolean {
    return this.rewarded !== null && this.rewardedReady && !this.playingRewarded;
  }

  override showRewarded(_placement: string): Promise<AdResult> {
    const ad = this.rewarded;
    if (this.playingRewarded) return Promise.resolve('busy');
    if (!ad || !this.rewardedReady) return Promise.resolve('not_ready');
    this.playingRewarded = true;
    this.rewardedReady = false;
    return new Promise<AdResult>((resolve) => {
      let settled = false;
      const finish = (result: AdResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        ad.offClose(onClose);
        ad.offError(onError);
        this.playingRewarded = false;
        resolve(result);
      };
      // 播放失败（没填充、网络断了）：这次按没播成，同时重新加载一条，不然要等切回前台才会再加载
      const onError = () => {
        if (settled) return;
        finish('show_failed');
        ad.load().catch(() => (this.rewardedReady = false));
      };
      const onClose = (res?: { isEnded?: boolean }) => {
        if (settled) return;
        finish(res?.isEnded === true ? 'done' : 'skipped');
        ad.load().catch(() => (this.rewardedReady = false));
      };
      // 兜底：show() 10 秒还没播出来、或者播出来 120 秒还没收到关闭（微信偶尔不回调），按没播成返回，入口不会一直被遮罩挡住
      let timer = setTimeout(onError, AD_SHOW_TIMEOUT * 1000);
      ad.onClose(onClose);
      ad.onError(onError);
      Promise.resolve().then(() => ad.show()).then(
        () => {
          if (settled) return;
          clearTimeout(timer);
          timer = setTimeout(onError, REWARDED_CLOSE_TIMEOUT * 1000);
        },
        onError,
      );
    });
  }

  override interstitialReady(): boolean {
    return this.interstitial !== null && this.interstitialLoaded;
  }

  override async showInterstitial(_placement: string): Promise<InterstitialResult> {
    const ad = this.interstitial;
    if (!ad) return 'none';
    if (!this.interstitialLoaded) {
      this.loadInterstitial();
      return 'none';
    }
    return new Promise<InterstitialResult>((resolve) => {
      let settled = false;
      const finish = (shown: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        ad.offClose(onClose);
        ad.offError(onError);
        resolve(shown ? 'shown' : 'failed');
      };
      const onClose = () => finish(true);
      // 播放中出错、或者微信既不回调关闭、show() 也不报错：都按「没播」返回（不记频控），结算页照常往下走，不会一直挂着遮罩
      const onError = () => finish(false);
      let timer = setTimeout(() => finish(false), AD_SHOW_TIMEOUT * 1000);
      ad.onClose(onClose);
      ad.onError(onError);
      Promise.resolve().then(() => ad.show()).then(
        () => {
          if (settled) return;
          clearTimeout(timer);
          timer = setTimeout(() => finish(false), INTERSTITIAL_CLOSE_TIMEOUT * 1000);
        },
        onError,
      );
    });
  }

  override loadBanner(): void {
    if (this.banner || !this.units.banner || typeof wx.createBannerAd !== 'function') return;
    const info = windowInfo();
    const width = Math.min(info.windowWidth, 360);
    // 建好以后微信自己拉，不调 show() 不显示
    this.banner = wx.createBannerAd({
      adUnitId: this.units.banner,
      adIntervals: 30,
      style: { left: (info.windowWidth - width) / 2, top: info.windowHeight - 100, width },
    });
    this.banner.onLoad(() => (this.bannerLoaded = true));
    this.banner.onError(() => (this.bannerLoaded = false));
    this.banner.onResize((size: { width: number; height: number }) => {
      this.bannerW = size.width;
      this.bannerH = size.height;
      this.placeBanner();
    });
  }

  /** 按实际高度贴底（避开底部安全区）。窗口会变（折叠屏、电脑上的窗口），每次都取现在的大小 */
  private placeBanner(): void {
    if (!this.banner || this.bannerH <= 0) return;
    const info = windowInfo();
    this.banner.style.top = safeBottom(info) - this.bannerH;
    this.banner.style.left = (info.windowWidth - this.bannerW) / 2;
  }

  override bannerSpace(): number {
    if (!this.bannerLoaded || this.bannerH <= 0) return 0;
    const info = windowInfo();
    return (info.windowHeight - safeBottom(info) + this.bannerH) / info.windowHeight;
  }

  override showBanner(_placement: string): void {
    this.loadBanner();
    this.placeBanner();
    this.banner?.show().catch(() => undefined);
  }

  override hideBanner(): void {
    this.banner?.hide();
  }

  override async share(payload: Record<string, unknown>): Promise<boolean> {
    // 分享面板没有完成回执，只做普通分享。
    wx.shareAppMessage({ title: String(payload.title ?? this.title) });
    return false;
  }

  override vibrate(kind: VibrateKind): void {
    if (kind === 'heavy') wx.vibrateLong?.({});
    else wx.vibrateShort?.({ type: kind === 'light' ? 'light' : 'medium' });
  }

  override loadData(key: string): string {
    const v: unknown = sys.localStorage.getItem(PREFIX + key);
    return typeof v === 'string' ? v : '';
  }

  override saveData(key: string, value: string): void {
    sys.localStorage.setItem(PREFIX + key, value);
  }

  override menuButton(): WindowRect | null {
    try {
      const r = wx.getMenuButtonBoundingClientRect();
      const info = windowInfo();
      if (!r || !r.bottom) return null;
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, windowWidth: info.windowWidth, windowHeight: info.windowHeight };
    } catch {
      return null;
    }
  }

  override systemLanguage(): string {
    try {
      return String((wx.getSystemInfoSync() as { language?: string }).language ?? '');
    } catch {
      return '';
    }
  }

  override safeArea(): WindowRect | null {
    const info = windowInfo();
    const s = info.safeArea;
    if (!s) return null;
    return { top: s.top, bottom: s.bottom, left: s.left, right: s.right, windowWidth: info.windowWidth, windowHeight: info.windowHeight };
  }

  override hasCapability(cap: Capability): boolean {
    if (cap === 'ads') return this.rewarded !== null;
    // 没有 privacy_policy：小游戏里打不开网页，设置里不放「隐私政策」；隐私保护指引在小游戏后台填，微信自己弹
    return cap === 'share' || cap === 'vibrate' || cap === 'health_notice';
  }

  override launchQuery(): Record<string, string> {
    try {
      const q = wx.getLaunchOptionsSync()?.query ?? {};
      const out: Record<string, string> = {};
      for (const k of Object.keys(q)) out[k] = String(q[k]);
      return out;
    } catch {
      return {};
    }
  }

  override httpGet(url: string, timeoutMs = 10000): Promise<string | null> {
    return new Promise((resolve) => {
      wx.request({
        url,
        method: 'GET',
        dataType: '其他', // any value but 'json': keep the body as text
        responseType: 'text',
        timeout: timeoutMs,
        success: (r: { statusCode: number; data: unknown }) =>
          resolve(r.statusCode >= 200 && r.statusCode < 300 && typeof r.data === 'string' ? r.data : null),
        fail: () => resolve(null),
      });
    });
  }
}

interface WindowInfo {
  windowWidth: number;
  windowHeight: number;
  safeArea?: { top: number; bottom: number; left: number; right: number };
}

/** 窗口里安全区的下沿 */
function safeBottom(info: WindowInfo): number {
  return info.safeArea ? info.safeArea.bottom : info.windowHeight;
}

/** 新基础库用 getWindowInfo，老的用 getSystemInfoSync */
function windowInfo(): WindowInfo {
  try {
    if (typeof wx.getWindowInfo === 'function') return wx.getWindowInfo() as WindowInfo;
  } catch {
    /* 落到下面 */
  }
  return wx.getSystemInfoSync() as WindowInfo;
}
