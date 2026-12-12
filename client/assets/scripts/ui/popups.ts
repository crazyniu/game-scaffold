// 各页共用的弹窗：恭喜获得 / 十连、金币不足、离开确认、生命、设置 / 暂停、新收藏卡翻面、看广告。
// 版式见 docs/09。
import { Color, Font, Game, Label, Node, Sprite, Vec3, game, tween, UITransform } from 'cc';
import type { CardResult, Prize } from '../core/meta/save';
import type { AdResult } from '../platform/platformBase';
import * as Cards from '../core/meta/cards';
import * as Iap from '../core/meta/iap';
import * as Lives from '../core/meta/lives';
import * as Meta from '../core/meta/meta';
import * as Tasks from '../core/meta/tasks';
import { App } from '../services/app';
import { buzz, applySettings, sfx } from '../services/audio';
import { adNow, now, today } from '../services/clock';
import * as fx from './fx';
import { noAdsIcon } from './noAds';
import { LANGUAGE_NAMES, language, setLanguage, tr } from './i18n';
import { at, box, Btn, button, candyUi, COLOR, DARK_INK, setUiTheme, UI_THEMES, uiTheme, fit, fmt, hex, img, INK, onTap, opacity, setImg, setInk, slice, text, textWidth, twoLines } from './kit';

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
  if (App.platform.adsAvailable()) return Promise.resolve('ready');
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
      if (App.platform.adsAvailable()) return done('ready');
      timer = setTimeout(check, 250);
    };
    game.on(Game.EVENT_HIDE, onHide);
    timer = setTimeout(check, 250);
  });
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
  } catch (e) {
    // 广告接口抛错：按没播成，遮罩一定要撤（不然复活、翻倍等入口一直被挡着）
    console.warn('激励视频出错', e);
  } finally {
    ui.busy(false);
    release();
  }
  trackAd('ad_rewarded_result', { placement, result: r });
  if (r === 'done') {
    Meta.markRewarded(App.save.data, adNow());
    Tasks.add(App.save.data, App.config.eco, today(), 'ad');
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
  /** 收藏卡：稀有度框 */
  rarity?: string;
  /** 横的图：按宽放、高跟着比例，不压成方的 */
  wide?: boolean;
}

/** 卡名走多语言（cards.json 里的 name 只是中文备注）：文案键 CARD_<id> */
export function cardName(id: string): string {
  return tr(`CARD_${id.toUpperCase()}`);
}

export function skillName(id: string): string {
  return tr(`H_SKILL_${id.toUpperCase()}`);
}

export function skillIcon(id: string): string {
  return `icon/skill_${id}`;
}

/** 一组奖品里有多少金币（奖励弹窗的「双倍」按这个数再发一份） */
export function prizeCoins(prizes: readonly Prize[]): number {
  return prizes.reduce((a, p) => a + (p.kind === 'coin' ? (p.amount ?? 0) : 0), 0);
}

export function prizeItems(prizes: Prize[]): PrizeItem[] {
  const out: PrizeItem[] = [];
  for (const p of prizes) {
    if (p.kind === 'coin') out.push({ icon: 'icon/coin', amount: String(p.amount), name: tr('PRIZE_COINS') });
    else if (p.kind === 'skill') out.push({ icon: skillIcon(p.skill ?? 'shuffle'), amount: `×${p.amount ?? 1}`, name: skillName(p.skill ?? 'shuffle') });
    else if (p.kind === 'inf_life') out.push({ icon: 'icon/heart_inf', amount: tr('UI_MINUTES', p.amount ?? 0) });
    else if (p.kind === 'frame') out.push({ icon: 'kit/fx_ring', amount: tr('H_PRIZE_FRAME') });
    else if (p.kind === 'card' && p.card_id) out.push({ icon: `card/${p.card_id}`, amount: tr(`UI_RARITY_${(p.rarity ?? 'common').toUpperCase()}`), rarity: p.rarity, name: cardName(p.card_id) });
  }
  return out;
}

export function cardItem(c: CardResult): PrizeItem {
  return { icon: `card/${c.id}`, amount: tr(`UI_RARITY_${c.rarity.toUpperCase()}`), rarity: c.rarity, name: cardName(c.id) };
}

/**
 * 收藏卡的小卡框（Codex 画的，tools/art/cards_icons.py 切出来）：只有一个大窗口，没有名字白条
 * （奖品里的卡下面那条空白条不要）。aspect = 高 / 宽；win = 窗口的 左、上、右、下（占卡宽高的比例）。
 * 越稀有框越华丽、顶上的装饰越高，所以各张的高不一样
 */
const CARD_FRAME: Record<string, { aspect: number; win: [number, number, number, number] }> = {
  common: { aspect: 495 / 360, win: [0.069, 0.085, 0.928, 0.919] },
  uncommon: { aspect: 531 / 360, win: [0.075, 0.164, 0.922, 0.925] },
  rare: { aspect: 508 / 360, win: [0.083, 0.114, 0.919, 0.919] },
  epic: { aspect: 559 / 360, win: [0.083, 0.199, 0.917, 0.928] },
  legend: { aspect: 557 / 360, win: [0.078, 0.235, 0.919, 0.88] },
};

