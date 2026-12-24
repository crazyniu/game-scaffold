// 开发用实现：存档在 localStorage，广告是模拟的，交分数、报成就只在控制台打一行。浏览器试玩、截图都用它（docs/04 第 5 节）。
import { sys } from 'cc';
import { AdResult, Capability, IapItem, InterstitialResult, PlatformBase, PurchaseResult, VibrateKind, WindowRect } from './platformBase';
import { loadPlatformConfig } from './platformConfig';

const PREFIX = 'mygame.'; // 存档键前缀 = game.json 的 codeName + '.'（./run.sh check 会查两边一致）

/** 模拟广告页由界面层提供（平台层不碰界面）：Boot 启动时注入 */
export interface MockAdView {
  show(kind: 'rewarded' | 'interstitial', placement: string): Promise<AdResult>;
  banner(placement: string | null): void;
  /** 横幅的上沿离屏幕底边占屏幕高的几分之几 */
  bannerSpace(): number;
}

export class PlatformDebug extends PlatformBase {
  readonly id = 'debug';
  /** 这一版有没有广告：跟 game.json 的 ads.enabled 走，地址栏 ?ads=1 / ?ads=0 能临时改（看两种版本的界面） */
  hasAds = false;
  /** 广告测试页可以把它关掉，检查「广告暂时加载不出来」时的降级表现 */
  adsOn = false;
  view: MockAdView | null = null;
  /** 今天每个广告位展示了几次（广告测试页看） */
  shown: Record<string, number> = {};
  private privacyUrl = '';
  private discordUrl = '';
  /**
   * Pretended cloud save, only with ?cloud=1 (and real=1, the playtest save never uploads). The "cloud" is another key of the browser's
   * storage, gsDebug.App.platform.loadData('cloud_debug'); ?cloud=fail: it never answers; ?account=2: another account signed in
   */
  private cloud = '';

  override async init(): Promise<void> {
    const q = this.launchQuery().ads;
    const cfg = await loadPlatformConfig();
    this.hasAds = q === '1' ? true : q === '0' ? false : cfg.adsEnabled === true;
    // 网页调试带 App 的全部语言；?lang=ja 这样指定系统语言（看各语言的默认选择）
    if (cfg.languages?.app?.length) this.languages = cfg.languages.app;
    this.adsOn = this.hasAds;
    this.privacyUrl = cfg.privacyPolicy ?? '';
    this.discordUrl = cfg.discord ?? '';
    this.cloud = this.launchQuery().cloud ?? '';
  }

  override cloudWatch(onData: (text: string, switched?: boolean, accounts?: { from: string; to: string }) => void): void {
    if (this.cloud !== '1') return;
    setTimeout(() => {
      const to = this.launchQuery().account ?? '1';
      const from = this.loadData('cloud_debug_owner') || '1';
      if (from !== to) onData(this.loadData('cloud_debug'), true, { from, to });
      else onData(this.loadData('cloud_debug'));
    }, 500);
  }

  override cloudClaim(): void {
    this.saveData('cloud_debug_owner', this.launchQuery().account ?? '1');
  }

  override cloudSave(text: string): void {
    if (this.cloud === '1') this.saveData('cloud_debug', text);
  }

  /** ?signin=ok or no: what the pretended player does when asked to sign in for the cloud save */
  override async cloudSignIn(): Promise<{ asked: boolean; ok: boolean }> {
    const ok = this.launchQuery().signin === 'ok';
    console.info('[debug] cloud sign-in asked:', ok ? 'signed in' : 'not signed in');
    return { asked: true, ok };
  }

  override requestReview(): void {
    console.info('[debug] rating card asked for');
  }

  override openPrivacyPolicy(): void {
    if (this.privacyUrl) sys.openURL(this.privacyUrl);
  }

  override openCommunity(): void {
    if (this.discordUrl) sys.openURL(this.discordUrl);
  }

  override systemLanguage(): string {
    return this.launchQuery().lang ?? String(sys.languageCode ?? '');
  }

  override adsAvailable(): boolean {
    return this.adsOn;
  }

  // 模拟广告页（docs/01）：激励视频全屏、5 秒倒计时，「看完」「中途关闭」「加载失败」；插屏 1 秒后出关闭键
  override async showRewarded(placement: string): Promise<AdResult> {
    if (!this.adsOn) return 'not_ready';
    this.shown[placement] = (this.shown[placement] ?? 0) + 1;
    if (!this.view) return 'done';
    return this.view.show('rewarded', placement);
  }

