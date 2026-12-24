// 各页共用的弹窗：恭喜获得、金币不足、道具礼包、设置 / 暂停、去广告、看广告。
// 版式见 docs/09。
import { Font, Game, Label, Node, Sprite, Tween, game, tween } from 'cc';
import type { AdResult } from '../platform/platformBase';
import { loadPlatformConfig } from '../platform/platformConfig';
import * as Iap from '../core/meta/iap';
import * as Meta from '../core/meta/meta';
import { App } from '../services/app';
import { buzz, applySettings, resumeMusic, sfx } from '../services/audio';
import { adNow, today } from '../services/clock';
import * as fx from './fx';
import { LANGUAGE_NAMES, language, setLanguage, tr } from './i18n';
import { at, box, button, COLOR, fit, img, INK, onTap, setImg, slice, text } from './kit';
import { openPopup, Popup } from './popup';
import { fontFor, uiFont, useFont } from './res';
import { Screen } from './screen';
import { headCoinsAt, ui } from './shell';
import { hideBanner } from './banner';
import { lab } from '../devtools/levelLab';
import * as TestMode from '../devtools/testMode';

// ---------------------------------------------------------------- 看广告

/**
 * 看广告的入口该不该出：这一版有广告就一直出、一直亮着，不管这会儿拉没拉到（拉到了才出的话，弹窗打开时常常还没拉到，
 * 看广告加倍的键就没了，docs/01 第 7 节）。拉没拉到只在点的时候管（watchAd 先等一会儿）。只问，不记
 */
export function adsOn(): boolean {
  return App.platform.hasCapability('ads');
}

/**
 * 点了看广告时广告还没拉到：压暗转圈，最多等 ads.json 的 waitSeconds 秒。拉到了返回 ready；等到时候还没有返回 timeout；
 * 等的时候切到后台、换了页面返回 cancel（作废，不播）。每次先看过没过时、作没作废，再看拉没拉到：计时器在后台停住，
 * 回到前台时早过了时限，先问「拉到了吗」的话会当场播出来，玩家早不等了广告却突然盖上来
 */
function waitForAd(): Promise<'ready' | 'timeout' | 'cancel'> {
  if (adReady(Date.now())) return Promise.resolve('ready');
  const limit = (App.config.ads.waitSeconds ?? 0) * 1000;
  if (limit <= 0) return Promise.resolve('timeout');
  ui.busy(true, true);
  const start = Date.now();
  const navs = ui.navs;
  return new Promise((resolve) => {
    let over = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const done = (r: 'ready' | 'timeout' | 'cancel'): void => {
      if (over) return;
      over = true;
      if (timer !== null) clearTimeout(timer);
      game.off(Game.EVENT_HIDE, onHide);
      ui.busy(false);
      resolve(r);
    };
    const onHide = (): void => done('cancel');
    const check = (): void => {
      timer = null;
      if (ui.navs !== navs) return done('cancel');
      if (Date.now() - start >= limit) return done('timeout');
      if (adReady(start)) return done('ready');
      timer = setTimeout(check, 250);
    };
    game.on(Game.EVENT_HIDE, onHide);
    timer = setTimeout(check, 250);
  });
}

/** 广告拉好了吗；测试模式的「广告假装没拉好」开关在这里生效（start = 点下去的时刻） */
function adReady(start: number): boolean {
  const f = TestMode.fakeAds();
  if (f === 'never' || (f === 'late' && Date.now() - start < TestMode.LATE_MS)) return false;
  return App.platform.adsAvailable();
}

/** 记一笔广告的统计。测试模式（测试包里手动试关，用的是临时存档）、机器人代打不记，不混进真实玩家的数（docs/05 第 7 节） */
export function trackAd(event: string, params: Record<string, string | number | boolean>): void {
  if (App.save.inSandbox || App.flags.autoplay || TestMode.isOn()) return;
  App.platform.track(event, params);
}

/**
 * 一个看广告入口的曝光：一次曝光（页面打开到离开、弹窗打开到关掉）记一笔 ad_offer（docs/05 第 7 节），
 * 页面重画几遍只算一次。ready 是记的那一刻广告拉没拉到——入口一直出，只看 available 会把「入口在、广告没拉到」也算成能看
 */