/**
 * 一张小卡：卡框 + 窗口里的卡面图。返回卡的节点，原点在卡的**下沿中点**，
 * 这样不同稀有度的卡排成一排时底边对齐（上面的装饰高低不同）
 */
export function miniCard(parent: Node, id: string, rarity: string, w: number, name = 'card'): Node {
  const f = CARD_FRAME[rarity] ?? CARD_FRAME.common;
  const h = w * f.aspect;
  const n = box(name, parent, w, h);
  const frame = img(n, `skin/j_card_${rarity in CARD_FRAME ? rarity : 'common'}`, w, h, 'frame');
  at(frame, 0, h / 2);
  const [l, t, r, b] = f.win;
  const size = Math.min(w * (r - l), h * (b - t)) * 0.86;
  const art = img(n, `card/${id}`, size, size, 'art');
  at(art, w * ((l + r) / 2 - 0.5), h * (1 - (t + b) / 2));
  return n;
}

/** 普通卡的高 / 宽（排版按它留高度，更华丽的卡顶上的装饰可以略高出一点） */
export const CARD_ASPECT = 495 / 360;

/**
 * 一个奖品格：图标 + 数量。收藏卡是一张 Codex 画的小卡（稀有度框，窗口里是卡面，没有名字白条），
 * 稀有度写在卡下面、不压在卡上
 */
export function prizeCell(parent: Node, it: PrizeItem, s = 110): Node {
  if (it.rarity) {
    const fw = s * 0.82;
    const fh = fw * CARD_ASPECT;
    const fs = Math.max(22, Math.round(s * 0.2));
    const n = box('prize', parent, s, fh + fs + 10);
    const bottom = -(fh + fs + 10) / 2 + fs + 10;
    const cid = it.icon.startsWith('card/') ? it.icon.slice(5) : '';
    const card = miniCard(n, cid, it.rarity, fw);
    at(card, 0, bottom);
    const l = text(n, it.amount, fs);
    at(l.node, 0, bottom - 6 - fs / 2);
    return n;
  }
  const n = box('prize', parent, s, s + 40);
  const icon = img(n, it.icon, s * 0.86, it.wide ? undefined : s * 0.86, 'icon');
  at(icon, 0, 16);
  const l = text(n, it.amount, Math.max(28, Math.round(s * 0.28)));
  at(l.node, 0, -s / 2 - 8);
  return n;
}

