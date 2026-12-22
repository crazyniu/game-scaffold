// 开发用实现：头像昵称与排行榜写死，存档在 localStorage，广告是模拟的。
// 浏览器试玩、截图都用它；真实平台接入前三端都先跑它（docs/04 第 5 节）。
import { sys } from 'cc';
import type { AdFormat } from '../core/meta/adGuard';
import { AdResult, Capability, GamePlayer, IapItem, InterstitialResult, PlatformBase, Profile, PurchaseResult, RankList, VibrateKind, WindowRect } from './platformBase';
import { demoList, demoSubmit } from './rankDemo';
import { loadPlatformConfig } from './platformConfig';

const PREFIX = 'mygame.'; // 存档键前缀 = game.json 的 codeName + '.'（./run.sh check 会查两边一致）

/** 模拟广告页由界面层提供（平台层不碰界面）：Boot 启动时注入 */
export interface MockAdView {
  show(kind: 'rewarded' | 'interstitial', placement: string, click: () => void): Promise<AdResult>;
  banner(placement: string | null, click?: () => void): void;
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
  private adCount = 0;
  private privacyUrl = '';
  private discordUrl = '';

  override async init(): Promise<void> {
    const q = this.launchQuery().ads;
    const cfg = await loadPlatformConfig();
    this.hasAds = q === '1' ? true : q === '0' ? false : cfg.adsEnabled === true;
    // 网页调试带 App 的全部语言；?lang=ja 这样指定系统语言（看各语言的默认选择）
    if (cfg.languages?.app?.length) this.languages = cfg.languages.app;
    this.adsOn = this.hasAds;
    this.privacyUrl = cfg.privacyPolicy ?? '';
    this.discordUrl = cfg.discord ?? '';
    this.beforeAds();
  }

  /** Reports a simulated ad to the click guard like the native side does; returns what a click on it does */
  private report(format: AdFormat, placement: string): () => void {
    const ad = `demo${Date.now()}_${++this.adCount}`;
    let n = 0;
    const send = (kind: 'shown' | 'click'): void =>
      this.onAdEvent({ k: `${ad}.${n++}`, kind, format, ad, placement, at: Math.floor(Date.now() / 1000) });
    if (format !== 'banner') send('shown');
    return () => send('click');
  }

  override setAdsPaused(on: boolean): void {
    if (on === this.adsPaused) return;
    super.setAdsPaused(on);
    if (on) this.view?.banner(null);
    this.onAdsChange();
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
    return this.adsOn && !this.adsPaused;
  }

  // 模拟广告页（docs/01）：激励视频全屏、5 秒倒计时，「看完」「中途关闭」「加载失败」；插屏 1 秒后出关闭键
  override async showRewarded(placement: string): Promise<AdResult> {
    if (!this.adsAvailable()) return 'not_ready';
    this.shown[placement] = (this.shown[placement] ?? 0) + 1;
    if (!this.view) return 'done';
    return this.view.show('rewarded', placement, this.report('rewarded', placement));
  }

  override interstitialReady(): boolean {
    return this.adsAvailable();
  }

  override async showInterstitial(placement: string): Promise<InterstitialResult> {
    if (!this.adsAvailable()) return 'none';
    this.shown[placement] = (this.shown[placement] ?? 0) + 1;
    if (!this.view) return 'shown';
    return (await this.view.show('interstitial', placement, this.report('interstitial', placement))) === 'show_failed' ? 'failed' : 'shown';
  }

  /** 地址栏 ?banner=0：模拟横幅拉不到（别的广告照旧） */
  override bannerSpace(): number {
    if (!this.adsAvailable() || !this.view || this.launchQuery().banner === '0') return 0;
    return this.view.bannerSpace();
  }

  override showBanner(placement: string): void {
    if (!this.adsAvailable()) return;
    this.shown[placement] = (this.shown[placement] ?? 0) + 1;
    this.view?.banner(placement, this.report('banner', placement));
  }

  override hideBanner(): void {
    this.view?.banner(null);
  }

  // 开发阶段分享即成功（微信对分享得奖励有限制，接平台时按当时规则改）
  override async share(_payload: Record<string, unknown>): Promise<boolean> {
    return true;
  }

  override async getProfile(): Promise<Profile | null> {
    return { nickname: '测试玩家', avatar: '' };
  }

  // 排行榜、成就：示例数据（platform/rankDemo.ts），看榜单页的版式用
  override async getRankList(board: string, top: number): Promise<RankList> {
    return demoList(board, top, '测试玩家');
  }

  override rankDemo(): boolean {
    return true;
  }

  override submitScore(board: string, value: number): void {
    console.log('[rank] submit', board, value);
    demoSubmit(board, value);
  }

  override async rankSignIn(): Promise<boolean> {
    return true;
  }

  override async gamePlayer(): Promise<GamePlayer> {
    return { status: 'ok', service: 'play', name: '', title: '', level: 0, demo: true };
  }

  override reportAchievement(id: string, percent = 100): void {
    console.log('[achievement]', id, percent);
  }

  override async showAchievements(): Promise<boolean> {
    console.log('[achievement] show');
    return false;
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
    return cap === 'leaderboard' || cap === 'share' || cap === 'vibrate' || cap === 'iap';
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
   * 模拟手机的刘海和微信的胶囊按钮（地址栏加 ?notch=1、?capsule=1；./run.sh 里同样能带），
   * 按 iPhone 15 的尺寸：宽 393，状态栏 + 灵动岛 59，底部手势条 34，胶囊在 y 63–95、x 300–387
   */
  override safeArea(): WindowRect | null {
    const q = this.launchQuery();
    if (q.notch !== '1' && q.capsule !== '1') return null;
    return { top: 59, bottom: 852 - 34, left: 0, right: 393, windowWidth: 393, windowHeight: 852 };
  }

  override menuButton(): WindowRect | null {
    if (this.launchQuery().capsule !== '1') return null;
    return { top: 63, bottom: 95, left: 300, right: 387, windowWidth: 393, windowHeight: 852 };
  }

  override launchQuery(): Record<string, string> {
    const search = (globalThis as { location?: { search?: string } }).location?.search ?? '';
    const out: Record<string, string> = {};
    new URLSearchParams(search).forEach((v, k) => (out[k] = v));
    return out;
  }
}