export class AdOffer {
  private asked = false;
  private logged = false;

  constructor(private placement: string) {}

  /** 这里本来该有入口，现在出不出（画界面时问，问几遍都行） */
  on(): boolean {
    const on = adsOn();
    this.asked = true;
    if (on) this.log(true);
    return on;
  }

  /** 这次曝光结束（离开页面、关掉弹窗）；没曝光过就什么也不记 */
  end(): void {
    if (this.asked) this.log(false);
    this.asked = false;
    this.logged = false;
  }

  private log(available: boolean): void {
    if (this.logged || !App.platform.hasCapability('ads')) return;
    this.logged = true;
    trackAd('ad_offer', { placement: this.placement, available, ready: App.platform.adsAvailable() });
  }
}

/** 打开时定了就不再变的入口（弹窗）：这里出不出，顺手把这次曝光记掉 */
export function offerAd(placement: string): boolean {
  const offer = new AdOffer(placement);
  const on = offer.on();
  offer.end();
  return on;
}

let adAt = -Infinity;

/** An ad was on the screen just now, watched to its end or not (the rating card keeps clear of it) */
export function noteAd(): void {
  adAt = adNow();
}

/** When that was last in this launch (seconds, clock.adNow) */
export function lastAdAt(): number {
  return adAt;
}

/** 看激励视频。看完返回 true；没看完、没播成返回 false（没播成时提示，docs/01）。广告还没拉到先等一会儿（waitForAd） */
export async function watchAd(placement: string): Promise<boolean> {
  const wait = await waitForAd();
  if (wait !== 'ready') {
    // 等着的时候切走了（cancel）：玩家不在等了，不提示
    trackAd('ad_rewarded_result', { placement, result: wait === 'cancel' ? 'cancelled' : 'not_ready' });
    if (wait === 'timeout') ui.toast(tr('UI_AD_UNAVAILABLE'));
    return false;
  }
  ui.busy(true);
  // 广告放着的时候不换云端的存档：换了，看完发的奖就记到换下来的那份上。
  // 放行以后到调用方发完奖之间没有别的代码能插进来（都在同一串微任务里）
  const release = App.save.hold();
  let r: AdResult = 'show_failed';
  try {
    r = await App.platform.showRewarded(placement);
    resumeMusic();
  } catch (e) {
    // 广告接口抛错：按没播成，遮罩一定要撤（不然复活、翻倍等入口一直被挡着）
    console.warn('激励视频出错', e);
  } finally {
    ui.busy(false);
    release();
  }
  trackAd('ad_rewarded_result', { placement, result: r });
  if (r === 'done' || r === 'skipped') noteAd();
  if (r === 'done') {
    Meta.markRewarded(App.save.data, adNow());
    trackAd('ad_rewarded', { placement });
    return true;
  }
  if (r !== 'skipped') ui.toast(tr('UI_AD_UNAVAILABLE'));
  return false;
}

// ---------------------------------------------------------------- 奖品

export interface PrizeItem {
  icon: string;
  amount: string;
  /** 单个开奖时写在数量前面（金币 ×100） */
  name?: string;
  /** 横的图：按宽放、高跟着比例，不压成方的 */
  wide?: boolean;
}

export function skillName(id: string): string {
  return tr(`H_SKILL_${id.toUpperCase()}`);
}

/** 一个奖品格：图标 + 数量 */
export function prizeCell(parent: Node, it: PrizeItem, s = 110): Node {
  const n = box('prize', parent, s, s + 40);
  const icon = img(n, it.icon, s * 0.86, it.wide ? undefined : s * 0.86, 'icon');
  at(icon, 0, 16);
  const l = text(n, it.amount, Math.max(28, Math.round(s * 0.28)));
  // A long amount stays over its own picture
  fit(l, s * 1.24, l.fontSize, 20);
  at(l.node, 0, -s / 2 - 8);
  return n;
}