/** 恭喜获得（一个奖品大图）或一组奖品（十连、宝箱）。有翻倍按钮时和「领取」并排：领取在左、小一点，双倍在右、大而亮 */
export function rewardPopup(
  items: PrizeItem[],
  // double：看广告翻倍的按钮。onTap 看广告并发奖，成功返回 true 才关掉这个弹窗、再接 after；
  // 没看完、广告失败时弹窗留着，可以再点（先关弹窗再看广告的话，失败了当天就没处翻倍了）
  // coins：这次发了多少金币。大于 0、这一版有广告、又没有自己的 double 时自动带「双倍」：看完广告再发一份同样多的金币
  // （所有得金币的地方都要有双倍，docs/01）
  // fly：这次给了金币（已经发了），关弹窗时金币飞到金币条，但不带自动的「双倍」（自己另有双倍入口的，比如签到）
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
    const icon = it.rarity ? prizeCell(p.body, it, 220) : img(p.body, it.icon, 220, it.wide ? undefined : 220, 'icon');
    at(icon, 0, iy);
    fx.popIn(icon, 0.15, 0.35);
    fx.sparkle(p.body, 0, iy, 10, 160, COLOR.yellow);
    if (!it.rarity) {
      const l = text(p.body, it.name ? `${it.name} ${it.amount.startsWith('×') ? it.amount : `×${it.amount}`}` : it.amount, 44);
      at(l.node, 0, iy - 146);
    }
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

/** 现在能卖的「去广告」；这一版没有广告、买过了、没查到价钱时是 undefined */
export function noAdsOffer(): Iap.IapProduct | undefined {
  return App.platform.hasCapability('ads') ? onSale().find((p) => p.noAds) : undefined;
}

/** 有没有「恢复购买」这回事：能充值，而且卖着买断的商品（去广告） */
export function canRestorePurchases(): boolean {
  return storeOpen() && Iap.products(App.config.eco).some((p) => p.noAds);
}

/** 去广告的说明（主页右边的入口）：去掉什么、什么照旧，价钱按钮，下面恢复购买 */
export function noAdsPopup(): void {
  const product = noAdsOffer();
  if (!product) return;
  const p = openPopup({ w: 600, h: 640, title: tr('NOADS_TITLE') });
  const icon = noAdsIcon(p.body, 170);
  at(icon, 0, 150);
  fx.popIn(icon, 0.1, 0.3);
  ['NOADS_LINE1', 'NOADS_LINE2'].forEach((key, i) => {
    const l = text(p.body, tr(key), 32);
    at(l.node, 0, 6 - i * 52);
    fit(l, 520, 32, 18);
  });
  const buy = button(p.body, {
    color: 'green',
    w: 420,
    h: 110,
    label: priceOf(product),
    fontSize: 46,
    onTap: async () => {
      if (await buyProduct(product)) p.close();
    },
  });
  at(buy.node, 0, -136);
  const restore = button(p.body, { color: 'blue', w: 420, h: 80, label: tr('STORE_RESTORE'), fontSize: 28, onTap: () => (p.close(), void restorePurchases()) });
  at(restore.node, 0, -244);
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

// ---------------------------------------------------------------- 离开确认

export function confirmLeave(onLeave: () => void): void {
  const p = openPopup({ w: 600, h: 528, title: tr('H_LEAVE_TITLE') });
  const heart = img(p.body, 'icon/heart', 140, 140, 'heart');
  at(heart, -50, 120);
  const minus = text(p.body, '-1', 80, { color: hex('#E8473A') });
  at(minus.node, 80, 120);
  const line = text(p.body, tr('H_LEAVE_LINE'), 32);
  at(line.node, 0, 10);
  const keep = button(p.body, { color: 'green', w: 440, h: 100, label: tr('H_KEEP_PLAYING'), fontSize: 40, onTap: () => p.close() });
  at(keep.node, 0, -84);
  const leave = button(p.body, { color: 'blue', w: 440, h: 88, label: tr('H_LEAVE'), fontSize: 34, onTap: () => (p.close(), onLeave()) });
  at(leave.node, 0, -190);
}

// ---------------------------------------------------------------- 生命

const mmss = (sec: number) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

/**
 * 生命弹窗：五颗心、一行恢复倒计时，下面四个一样大的按钮排成两行——看广告 +1、分享 +1、金币买 1 条、金币补满。
 * 按钮上只写结果（+1、补满）和代价（剩几次、多少金币），不写长句
 */
export function livesPopup(onChange?: () => void): void {
  const eco = App.config.eco;
  const s = App.save.data;
  const day = today();
  const adLeft = Lives.adLeft(s, eco, day);
  const adOn = adLeft > 0 && offerAd('rv_life');
  // 按钮两个一行：有看广告那个是三个、两行；没有（第一版不接广告）只有一行，弹窗跟着矮一截（底下空太多）
  const rows = adOn ? 2 : 1;
  const ROW_H = 112;
  const ROW_G = 16;
  const popH = 402 + (rows - 1) * (ROW_H + ROW_G);
  const top = popH / 2;
  const p = openPopup({ w: 620, h: popH, title: tr('H_LIVES_TITLE') });
  const hearts: Node[] = [];
  for (let i = 0; i < eco.lives.max; i++) {
    const h = img(p.body, 'icon/heart', 92, 92, 'heart');
    at(h, (i - (eco.lives.max - 1) / 2) * 102, top - 89);
    hearts.push(h);
  }
  const pill = slice(p.body, 'kit/row', 380, 68, 'timer');
  at(pill, 0, top - 183);
  const tIcon = img(pill, 'kit/ic_timer', 40, 40, 'icon');
  const tLabel = text(pill, '', 32);
  // 按钮建好以后，命数一变（自然恢复、买了、看了广告）就重写按钮上的次数和补满价
  let built = false;
  let shown = -1;
  const refresh = () => {
    const t = now();
    const n = Lives.count(s, eco, t);
    if (built && n !== shown) syncButtons();
    shown = n;
    hearts.forEach((h, i) => ((h.getComponent(Sprite) as Sprite).grayscale = i >= n));
    const inf = Lives.isUnlimited(s, t);
    const full = !inf && n >= eco.lives.max;
    tLabel.string = inf ? tr('H_INF_LEFT', mmss(Lives.unlimitedLeft(s, t))) : full ? tr('H_LIVES_FULL') : tr('H_NEXT_LIFE', mmss(Lives.secondsToNext(s, eco, t)));
    fit(tLabel, 380 - 100, 32, 20);
    // 图标 + 字一起居中；满了就只有字
    tIcon.active = !full;
    const w = textWidth(tLabel);
    at(tIcon, -w / 2 - 6, 0);
    at(tLabel.node, full ? 0 : 22, 0);
  };
  refresh();
  tween(p.body)
    .repeatForever(tween(p.body).delay(1).call(refresh))
    .start();
  const changed = () => {
    App.save.write();
    sfx('coin');
    refresh();
    syncButtons();
    ui.refresh();
    onChange?.();
  };
  const isFull = () => Lives.count(s, eco, now()) >= eco.lives.max;
  // [颜色, 主文字, 主文字前的图标, 小字, 小字前的图标, 能不能点, 点了做什么]；sub 是函数的那一格每次变动后重写（剩几次、补满价）
  type Opt = { color: 'yellow' | 'blue' | 'green'; main: string; mainIcon: string | null; sub: () => string; subIcon: string | null; on: () => boolean; tap: () => void };
  const opts: Opt[] = [];
  const adsNow = () => Lives.adLeft(s, eco, today());
  if (adOn) {
    opts.push({
      color: 'yellow',
      main: '+1',
      mainIcon: 'kit/ic_video',
      sub: () => tr('ADS_LEFT', adsNow()),
      subIcon: null,
      // 今天的次数用完了：按钮还在、变灰、写剩 0 次（docs/01）。只在打开弹窗时算一次的话，看完最后一次还能再点、白看一条
      on: () => adsNow() > 0,
      tap: async () => {
        if (adsNow() <= 0) return syncButtons();
        if (isFull()) return ui.toast(tr('H_LIVES_FULL'));
        if (!(await watchAd('rv_life'))) return;
        // 看广告的这会儿自然回满了：不加也不扣次数，如实说已满
        if (!Lives.claimAd(s, eco, today(), now())) {
          refresh();
          syncButtons();
          return ui.toast(adsNow() > 0 ? tr('H_LIVES_FULL') : tr('ADS_LEFT', 0));
        }
        changed();
      },
    });
  }
  opts.push({
    color: 'blue',
    main: '+1',
    mainIcon: 'icon/heart',
    sub: () => fmt(eco.lives.buyOneCoins),
    subIcon: 'icon/coin',
    on: () => true,
    tap: () => {
      if (isFull()) return ui.toast(tr('H_LIVES_FULL'));
      if (!spend(eco.lives.buyOneCoins)) return;
      Lives.buyOne(s, eco, now());
      changed();
    },
  });
  opts.push({
    color: 'green',
    main: tr('H_REFILL'),
    mainIcon: null,
    // 只缺一两条时补满按条算，不比单买贵（Lives.refillPrice）；满了写原价
    sub: () => fmt(Lives.refillPrice(s, eco, now()) || eco.lives.refillCoins),
    subIcon: 'icon/coin',
    on: () => true,
    tap: () => {
      if (isFull()) return ui.toast(tr('H_LIVES_FULL'));
      if (!spend(Lives.refillPrice(s, eco, now()))) return;
      Lives.buyRefill(s, eco, now());
      changed();
    },
  });
  // 两个一行；只有三个时第一个占一整行
  const W = 270;
  const H = ROW_H;
  const G = ROW_G;
  let y = top - 293;
  let i = 0;
  const made: [Btn, Opt][] = [];
  while (i < opts.length) {
    const wide = (opts.length - i) % 2 === 1;
    const row = wide ? [opts[i]] : [opts[i], opts[i + 1]];
    row.forEach((o, k) => {
      const b = button(p.body, { color: o.color, w: wide ? W * 2 + G : W, h: H, onTap: () => void o.tap() });
      at(b.node, wide ? 0 : (k - 0.5) * (W + G), y);
      made.push([b, o]);
    });
    i += row.length;
    y -= H + G;
  }
  function syncButtons(): void {
    for (const [b, o] of made) {
      if (!b.node.isValid) continue;
      const row = b.node.getChildByName('row') as Node;
      for (const c of row.children.filter((c) => c.name === 'l1' || c.name === 'l2')) {
        c.removeFromParent();
        c.destroy();
      }
      twoLines(b, o.main, o.sub(), o.subIcon, o.mainIcon);
      b.setEnabled(o.on());
    }
  }
  syncButtons();
  built = true;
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
/** 两段切换键上的短名字（「简体中文」放不下） */
const SEG_NAME: Record<string, string> = { zh_CN: '中文', en: 'English' };
/** 语言选择里没选中那一段的字色（主题 1） */
const SEG_DIM = hex('#5E86C0');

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

/** Candy pause popup height (no title; plus SET_BTN with the guide button) */
const PAUSE_H = 450;

/** Candy settings popup (owner 2026-12-12): width, padding, switch inset height and key size, gap, button rows */
const SET_W = 600;
const SET_PAD = 34;
const SET_INSET = 236;
const SET_KEY = 116;
const SET_GAP = 30;
const SET_BTN = 104;
const SET_BIG = 116;


/** Settings popup: the candy layout (theme 2) or the frosted / flat one (theme 1); see kit uiTheme */
export function settingsPopup(
  mode: 'home' | 'pause',
  o: { onHome?: () => void; onRetry?: () => void; onClose?: () => void; /** 暂停时多一个「玩法说明」键（游戏给了才有） */ onGuide?: () => void } = {},
): void {
  (candyUi() ? settingsCandy : settingsGlass)(mode, o);
}

/** 隐藏入口：标题「设置」10 秒内连点 10 下打开测试模式（再连点 10 下关上），重开设置就出（或收起）测试按钮，不弹任何字。点着没声音、不缩放，看不出能点 */
function testModeTitle(p: Popup, mode: 'home' | 'pause', o: Parameters<typeof settingsPopup>[1]): void {
  const titleBar = mode === 'home' ? p.body.getChildByName('title') : null;
  if (!titleBar) return;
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

/**
 * UI theme picker and result screen gallery (owner 2026-12-12: to compare themes and result screens): home settings in
 * every build but the store builds, when home.json `themeSwitch` is on. Store builds use home.json `theme` and never show it.
 * A debug tool like the lab button, so its words are written here, not in strings.csv
 */
function themeSwitchOn(mode: 'home' | 'pause'): boolean {
  return mode === 'home' && App.config.home.themeSwitch === true && TestMode.available();
}

/**
 * The test-build row at the popup's bottom (y = its centre): "UI theme" opens the theme list, "Result screens" the page
 * showing every result screen layout side by side (pages/resultLab.ts), to pick from
 */
function themeButton(p: Popup, y: number, w: number, h: number): void {
  const cur = UI_THEMES.find((t) => t.id === uiTheme());
  const gap = 16;
  const tw = Math.round((w - gap) * 0.6);
  const t = button(p.body, { color: 'yellow', w: tw, h, label: `界面：${cur?.name ?? uiTheme()}`, fontSize: 28, onTap: () => (p.close(), themePopup()) });
  at(t.node, -w / 2 + tw / 2, y);
  const rw = w - gap - tw;
  const r = button(p.body, { color: 'blue', w: rw, h, label: '结算画面', fontSize: 28, onTap: () => (p.close(), ui.go('resultlab')) });
  at(r.node, w / 2 - rw / 2, y);
}

/** Theme list (test builds): one button per theme, the current one green; picking one saves it and redraws every page */
function themePopup(): void {
  const bh = 88;
  const gap = 16;
  const h = UI_THEMES.length * (bh + gap) - gap + 76 + 48;
  const p = openPopup({ w: 560, h, title: '界面主题' });
  UI_THEMES.forEach((def, i) => {
    const b = button(p.body, {
      color: def.id === uiTheme() ? 'green' : 'blue',
      w: 460,
      h: bh,
      label: def.name,
      fontSize: 32,
      onTap: () => {
        p.close();
        if (def.id === uiTheme()) return;
        App.save.data.settings.theme = def.id;
        App.save.write();
        setUiTheme(def.id);
      },
    });
    at(b.node, 0, h / 2 - 76 - i * (bh + gap) - bh / 2);
  });
}

/** 暂停弹窗的高（不算标题牌；横幅让不让开看它，game/flow.ts） */
export function pauseHeight(): number {
  return candyUi() ? PAUSE_H : GLASS_PAUSE_H;
}
/** Theme 1 pause popup: height, and the extra height of the guide button row */
const GLASS_PAUSE_H = 528;
const GLASS_PAUSE_GUIDE_H = 112;

function settingsCandy(
  mode: 'home' | 'pause',
  o: { onHome?: () => void; onRetry?: () => void; onClose?: () => void; /** 暂停时多一个「玩法说明」键（游戏给了才有） */ onGuide?: () => void } = {},
): void {
  const s = App.save.data;
  // 测试用的按钮（广告测试、难度调试 · 机器人代打）只在测试模式里出（devtools/testMode.ts：设置标题 10 秒内连点 10 下，上架包没有）
  const test = mode === 'home' && TestMode.isOn();
  const adTest = test && App.platform.hasCapability('ad_test');
  const labOn = test && lab.enabled;
  const themeOn = themeSwitchOn(mode);
  const extra = (themeOn ? SET_BTN : 0) + (adTest ? SET_BTN : 0) + (App.platform.hasCapability('privacy_options') ? SET_BTN : 0) + (App.platform.hasCapability('privacy_policy') ? SET_BTN : 0) + (labOn ? SET_BTN : 0);
  // Candy settings (owner 2026-12-12, from the reference): an inset with the switches as square keys, then buttons
  const h = SET_PAD + SET_INSET + (mode === 'pause' ? SET_GAP + (o.onGuide ? SET_BTN : 0) + SET_BIG : SET_GAP + SET_BTN + extra) + SET_PAD;
  const p = openPopup({ w: SET_W, h, title: tr(mode === 'pause' ? 'PAUSE_TITLE' : 'UI_SETTINGS'), onClose: o.onClose });
  testModeTitle(p, mode, o);
  if (themeOn) themeButton(p, h / 2 - h + SET_PAD + (SET_BTN - 16) / 2, SET_W - 100, SET_BTN - 16);
  const rows: [string, string, keyof typeof s.settings][] = [
    ['kit/ic_music', 'H_MUSIC', 'music'],
    ['kit/ic_sound', 'H_SOUND', 'sound'],
    ['kit/ic_vibrate', 'H_VIBRATION', 'vibrate'],
  ];
  const IW = SET_W - 100;
  let y = h / 2 - SET_PAD - SET_INSET / 2;
  const inset = slice(p.body, 'kit/row', IW, SET_INSET, 'switches');
  at(inset, 0, y);
  rows.forEach(([icon, key, field], i) => {
    const x = (i - (rows.length - 1) / 2) * (IW / rows.length);
    const l = text(inset, tr(key), 32, { sharp: 2 });
    fit(l, (IW / rows.length - 12) / l.node.scale.x, 64, 40);
    at(l.node, x, SET_INSET / 2 - 50);
    const k = img(inset, s.settings[field] ? 'skin/c_key_green' : 'skin/c_key_gray', SET_KEY, SET_KEY, `key_${field}`);
    at(k, x, -24);
    at(img(k, icon, SET_KEY * 0.58, SET_KEY * 0.58, 'icon'), 0, SET_KEY * 0.03);
    onTap(
      k,
      () => {
        (s.settings as unknown as Record<string, boolean>)[field] = !s.settings[field];
        const on = s.settings[field];
        setImg(k, on ? 'skin/c_key_green' : 'skin/c_key_gray', SET_KEY, SET_KEY);
        // 开 = 两个音往上，关 = 两个音往下；键顿一下；打开震动时震一下让人知道是什么手感
        sfx(on ? 'toggleOn' : 'toggleOff');
        if (field === 'vibrate' && on) buzz('medium');
        App.save.write();
        applySettings();
      },
      { sound: null, press: 0.9 },
    );
  });
  y -= SET_INSET / 2 + SET_GAP;
  if (mode === 'home') {
    // Language: a blue button with the globe and the current language
    const langs = App.platform.languages;
    const lb = button(p.body, {
      color: 'blue',
      w: IW,
      h: SET_BTN - 16,
      label: (langs.length === 2 ? SEG_NAME[language()] : null) ?? LANGUAGE_NAMES[language()] ?? language(),
      icon: 'kit/ic_globe',
      fontSize: 34,
      onTap: () => (langs.length === 2 ? void switchLanguage(language() === langs[0] ? langs[1] : langs[0]) : languagePopup()),
    });
    at(lb.node, 0, y - (SET_BTN - 16) / 2);
    y -= SET_BTN;
    // No Restore purchases here (owner 2026-12-10): the shop page has it at the bottom (Apple 3.1.1), and it is rarely used
    // 隐私政策：不管有没有广告都要能打开（苹果 5.1.1、Google Play 用户数据政策，docs/06 第 1 节）
    if (App.platform.hasCapability('privacy_policy')) {
      const b = button(p.body, { color: 'blue', w: IW, h: SET_BTN - 16, label: tr('UI_PRIVACY_POLICY'), fontSize: 32, onTap: () => App.platform.openPrivacyPolicy() });
      at(b.node, 0, y - (SET_BTN - 16) / 2);
      y -= SET_BTN;
    }
    // 广告的隐私选项（欧洲等地要能随时改同意，docs/10 第 5 节）
    if (App.platform.hasCapability('privacy_options')) {
      const b = button(p.body, { color: 'blue', w: IW, h: SET_BTN - 16, label: tr('UI_PRIVACY_OPTIONS'), fontSize: 32, onTap: () => App.platform.openPrivacyOptions() });
      at(b.node, 0, y - (SET_BTN - 16) / 2);
      y -= SET_BTN;
    }
    if (adTest) {
      const b = button(p.body, { color: 'blue', w: IW, h: SET_BTN - 16, label: tr('UI_AD_TEST'), fontSize: 32, onTap: () => (p.close(), ui.go('adtest')) });
      at(b.node, 0, y - (SET_BTN - 16) / 2);
      y -= SET_BTN;
    }
    // 难度调试页（测试模式才有，devtools/；调试用，字直接写）：看路线、试玩、机器人代打（从这关起）都在里面
    if (labOn) {
      const b = button(p.body, { color: 'blue', w: IW, h: SET_BTN - 16, label: '难度调试 · 机器人代打', fontSize: 32, onTap: () => (p.close(), ui.go('lab')) });
      at(b.node, 0, y - (SET_BTN - 16) / 2);
    }
  } else {
    if (o.onGuide) {
      const g = button(p.body, { color: 'blue', w: IW, h: SET_BTN - 16, label: tr('GUIDE_TITLE'), fontSize: 32, onTap: () => (p.close(), o.onGuide?.()) });
      at(g.node, 0, y - (SET_BTN - 16) / 2);
      y -= SET_BTN;
    }
    // Reference: green Restart on the left, red Home on the right
    const bw = (IW - 30) / 2;
    const retry = button(p.body, { color: 'green', w: bw, h: SET_BIG - 8, label: tr('H_RETRY'), fontSize: 42, onTap: () => (p.close(), o.onRetry?.()) });
    at(retry.node, -bw / 2 - 15, y - (SET_BIG - 8) / 2 - 8);
    const home = button(p.body, { color: 'red', w: bw, h: SET_BIG - 8, label: tr('H_TO_HOME'), fontSize: 42, onTap: () => (p.close(), o.onHome?.()) });
    at(home.node, bw / 2 + 15, y - (SET_BIG - 8) / 2 - 8);
  }
}

function settingsGlass(
  mode: 'home' | 'pause',
  o: { onHome?: () => void; onRetry?: () => void; onClose?: () => void; /** 暂停时多一个「玩法说明」键（游戏给了才有） */ onGuide?: () => void } = {},
): void {
  const s = App.save.data;
  // 测试用的按钮（广告测试、难度调试 · 机器人代打）只在测试模式里出（devtools/testMode.ts：设置标题 10 秒内连点 10 下，上架包没有）
  const test = mode === 'home' && TestMode.isOn();
  const adTest = test && App.platform.hasCapability('ad_test');
  const labOn = test && lab.enabled;
  const themeOn = themeSwitchOn(mode);
  const extra = (themeOn ? 112 : 0) + (adTest ? 112 : 0) + (App.platform.hasCapability('privacy_options') ? 112 : 0) + (App.platform.hasCapability('privacy_policy') ? 112 : 0) + (labOn ? 112 : 0);
  const h = mode === 'pause' ? GLASS_PAUSE_H + (o.onGuide ? GLASS_PAUSE_GUIDE_H : 0) : 512 + extra;
  const p = openPopup({ w: 620, h, title: tr(mode === 'pause' ? 'PAUSE_TITLE' : 'UI_SETTINGS'), onClose: o.onClose });
  testModeTitle(p, mode, o);
  if (themeOn) themeButton(p, -h / 2 + 88, 556, 88);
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
    const langs = App.platform.languages;
    if (langs.length === 2) {
      // 只有两种语言（微信：简体、英文）：一个两段的切换键
      const seg = slice(row, 'kit/seg_bg', 256, 64, 'seg');
      at(seg, 556 / 2 - 16 - 128, 0);
      const on = slice(seg, 'kit/seg_on', 128, 64, 'on');
      const names = langs.map((c, i) => {
        const t = text(seg, SEG_NAME[c] ?? LANGUAGE_NAMES[c] ?? c, 26);
        at(t.node, i === 0 ? -64 : 64, 2);
        return t;
      });
      const place = () => {
        const first = language() === langs[0];
        at(on, first ? -64 : 64, 0);
        // 深色凹槽里，选中的一段是蓝色果冻；没选中的字淡一点
        names[0].color = first ? COLOR.white : SEG_DIM;
        names[1].color = first ? SEG_DIM : COLOR.white;
      };
      place();
      onTap(seg, () => void switchLanguage(language() === langs[0] ? langs[1] : langs[0]));
    } else {
      // 语言多（App）：右边写当前语言，点了弹语言列表
      const cur = text(row, `${LANGUAGE_NAMES[language()] ?? language()}  ›`, 30, { align: 'right' });
      at(cur.node, 556 / 2 - 28, 0);
      onTap(row, () => languagePopup());
    }
    y -= 96 + 16;
    // No Restore purchases here (owner 2026-12-10): the shop page has it at the bottom (Apple 3.1.1), and it is rarely used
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
    if (adTest) {
      const b = button(p.body, { color: 'blue', w: 556, h: 88, label: tr('UI_AD_TEST'), fontSize: 32, onTap: () => (p.close(), ui.go('adtest')) });
      at(b.node, 0, y - 8);
      y -= 112;
    }
    // 难度调试页（测试模式才有，devtools/；调试用，字直接写）：看路线、试玩、机器人代打（从这关起）都在里面
    if (labOn) {
      const b = button(p.body, { color: 'blue', w: 556, h: 88, label: '难度调试 · 机器人代打', fontSize: 32, onTap: () => (p.close(), ui.go('lab')) });
      at(b.node, 0, y - 8);
    }
  } else {
    if (o.onGuide) {
      const g = button(p.body, { color: 'blue', w: 556, h: 88, label: tr('GUIDE_TITLE'), fontSize: 32, onTap: () => (p.close(), o.onGuide?.()) });
      at(g.node, 0, y - 8);
      y -= GLASS_PAUSE_GUIDE_H;
    }
    const home = button(p.body, { color: 'blue', w: 270, h: 112, label: tr('H_TO_HOME'), fontSize: 40, onTap: () => (p.close(), o.onHome?.()) });
    at(home.node, -143, y - 24);
    const retry = button(p.body, { color: 'green', w: 270, h: 112, label: tr('H_RETRY'), fontSize: 40, onTap: () => (p.close(), o.onRetry?.()) });
    at(retry.node, 143, y - 24);
  }
}

// ---------------------------------------------------------------- 新收藏卡

export const RARITY_GLOW: Record<string, Color> = {
  common: new Color(220, 230, 245),
  uncommon: new Color(140, 240, 110),
  rare: new Color(110, 190, 255),
  epic: new Color(210, 140, 255),
  legend: new Color(255, 214, 64),
};

/**
 * 新收藏卡亮相：卡背朝上弹出 → 翻面 → 正面 + 稀有度光圈；史诗、传说加金光、火花、彩纸和全屏闪；
 * 卡翻完才能点击继续。重复卡写「已拥有，换 N 金币」。多张依次翻
 */
export function revealCards(cards: CardResult[], done?: () => void): void {
  if (cards.length === 0) {
    done?.();
    return;
  }
  const [c, ...rest] = cards;
  const p = openPopup({ w: Screen.W, h: Screen.H, noClose: true, mascot: null, onClose: () => revealCards(rest, done) });
  const panel = p.body.getChildByName('frame');
  if (panel) panel.active = false;
  // 没有卡片底板：字直接压在压暗的背景上，用白字深描边
  setInk(p.body, DARK_INK);
  // 亮卡是全屏时刻：背景压得更暗，下面的按钮、文字不抢眼
  const dim = p.root.getChildByName('dim')?.getComponent(Sprite);
  if (dim) dim.color = new Color(0, 14, 44, 225);
  const epic = Cards.rank(App.config.eco, c.rarity) >= 3;
  const glow = fx.rays(p.body, 620);
  (glow.getComponent(Sprite) as Sprite).color = RARITY_GLOW[c.rarity] ?? COLOR.white;
  opacity(glow).opacity = 0;
  const card = box('card', p.body, 380, 508);
  at(card, 0, 60);
  const back = img(card, 'icon/card_back', 370, 508, 'back');
  const front = box('front', card, 380, 508);
  img(front, `skin/f_card_${c.rarity}`, 380, 508, 'frame');
  const art = img(front, `card/${c.id}`, 270, 270, 'art');
  at(art, 0, 64);
  fx.bob(art, 6, 2.2);
  const sp = App.config.cardById.get(c.id);
  // 名字在卡框下面那条浅色名字条上：深蓝字、不描边
  const name = text(front, sp ? cardName(sp.id) : c.id, 40, { color: INK.ink, outline: null, shadow: false });
  at(name.node, 0, -160);
  // 名字条宽 293：卡名都放得下，不缩字
  fit(name, 270, 40, 24);
  // 稀有度写在卡片上面（放下面挤着「已自动换成」那一行），翻完才出来
  const rar = text(p.body, tr(`UI_RARITY_${c.rarity.toUpperCase()}`), 44, { color: RARITY_GLOW[c.rarity] });
  at(rar.node, 0, 60 + 254 + 50);
  rar.node.active = false;
  front.active = false;
  // 新卡写「新收藏！」；重复卡是自动换成金币的（docs/01），写清楚「已自动换成」+ 金币图标和数量，不让人以为要自己去换
  const lineY = 60 - 254 - 56;
  const line = text(p.body, c.is_new ? tr('CARD_RARITY_NEW') : tr('UI_CARD_OWNED'), c.is_new ? 40 : 34);
  at(line.node, 0, lineY);
  if (!c.is_new) {
    line.updateRenderData(true);
    const tw = (line.node.getComponent(UITransform) as UITransform).width;
    const amount = text(line.node, `+${c.coins}`, 44, { color: COLOR.yellow, align: 'left' });
    amount.updateRenderData(true);
    const aw = (amount.node.getComponent(UITransform) as UITransform).width;
    // 一行：文字 · 金币图标 · +N，整体居中
    const total = tw + 14 + 48 + 8 + aw;
    at(line.node, -total / 2 + tw / 2, lineY);
    at(img(line.node, 'icon/coin', 48, 48, 'coin'), tw / 2 + 14 + 24, 0);
    at(amount.node, tw / 2 + 14 + 48 + 8, 0);
  }
  line.node.active = false;
  // 「继续」是个按钮（原来是一行「点击继续」的字）；翻完才出来
  const cont = button(p.body, { color: 'green', w: 300, h: 92, label: tr('TAP_CONTINUE'), onTap: () => ready && p.close() });
  at(cont.node, 0, lineY - 110);
  cont.node.active = false;
  let ready = false;
  fx.popIn(card, 0.05, 0.35);
  sfx('card');
  tween(card)
    .delay(0.6)
    .to(0.18, { scale: new Vec3(0.02, 1.05, 1) }, { easing: 'quadIn' })
    .call(() => {
      back.active = false;
      front.active = true;
      tween(opacity(glow)).to(0.25, { opacity: 255 }).start();
      if (epic) {
        fx.flash(p.root, Screen.W, Screen.H, 200, RARITY_GLOW[c.rarity]);
        fx.confetti(p.root, 0, 200, 60, 420);
        buzz('medium');
      }
      fx.sparkle(p.body, 0, 60, epic ? 20 : 10, 280, RARITY_GLOW[c.rarity], epic ? 48 : 34);
      sfx(epic ? 'firework' : 'star');
    })
    .to(0.22, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
    .call(() => {
      line.node.active = true;
      rar.node.active = true;
      cont.node.active = true;
      fx.popIn(cont.node, 0, 0.25);
      ready = true;
      // 机器人代打：没人点，看一眼就自己翻下一张
      if (App.flags.autoplay) fx.delay(p.body, 1.2, () => p.close());
    })
    .start();
  // 全屏的 body 会拦下所有触摸（blockInput），点击要挂在它上面，挂在 root 上收不到
  onTap(p.body, () => ready && p.close(), { press: 0, sound: null });
}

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