  override interstitialReady(): boolean {
    return this.adsOn;
  }

  override async showInterstitial(placement: string): Promise<InterstitialResult> {
    if (!this.adsOn) return 'none';
    this.shown[placement] = (this.shown[placement] ?? 0) + 1;
    if (!this.view) return 'shown';
    return (await this.view.show('interstitial', placement)) === 'show_failed' ? 'failed' : 'shown';
  }

  /** 地址栏 ?banner=0：模拟横幅拉不到（别的广告照旧） */
  override bannerSpace(): number {
    if (!this.adsOn || !this.view || this.launchQuery().banner === '0') return 0;
    return this.view.bannerSpace();
  }

  override showBanner(placement: string): void {
    if (!this.adsOn) return;
    this.shown[placement] = (this.shown[placement] ?? 0) + 1;
    this.view?.banner(placement);
  }

  override hideBanner(): void {
    this.view?.banner(null);
  }

  override submitScore(board: string, value: number): void {
    console.log('[rank] submit', board, value);
  }

  override reportAchievement(id: string, percent = 100): void {
    console.log('[achievement]', id, percent);
  }

  override loadData(key: string): string {
    const v: unknown = sys.localStorage.getItem(PREFIX + key);
    return typeof v === 'string' ? v : '';
  }

  override saveData(key: string, value: string): void {
    sys.localStorage.setItem(PREFIX + key, value);
  }

  // 浏览器：安卓 Chrome 支持 navigator.vibrate，桌面和 iOS 没有（不报错，直接不震）
  override vibrate(kind: VibrateKind): void {
    const nav = globalThis.navigator as (Navigator & { vibrate?: (ms: number) => boolean }) | undefined;
    nav?.vibrate?.(kind === 'light' ? 12 : kind === 'medium' ? 25 : 45);
  }

  override track(event: string, params: Record<string, unknown> = {}): void {
    console.log('[track]', event, params);
  }

  override setUserProperty(name: string, value: string): void {
    console.log('[user]', name, value);
  }

  override hasCapability(cap: Capability): boolean {
    if (cap === 'ads') return this.hasAds;
    if (cap === 'ad_test') return this.hasAds;
    if (cap === 'privacy_policy') return this.privacyUrl !== '';
    if (cap === 'community') return this.discordUrl !== '';
    if (cap === 'cloud_save') return this.cloud !== '';
    if (cap === 'cloud_signin') return this.cloud !== '' && !!this.launchQuery().signin;
    return cap === 'review' || cap === 'leaderboard' || cap === 'vibrate' || cap === 'iap';
  }

  private got: ((id: string, token: string) => boolean) | null = null;
  /** 网页试玩当成商店查到了 economy.json 的默认价钱 */
  private prices: Record<string, string> = {};

  override iapStart(items: readonly IapItem[], got: (id: string, token: string) => boolean): void {
    this.got = got;
    this.prices = Object.fromEntries(items.map((p) => [p.id, p.price]));
  }

  override iapPrice(id: string): string {
    return this.prices[id] ?? '';
  }

  /** 网页试玩：商店里没有记录，只当查成了 */
  override async restorePurchases(): Promise<boolean> {
    return true;
  }

  /** 网页试玩：不真付款，直接算买到了（看流程和到账用） */
  override async purchase(id: string): Promise<PurchaseResult> {
    this.got?.(id, `debug_${id}_${Date.now()}`);
    return 'ok';
  }

  /**
   * 模拟手机的刘海（地址栏加 ?notch=1；./run.sh 里同样能带），按 iPhone 15 的尺寸：宽 393，状态栏 + 灵动岛 59，底部手势条 34
   */
  override safeArea(): WindowRect | null {
    if (this.launchQuery().notch !== '1') return null;
    return { top: 59, bottom: 852 - 34, left: 0, right: 393, windowWidth: 393, windowHeight: 852 };
  }

  override launchQuery(): Record<string, string> {
    const search = (globalThis as { location?: { search?: string } }).location?.search ?? '';
    const out: Record<string, string> = {};
    new URLSearchParams(search).forEach((v, k) => (out[k] = v));
    return out;
  }
}