/** 恭喜获得（一个奖品大图）或一组奖品。有翻倍按钮时和「领取」并排：领取在左、小一点，双倍在右、大而亮 */
export function rewardPopup(
  items: PrizeItem[],
  // double：看广告翻倍的按钮。onTap 看广告并发奖，成功返回 true 才关掉这个弹窗、再接 after；
  // 没看完、广告失败时弹窗留着，可以再点（先关弹窗再看广告的话，失败了当天就没处翻倍了）
  // coins：这次发了多少金币。大于 0、这一版有广告、又没有自己的 double 时自动带「双倍」：看完广告再发一份同样多的金币
  // （所有得金币的地方都要有双倍，docs/01）
  // fly：这次给了金币（已经发了），关弹窗时金币飞到金币条，但不带自动的「双倍」（每日礼包：本来就是看广告领的）
  o: { title?: string; onClose?: () => void; double?: { label: string; onTap: () => Promise<boolean>; after?: () => void }; coins?: number; fly?: boolean } = {},
): Popup {
  const bonus = o.coins ?? 0;
  if (!o.double && bonus > 0 && offerAd('rv_double_coin')) {
    o = {
      ...o,
      double: {
        label: tr('UI_CLAIM_DOUBLE'),
        onTap: async () => {
          if (!(await watchAd('rv_double_coin'))) return false;
          const got = Meta.doubleCoins(App.save.data, bonus);
          App.save.write();
          ui.toast(`+${got}`);
          return true;
        },
      },
    };
  }
  const many = items.length > 1;
  const cols = items.length <= 4 ? items.length : 5;
  const rows = Math.ceil(items.length / cols);
  // 标题放在弹窗统一的标题栏里；内容区自上而下：奖品 → 名称数量 → 按钮
  const h = many ? 64 + rows * 196 + 32 + 110 + 32 : 480;
  // 发了金币的：关弹窗时金币从弹窗中间飞到页头的金币条（翻倍了也是关的时候飞一次）
  const onClose = o.onClose;
  const p = openPopup({
    w: 640,
    h,
    title: o.title ?? tr('H_CONGRATS'),
    noClose: true,
    onClose: () => {
      if (bonus > 0 || o.fly) coinsFly([0, 0]);
      onClose?.();
    },
  });
  if (!many && items[0]) {
    const iy = h / 2 - 32 - 110;
    const glow = fx.rays(p.body, 360);
    at(glow, 0, iy);
    const it = items[0];
    const icon = img(p.body, it.icon, 220, it.wide ? undefined : 220, 'icon');
    at(icon, 0, iy);
    fx.popIn(icon, 0.15, 0.35);
    fx.sparkle(p.body, 0, iy, 10, 160, COLOR.yellow);
    const l = text(p.body, it.name ? `${it.name} ${it.amount.startsWith('×') ? it.amount : `×${it.amount}`}` : it.amount, 44);
    at(l.node, 0, iy - 146);
  } else {
    const cw = cols >= 5 ? 116 : 150;
    items.forEach((it, i) => {
      const r = Math.floor(i / cols);
      const c = i % cols;
      const inRow = Math.min(cols, items.length - r * cols);
      const cell = prizeCell(p.body, it, cols >= 5 ? 104 : 128);
      at(cell, (c - (inRow - 1) / 2) * cw, h / 2 - 32 - 88 - r * 196);
      fx.popIn(cell, 0.1 + i * 0.07, 0.25);
    });
  }
  const y = -h / 2 + 32 + 55;
  if (!o.double) {
    const take = button(p.body, { color: 'green', w: 420, h: 110, label: tr('UI_CLAIM'), fontSize: 48, onTap: () => p.close() });
    at(take.node, 0, y);
  } else {
    const d = o.double;
    const take = button(p.body, { color: 'green', w: 210, h: 96, label: tr('UI_CLAIM'), fontSize: 38, onTap: () => p.close() });
    at(take.node, -175, y);
    const db = button(p.body, {
      color: 'yellow',
      w: 320,
      h: 118,
      label: d.label,
      fontSize: 48,
      icon: 'kit/ic_video',
      onTap: async () => {
        if (!(await d.onTap())) return;
        p.close();
        d.after?.();
      },
    });
    at(db.node, 110, y);
    fx.breathe(db.node, 0.04, 1.1);
  }
  sfx('chest');
  return p;
}

// ---------------------------------------------------------------- 充值和去广告

/** 平台有商店接口就能进充值页和恢复购买；真正能买哪些仍按各商品的当地价格决定。 */
export function storeOpen(): boolean {
  return Iap.products(App.config.eco).length > 0 && (App.platform.hasCapability('iap_restore') || App.platform.hasCapability('iap') || App.config.ui.playtest === true);
}

/**
 * 商店还没连上（后台没建商品）的试玩包、测试包：照样摆出来卖，写默认价，点了不真付款、直接到账，好先验充值页和发货。
 * 两种：网页试玩包（没有商店接口）；带作弊键的测试包（package.sh 打的测试 APK、装到手机的测试 IPA）里商店一件价钱都没回。
 * 商店回了价钱（后台建好了商品）就走真的；上架包没有作弊键，永远走真的
 */
export function storeTest(): boolean {
  if (App.config.ui.playtest === true && !App.platform.hasCapability('iap')) return true;
  return App.platform.testCheats() && !Iap.products(App.config.eco).some((p) => App.platform.iapPrice(p.id) !== '');
}

/** 这件写什么价钱：商店查到的当地价钱；试玩包里商店还没连上写默认价；都没有是空（不摆出来卖） */
export function priceOf(p: Iap.IapProduct): string {
  return App.platform.iapPrice(p.id) || (storeTest() ? p.price : '');
}

/** 现在摆出来卖的：没买过的（礼包只卖一次、去广告买过就没了），而且有价钱 */
export function onSale(): Iap.IapProduct[] {
  return storeOpen() ? Iap.forSale(App.save.data, App.config.eco).filter((p) => priceOf(p) !== '') : [];
}

/** 有没有「恢复购买」这回事：能充值，而且卖着买断的商品（去广告） */
export function canRestorePurchases(): boolean {
  return storeOpen() && Iap.products(App.config.eco).some((p) => p.noAds);
}

/** 付款窗开着（连点两下不弹两次） */
let paying = false;

/** 走一遍付款：提示语在这里出，返回买到了没有。发货在 Boot 里 iapStart 的回调（只有那一处） */
export async function buyProduct(p: Iap.IapProduct): Promise<boolean> {
  if (paying) return false;
  paying = true;
  const test = storeTest();
  let r: string;
  if (test) {
    // 试玩包、商店里还没有商品：不真付款，直接到账
    Iap.grant(App.save.data, App.config.eco, p.id);
    App.save.write();
    if (p.noAds) hideBanner();
    r = 'ok';
  } else {
    ui.busy(true);
    r = await App.platform.purchase(p.id).catch(() => 'fail');
    ui.busy(false);
  }
  paying = false;
  App.platform.track('iap_result', { product: p.id, result: r, test });
  if (r === 'cancel') return false;
  if (r !== 'ok') {
    ui.toast(tr(r === 'pending' ? 'STORE_PENDING' : 'STORE_FAIL'));
    return false;
  }
  sfx('coins');
  ui.toast(tr(test ? 'STORE_TEST' : p.noAds ? 'NOADS_DONE' : 'STORE_DONE'));
  ui.refresh();
  return true;
}

/** 恢复购买（换机、重装后找回去广告；苹果审核要求有这个按钮） */
export async function restorePurchases(): Promise<void> {
  if (paying) return;
  paying = true;
  ui.busy(true);
  const ok = await App.platform.restorePurchases().catch(() => false);
  ui.busy(false);
  paying = false;
  const has = App.save.data.noAds;
  // 找回来了但存档没写进去（写失败、正等重试）：不说成功，说没存上（原生那头这一笔也还没结束，下次启动、回前台再交）
  const unsaved = has && App.save.unsaved;
  App.platform.track('iap_restore', { ok, found: has, saved: !unsaved });
  ui.toast(tr(unsaved ? 'SAVE_FAIL' : !ok ? 'STORE_RESTORE_FAIL' : has ? 'STORE_RESTORED' : 'STORE_RESTORE_NONE'));
  ui.refresh();
}

// ---------------------------------------------------------------- 金币不足

/** 还差多少金币；主按钮「看广告领 N 金币」，次数用完或广告不可用时只给一行提示（docs/01） */
export function needCoins(short: number, after?: () => void, item?: AdItem): void {
  const eco = App.config.eco;
  const p = openPopup({ w: 600, h: 520, title: tr('H_NEED_COINS'), mascot: null });
  // 只给高度，宽度跟图的比例：要领的那样东西的图不一定是方的，硬塞成方的会压扁
  const coins = img(p.body, item ? item.icon : 'icon/coin', undefined, 180, 'coins');
  at(coins, 0, 90);
  fx.rays(p.body, 300).setSiblingIndex(0);
  const l = text(p.body, tr('H_NEED_COINS_LINE', short), 40);
  at(l.node, 0, -40);
  // 买的是一样东西（技能等）：看广告直接领这一个，不限次数（给金币买不起，等于白看）
  // 打开它的那个入口（技能的弹窗，商店）已经记过这个广告位的曝光，这里不再记一遍
  if (item && adsOn()) {
    const b = button(p.body, {
      color: 'yellow',
      w: 480,
      h: 100,
      icon: 'kit/ic_video',
      label: tr('H_WATCH_AD'),
      fontSize: 36,
      onTap: async () => {
        if (!(await watchAd(item.placement))) return;
        p.close();
        item.grant();
      },
    });
    at(b.node, 0, -160);
    // 看广告送东西的按钮一直在喘气（用户 2026-12-07：这类按钮要突出）
    fx.breathe(b.node, 0.04, 1.2);
    return;
  }
  const left = item ? 0 : Meta.freeCoinLeft(App.save.data, eco, today());
  if (left > 0 && offerAd('rv_free_coin')) {
    const b = button(p.body, {
      color: 'yellow',
      w: 480,
      h: 100,
      icon: 'kit/ic_video',
      label: tr('H_WATCH_COINS', eco.freeCoin.amount),
      fontSize: 36,
      onTap: async () => {
        if (!(await watchAd('rv_free_coin'))) return;
        Meta.takeFreeCoin(App.save.data, eco, today());
        App.save.write();
        p.close();
        sfx('coins');
        ui.refresh();
        after?.();
      },
    });
    at(b.node, 0, -160);
    // 看广告送东西的按钮一直在喘气（用户 2026-12-07：这类按钮要突出）
    fx.breathe(b.node, 0.04, 1.2);
  } else {
    const t = text(p.body, tr('UI_NO_COINS'), 32);
    at(t.node, 0, -160);
  }
}

/** 金币不够时看广告直接拿的这一样东西：icon 图标、placement 广告位、grant 看完以后给它 */
export interface AdItem {
  icon: string;
  placement: string;
  grant: () => void;
}

/** 花金币前先问够不够：够返回 true（不扣，扣钱由调用方或 core 的 buy 做一次）；不够弹「金币不足」（买的是一样东西时给「看广告领这一个」） */
export function spend(cost: number, item?: AdItem): boolean {
  const s = App.save.data;
  if (s.coins >= cost) return true;
  needCoins(cost - s.coins, undefined, item);
  return false;
}

// ---------------------------------------------------------------- 道具礼包（docs/01）

/** 第一次过了礼包关：每种道具各送几个，并告诉玩家从下一关起道具要用库存或金币了。关掉后接着 onDone */
export function giftPopup(ids: string[], count: number, onDone: () => void): void {
  const p = openPopup({ w: 620, h: 470, title: tr('GIFT_TITLE'), onClose: onDone });
  ids.forEach((id, i) => {
    const icon = img(p.body, `icon/skill_${id}`, 110, 110, 'icon');
    at(icon, (i - (ids.length - 1) / 2) * 130, 100);
    at(text(icon, `×${count}`, 32).node, 34, -44);
  });
  const line = text(p.body, tr('GIFT_LINE'), 30, { width: 540 });
  at(line.node, 0, -30);
  const ok = button(p.body, { color: 'green', w: 300, h: 100, label: tr('GOT_IT'), onTap: () => p.close() });
  // 机器人代打：没人点，看一眼就自己关
  if (App.flags.autoplay) fx.delay(p.body, 1.5, () => p.close());
  at(ok.node, 0, -150);
  sfx('coin');
}

// ---------------------------------------------------------------- 设置 / 暂停

/** 主页打开 = 设置：三个开关 + 语言；局内打开 = 暂停：三个开关 +「回主页」「重试」（docs/09） */
/** 换语言的选择序号：字体要等读（首次读韩文字体要几秒），读的时候又选了别的语言，先选的那次晚到的结果不能盖掉后选的 */
let switchSeq = 0;

/** 换语言：先读好这种语言的字体，再换文案（换文案会重画整个界面、关掉弹窗），记进存档。只有最后一次选择会生效 */
export async function switchLanguage(lang: string): Promise<void> {
  const seq = ++switchSeq;
  if (lang === language()) return;
  let f: Font | null = null;
  try {
    f = await fontFor(lang);
  } catch (e) {
    console.warn('字体读不出来', e);
  }
  // 读字体的时候又选了别的语言（包括选回当前这个）：这次作废，字体、语言、存档、界面都不动
  if (seq !== switchSeq) return;
  if (f) useFont(f);
  App.save.data.settings.lang = lang;
  App.save.write();
  setLanguage(lang);
}

/** 语言列表：两列，每种语言用它自己的文字写，当前的那个是绿色 */
function languagePopup(): void {
  const langs = App.platform.languages;
  const rows = Math.ceil(langs.length / 2);
  const bw = 262;
  const bh = 84;
  const gap = 16;
  // 上留 76（标题牌压着弹窗上沿那一截）、下留 48
  const h = rows * (bh + gap) - gap + 76 + 48;
  const p = openPopup({ w: 620, h, title: tr('H_LANGUAGE') });
  langs.forEach((c, i) => {
    const col = i % 2;
    const r = Math.floor(i / 2);
    const b = button(p.body, {
      color: c === language() ? 'green' : 'blue',
      w: bw,
      h: bh,
      label: LANGUAGE_NAMES[c] ?? c,
      fontSize: 32,
      onTap: () => {
        p.close();
        void switchLanguage(c);
      },
    });
    // 自称用那种语言自己的字体写：游戏字体没有韩文，韩文字体没有简体字和西里尔字母，各用各的
    void fontFor(c)
      .then((f) => {
        const lb = b.label;
        if (f !== uiFont() && lb?.node.isValid) lb.font = f;
      })
      .catch(() => undefined);
    at(b.node, (col - 0.5) * (bw + gap), h / 2 - 76 - r * (bh + gap) - bh / 2);
  });
}

/** 暂停弹窗的高（不算标题牌）；给了 onGuide（玩法说明）再高 PAUSE_GUIDE_H */
export const PAUSE_H = 528;
export const PAUSE_GUIDE_H = 112;

/** Room for the version line at the bottom of Settings */
const VERSION_H = 28;

/** The arrow at the end of a settings row that opens something */
function more(row: Node): void {
  const arrow = at(img(row, 'kit/ic_next', 30, 30, 'next'), 556 / 2 - 36, 0);
  (arrow.getComponent(Sprite) as Sprite).color = INK.ink;
}

export function settingsPopup(
  mode: 'home' | 'pause',
  o: { onHome?: () => void; onRetry?: () => void; onClose?: () => void; /** 暂停时多一个「玩法说明」键（游戏给了才有） */ onGuide?: () => void } = {},
): void {
  const s = App.save.data;
  // 测试用的按钮（广告测试、难度调试 · 机器人代打）只在测试模式里出（devtools/testMode.ts：设置标题 10 秒内连点 10 下，上架包没有）
  const test = mode === 'home' && TestMode.isOn();
  const adTest = test && App.platform.hasCapability('ad_test');
  const labOn = test && lab.enabled;
  // Buttons of the test mode stand in one row: a short screen has no room for one each
  const tests: { label: string; page: string }[] = [];
  if (adTest) tests.push({ label: tr('UI_AD_TEST'), page: 'adtest' });
  if (labOn) tests.push({ label: '难度调试', page: 'lab' });
  const extra = (tests.length ? 112 : 0) + (App.platform.hasCapability('privacy_options') ? 112 : 0) + (App.platform.hasCapability('privacy_policy') ? 112 : 0) + (App.platform.hasCapability('community') ? 112 : 0);
  const h = mode === 'pause' ? PAUSE_H + (o.onGuide ? PAUSE_GUIDE_H : 0) : 512 + extra + VERSION_H;
  const p = openPopup({ w: 620, h, title: tr(mode === 'pause' ? 'PAUSE_TITLE' : 'UI_SETTINGS'), onClose: o.onClose });
  // App version at the bottom, so players can quote it in a bug report
  if (mode === 'home') {
    void loadPlatformConfig().then((c) => {
      if (!c.version || !p.body.isValid) return;
      // A box of its own: the words are too small to hold a finger on
      const line = at(box('version', p.body, 360, 60), 0, -h / 2 + 30);
      text(line, App.openAll && !App.flags.boost ? `v${c.version} · all open` : `v${c.version}`, 22, { color: INK.sub });
      if (!App.canOpenAll) return;
      // Test packages only: hold the version for a second and everything is open (again: the real locks), core/meta/testOpen.ts
      const letGo = (): void => Tween.stopAllByTarget(line);
      line.on(Node.EventType.TOUCH_START, () => {
        tween(line)
          .delay(1)
          .call(() => {
            App.switchTestOpen();
            p.close();
            ui.go('home');
          })
          .start();
      });
      line.on(Node.EventType.TOUCH_END, letGo);
      line.on(Node.EventType.TOUCH_CANCEL, letGo);
      line.once(Node.EventType.NODE_DESTROYED, letGo);
    });
  }
  // 隐藏入口：标题「设置」10 秒内连点 10 下打开测试模式（再连点 10 下关上），重开设置就出（或收起）测试按钮，不弹任何字。点着没声音、不缩放，看不出能点
  const titleBar = mode === 'home' ? p.body.getChildByName('title') : null;
  if (titleBar) {
    onTap(
      titleBar,
      () => {
        if (!TestMode.tap(Date.now())) return;
        // 开着再连点 10 下就关上；不出任何字，别人看不出有这回事
        TestMode.set(!TestMode.isOn());
        p.close();
        settingsPopup(mode, o);
      },
      { press: 0, sound: null },
    );
  }
  const rows: [string, string, keyof typeof s.settings][] = [
    ['kit/ic_music', 'H_MUSIC', 'music'],
    ['kit/ic_sound', 'H_SOUND', 'sound'],
    ['kit/ic_vibrate', 'H_VIBRATION', 'vibrate'],
  ];
  let y = h / 2 - 32 - 48;
  for (const [icon, key, field] of rows) {
    const row = slice(p.body, 'kit/row', 556, 96, 'row');
    at(row, 0, y);
    const ic = img(row, icon, 48, 48, 'icon');
    at(ic, -556 / 2 + 24 + 24, 0);
    const l = text(row, tr(key), 32, { align: 'left' });
    at(l.node, -556 / 2 + 96, 0);
    const tg = img(row, s.settings[field] ? 'skin/f_toggle_on' : 'skin/f_toggle_off', 116, 55, 'toggle');
    at(tg, 196, 0);
    onTap(
      row,
      () => {
        (s.settings as unknown as Record<string, boolean>)[field] = !s.settings[field];
        const on = s.settings[field];
        setImg(tg, on ? 'skin/f_toggle_on' : 'skin/f_toggle_off', 116, 55);
        // 开 = 两个音往上，关 = 两个音往下；开关把手顿一下；打开震动时震一下让人知道是什么手感
        sfx(on ? 'toggleOn' : 'toggleOff');
        fx.squash(tg, 0.88);
        if (field === 'vibrate' && on) buzz('medium');
        App.save.write();
        applySettings();
      },
      { sound: null },
    );
    y -= 96 + 16;
  }
  if (mode === 'home') {
    const row = slice(p.body, 'kit/row', 556, 96, 'lang');
    at(row, 0, y);
    const ic = img(row, 'kit/ic_globe', 48, 48, 'icon');
    at(ic, -556 / 2 + 48, 0);
    const l = text(row, tr('H_LANGUAGE'), 32, { align: 'left' });
    at(l.node, -556 / 2 + 96, 0);
    // The language of now at the right; a tap opens the list
    const cur = text(row, LANGUAGE_NAMES[language()] ?? language(), 30, { align: 'right' });
    at(cur.node, 556 / 2 - 62, 0);
    more(row);
    onTap(row, () => languagePopup());
    y -= 96 + 16;
    // No Restore purchases here (owner 2026-12-10): the shop page has it at the bottom (Apple 3.1.1), and it is rarely used
    // Studio Discord: bug reports and ideas
    if (App.platform.hasCapability('community')) {
      const join = (): void => {
        App.platform.track('discord_open', {});
        App.platform.openCommunity();
      };
      const b = button(p.body, { color: 'blue', w: 556, h: 88, label: tr('UI_DISCORD'), fontSize: 32, onTap: join });
      at(b.node, 0, y - 8);
      y -= 112;
    }
    // 隐私政策：不管有没有广告都要能打开（苹果 5.1.1、Google Play 用户数据政策，docs/06 第 1 节）
    if (App.platform.hasCapability('privacy_policy')) {
      const b = button(p.body, { color: 'blue', w: 556, h: 88, label: tr('UI_PRIVACY_POLICY'), fontSize: 32, onTap: () => App.platform.openPrivacyPolicy() });
      at(b.node, 0, y - 8);
      y -= 112;
    }
    // 广告的隐私选项（欧洲等地要能随时改同意，docs/10 第 5 节）
    if (App.platform.hasCapability('privacy_options')) {
      const b = button(p.body, { color: 'blue', w: 556, h: 88, label: tr('UI_PRIVACY_OPTIONS'), fontSize: 32, onTap: () => App.platform.openPrivacyOptions() });
      at(b.node, 0, y - 8);
      y -= 112;
    }
    // Test mode: ad test, the difficulty page (devtools/: routes, robot play)
    tests.forEach((t, i) => {
      const w = (556 - 12 * (tests.length - 1)) / tests.length;
      const b = button(p.body, { color: 'blue', w, h: 88, label: t.label, fontSize: 28, onTap: () => (p.close(), ui.go(t.page)) });
      at(b.node, -556 / 2 + w / 2 + i * (w + 12), y - 8);
    });
  } else {
    if (o.onGuide) {
      const g = button(p.body, { color: 'blue', w: 556, h: 88, label: tr('GUIDE_TITLE'), fontSize: 32, onTap: () => (p.close(), o.onGuide?.()) });
      at(g.node, 0, y - 8);
      y -= PAUSE_GUIDE_H;
    }
    const home = button(p.body, { color: 'cream', w: 270, h: 112, label: tr('H_TO_HOME'), fontSize: 40, onTap: () => (p.close(), o.onHome?.()) });
    at(home.node, -143, y - 24);
    const retry = button(p.body, { color: 'green', w: 270, h: 112, label: tr('H_RETRY'), fontSize: 40, onTap: () => (p.close(), o.onRetry?.()) });
    at(retry.node, 143, y - 24);
  }
}

// ---------------------------------------------------------------- 金币飞

/** 金币从 from 飞向 to（默认顶栏金币，ui.fx 坐标） */
export function coinsFly(from: [number, number], label?: Label, to?: [number, number]): void {
  // 没给终点：飞到现在页头的金币条（用户 2026-12-10：免费礼包领了金币没动画、充值的金币飞到屏幕中上方）
  if (!to) {
    const head = headCoinsAt();
    to = head?.to ?? [-60, Screen.headY + 12];
    label ??= head?.label;
  }
  for (let i = 0; i < 8; i++) {
    const c = img(ui.fx, 'icon/coin', 48, 48, 'coin');
    at(c, from[0] + (Math.random() - 0.5) * 60, from[1] + (Math.random() - 0.5) * 60);
    fx.flyArc(c, to[0], to[1], 0.5 + i * 0.04, 80, 'quadIn', () => {
      c.destroy();
      if (i === 0) sfx('coin');
    });
  }
  if (label) fx.popIn(label.node, 0.6, 0.2);
}
