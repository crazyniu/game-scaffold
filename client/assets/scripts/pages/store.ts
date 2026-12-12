// 充值页（docs/09、docs/10 第 5.3 节）：最上面「去广告」大卡（没买过才有），中间礼包大卡（金币 + 道具），下面两列金币包，
// 最下面「恢复购买」（苹果审核要求卖买断商品的 App 带这个按钮）。
// 价钱按钮写平台给的当地价钱（App.platform.iapPrice）；商店没查到价钱的商品不摆出来（没在后台建、这个地区不卖、还没查到），
// 不先写 economy.json 的美元默认价——写了点下去也买不成，价钱也可能和当地的对不上。价钱后来才查到就重画（refresh）。
// 只有试玩包、测试包里商店还没连上时（storeTest：不真付款、直接到账）写默认价。
// 付款走平台层（iOS 苹果内购、Android Google Play 结算），发货只有一处：Boot 里 iapStart 的回调（core/meta/iap.ts 的 deliver）。
// 样子是这款游戏自己的（docs/09；从 Animal Out 搬来，和礼包、集市、收藏几页一套）：背景是虚化的主页背景，
// 卡片是深色磨砂面板，标题不垫标题牌；价钱按钮、角标、金币条是底座的。底下是页签栏（pages/tabs.ts），不放返回键。
import { Node, Sprite, UITransform } from 'cc';
import type { IapProduct } from '../core/meta/iap';
import { glassCell, glassPanel, pageBg } from '../ui/glass';
import * as fx from '../ui/fx';
import { App } from '../services/app';
import { tr } from '../ui/i18n';
import { at, box, button, candyUi, Capsule, fit, fmt, fmtCoins, hex, img, onTap, plate, slice, text } from '../ui/kit';
import { noAdsIcon } from '../ui/noAds';
import { buyProduct, canRestorePurchases, coinsFly, onSale, priceOf, restorePurchases, skillIcon } from '../ui/popups';
import { Screen } from '../ui/screen';
import type { Scroller } from '../ui/scroll';
import { Page, enterStagger, headBottom, pageHead, pageScroller, ui } from '../ui/shell';
import { hideTabs, refreshTabs, showTabs, tabPad, tabsOn } from './tabs';

const M = 20;
/**
 * Candy shop (theme 2): every size and offset below is the reference's own layout (its Unity scene, 720-wide canvas matched
 * on width, so x750/720; fonts converted from its Mikado Black, cap 0.743 of the size, to ours, cap 0.671: x1.153).
 * Offer card ("Packege" 720x360 in its list): cream top 660x230 (+50), the coloured strip under it 680x130 (-130), so the
 * strip is 20 wider than the card; in the top the picture 300 (-140,-10) and the tan cell 300x190 (+160,-5) with the items;
 * on the strip the name (-115,+13, 44.5 left aligned) and the green price button 230x85 (+195,+10, 44.5); the sash 180 at
 * (-246,+27). Cards follow each other every 360 (no gap: the strip's lower edge is its shadow)
 */
const R = 750 / 720;
const FONT = R * (0.743 / 0.671);
const CARD_W = 660 * R;
const CARD_TOP_H = 230 * R;
const STRIP_W = 680 * R;
const STRIP_H = 130 * R;
const CARD_PITCH = 360 * R;
const ART = 300 * R;
const CELL_W = 300 * R;
const CELL_H = 190 * R;
const CELL_X = 160 * R;
const ART_X = -140 * R;
const NAME_X = -115 * R;
const NAME_W = 350 * R;
const NAME_FONT = Math.round(44.5 * FONT);
const PRICE_X = 195 * R;
const PRICE_W = 230 * R;
const PRICE_H = 85 * R;
const PRICE_FONT = Math.round(44.5 * FONT);
const LINE_UP = 13 * R;
/** Items in the tan cell: boosters 80x65 at (+-70, +40) with "x2" (36) at (+35,-20) from each; the coin pile 120 at (0,-40) */
const ITEM_DX = 70 * R;
const ITEM_DY = 40 * R;
const ITEM = 80 * R;
const ITEM_COIN = 120 * R;
const ITEM_FONT = Math.round(36 * FONT);
const COUNT_DX = 35 * R;
const COUNT_DY = -20 * R;
/** Corner sash 180 at (-246,+27) of the card top, its word (about 23) along the band */
const SASH = 180 * R;
const SASH_X = -246 * R;
const SASH_Y = 27 * R;
const SASH_FONT = Math.round(23 * FONT);
/**
 * Section head ("Title", 80 tall in the list): the gold line 36 across the whole page, the rim plate 650x80, the coloured
 * plate inside 635x62 (+3), its words 44.5. The list starts with the first head's centre 250 below the screen top
 */
const SEC_H = 80 * R;
const SEC_W = 650 * R;
const SEC_LINE = 36 * R;
const SEC_FONT = Math.round(44.5 * FONT);
const SEC_FIRST = 250 * R;
/** Gap before the coin packs' head ("Border (1)" 35) */
const SEC_GAP = 35 * R;
/**
 * Coin packs: a grid of 3 every 220 across and 310 down; each a cream top 210x180 with the coins (180, +20) and the amount
 * (52, -54), a red strip 217x120 at -150 with the price button 175x80 (+5)
 */
const COIN_PITCH_X = 220 * R;
const COIN_PITCH_Y = 310 * R;
const COIN_TOP_W = 210 * R;
const COIN_TOP_H = 180 * R;
const COIN_STRIP_W = 217 * R;
const COIN_STRIP_H = 120 * R;
const COIN_STRIP_Y = -150 * R;
const COIN_ART = 180 * R;
const COIN_ART_Y = 20 * R;
const COIN_AMOUNT_Y = -54 * R;
const COIN_FONT = Math.round(52 * FONT);
const COIN_PRICE_W = 175 * R;
const COIN_PRICE_H = 80 * R;
const COIN_PRICE_FONT = Math.round(36 * FONT);
const STRIPS = ['blue', 'orange', 'purple'];
/** 滚动区的上沿（屏幕坐标）：标题下面 */
const LIST_TOP = (): number => headBottom(true, true) - 8;
/** 主题 1：卡片间距、去广告卡、礼包卡、金币包的高 */
const GLASS_G = 16;
const GLASS_NOADS_H = 210;
const GLASS_PACK_H = 250;
const GLASS_COIN_H = 350;

export class StorePage extends Page {
  private coins!: Capsule;
  private list!: Scroller;
  /** 画的时候各商品的价钱（查到的价钱变了、买掉了才重画）；null = 还没画过 */
  private drawn: string | null = null;

  build(root: Node): void {
    pageBg(root);
    this.coins = pageHead(root, tr('STORE_TITLE'), { coins: true, plate: false, back: !tabsOn() }) as Capsule;
    // 标题、金币条固定不动，只滑下面的商品，滑上去在标题下面裁掉（用户 2026-12-09 晚）；在标题那一截上拖也能滑（整页接拖动）。
    // 卡片从屏幕底下滑出来，下面不留一截空（用户 2026-12-07）；滑到底时最后一样停在页签栏上面（draw 里垫的那一截）
    this.list = pageScroller(root, Screen.innerW, [this.coins.node], LIST_TOP()).list;
  }

  override show(): void {
    showTabs('store');
    this.draw();
    enterStagger(this.list.content.children.slice());
  }

  override hide(): void {
    hideTabs('store');
    // 拖着的时候切走：抬起可能收不到，放掉记着的那根手指、停掉惯性
    this.list.stop();
  }

  override refresh(): void {
    this.coins.set(fmtCoins(App.save.data.coins));
    refreshTabs();
    // 价钱后来才查到（进来时商店还没回话）、买掉了只卖一次的：重画（滚动位置留着）
    if (this.drawn !== null && this.drawn !== this.signature()) this.draw();
  }

  /** 现在摆出来卖的几件和它们的价钱（判断要不要重画） */
  private signature(): string {
    return onSale()
      .map((p) => `${p.id}=${priceOf(p)}`)
      .join('|');
  }

  private draw(): void {
    this.drawn = this.signature();
    this.coins.set(fmtCoins(App.save.data.coins));
    const list = this.list.content;
    list.destroyAllChildren();
    const all = onSale();
    const noAds = all.find((p) => p.noAds && App.platform.hasCapability('ads'));
    const packs = all.filter((p) => !p.noAds && p.skills);
    const coins = all.filter((p) => !p.noAds && !p.skills);
    const W = Screen.innerW - M * 2;
    let y = candyUi() ? this.layCandy(noAds, packs, coins) : this.layGlass(noAds, packs, coins, W);
    if (all.length === 0) {
      const l = text(list, tr('STORE_NONE'), 30);
      at(l.node, 0, y - 120);
      fit(l, W - 20, 30, 18);
      y -= 220;
    }
    if (canRestorePurchases()) {
      // 只是一行字，不垫按钮（用户 2026-12-07：「改为文字按钮，不要背景色」）；点得到的地方比字大一圈
      const b = box('restore', list, 460, 80);
      const l = text(b, tr('STORE_RESTORE'), 32);
      fit(l, 440, 32, 20);
      onTap(b, () => void restorePurchases(), { press: 0.96 });
      at(b, 0, y - 48);
      y -= 96;
    }
    this.list.setContentHeight(-y + 12 + tabPad());
  }

  /** Candy theme (theme 2): offer cards with coloured strips under a section head, then the coin packs; returns where it ended */
  private layCandy(noAds: IapProduct | undefined, packs: IapProduct[], coins: IapProduct[]): number {
    // the content's origin is the list's top edge (under the head); the first section head sits SEC_FIRST below the screen top
    let y = Screen.top + Screen.lift - SEC_FIRST + SEC_H / 2 - LIST_TOP();
    const offers = [...(noAds ? [noAds] : []), ...packs];
    y = this.section(tr('STORE_BUNDLES'), y, offers.length, 'orange');
    offers.forEach((p, i) => {
      at(this.offerCard(p, STRIPS[i % STRIPS.length]), 0, y - CARD_PITCH / 2);
      y -= CARD_PITCH;
    });
    if (offers.length) y -= SEC_GAP;
    y = this.section(tr('STORE_COINPACKS'), y, coins.length, 'red');
    // grid cells are COIN_PITCH_Y tall from y; a pack's cream top is centred in its cell's top 220
    coins.forEach((p, i) => at(this.coinPack(p, i), ((i % 3) - 1) * COIN_PITCH_X, y - (220 * R) / 2 - Math.floor(i / 3) * COIN_PITCH_Y));
    y -= Math.ceil(coins.length / 3) * COIN_PITCH_Y;
    return y;
  }

  /** 主题 1：去广告大卡、礼包大卡、两列金币包（深色磨砂面板）；返回排到哪 */
  private layGlass(noAds: IapProduct | undefined, packs: IapProduct[], coins: IapProduct[], W: number): number {
    // 内容的原点在滚动区上沿（标题下面）正中，往下排
    let y = -4;
    if (noAds) {
      at(this.glassNoAds(noAds, W), 0, y - GLASS_NOADS_H / 2);
      y -= GLASS_NOADS_H + GLASS_G;
    }
    y = this.glassSection(tr('STORE_BUNDLES'), y, packs.length);
    packs.forEach((p) => {
      at(this.glassPack(p, W), 0, y - GLASS_PACK_H / 2);
      y -= GLASS_PACK_H + GLASS_G;
    });
    y = this.glassSection(tr('STORE_COINPACKS'), y, coins.length);
    const cw = (W - GLASS_G) / 2;
    coins.forEach((p, i) => at(this.glassCoinPack(p, cw, i), (i % 2 === 0 ? -1 : 1) * (cw + GLASS_G) * 0.5, y - GLASS_COIN_H / 2 - Math.floor(i / 2) * (GLASS_COIN_H + GLASS_G)));
    y -= Math.ceil(coins.length / 2) * (GLASS_COIN_H + GLASS_G);
    return y;
  }

  /** Section head (candy theme): gold line across the page, the rim plate with the coloured plate and its title on it */
  private section(title: string, y: number, n: number, color: 'orange' | 'red'): number {
    if (n === 0) return y;
    const cy = y - SEC_H / 2;
    at(img(this.list.content, 'skin/c_section_line', Screen.W, SEC_LINE, 'line'), 0, cy);
    const plateN = plate(this.list.content, color === 'red' ? 'skin/c_section_red' : 'skin/c_section', SEC_W, SEC_H, 'section');
    const l = text(plateN, title, SEC_FONT, { sharp: 2 });
    fit(l, SEC_W - 120, SEC_FONT * 2, 60);
    at(l.node, 0, 3 * R);
    at(plateN, 0, cy);
    return y - SEC_H;
  }

  /**
   * Offer card (bundles and Remove Ads): cream top with the picture on the left and the tan cell of items on the right,
   * the coloured strip under it with the name and the green price button, a corner sash (sizes: see CARD_* above)
   */
  private offerCard(p: IapProduct, strip: string): Node {
    const h = CARD_TOP_H + STRIP_H;
    const n = box(`store_${p.id}`, this.list.content, STRIP_W, h);
    const topY = h / 2 - CARD_TOP_H / 2;
    const top = slice(n, 'skin/c_card', CARD_W, CARD_TOP_H, 'card');
    at(top, 0, topY);
    const art = box('art', top);
    at(art, ART_X, -10 * R);
    if (p.noAds) noAdsIcon(art, ART * 0.8);
    else at(img(art, p.coins ? 'icon/gift' : 'icon/chest', ART * 0.82, ART * 0.82, 'pic'), 0, 0);
    const cell = slice(top, 'clay/glass_cell', CELL_W, CELL_H, 'inset');
    at(cell, CELL_X, -5 * R);
    if (p.noAds) {
      ['NOADS_LINE1', 'NOADS_LINE2'].forEach((key, i) => {
        const l = text(cell, tr(key), 26, { width: CELL_W - 30 });
        at(l.node, 0, 34 - i * 66);
      });
    } else {
      const skills = Object.entries(p.skills ?? {});
      const rowY = p.coins ? ITEM_DY : 0;
      // two boosters at +-70 as in the reference; three spread over the cell
      const dx = skills.length > 2 ? (CELL_W - ITEM) / 2 - 6 : ITEM_DX;
      skills.forEach(([id, k], i) => {
        const x = skills.length === 1 ? 0 : -dx + (2 * dx * i) / (skills.length - 1);
        at(img(cell, skillIcon(id), ITEM, ITEM, 'icon'), x, rowY);
        at(text(cell, `x${k}`, ITEM_FONT, { sharp: 2 }).node, x + COUNT_DX, rowY + COUNT_DY);
      });
      if (p.coins) {
        at(img(cell, 'icon/coin', ITEM_COIN * 0.6, ITEM_COIN * 0.6, 'coin'), 0, -ITEM_DY);
        const l = text(cell, fmt(p.coins), ITEM_FONT, { sharp: 2 });
        at(l.node, COUNT_DX + 10, -ITEM_DY + COUNT_DY);
      }
    }
    const bar = slice(n, `skin/c_strip_${strip}`, STRIP_W, STRIP_H, 'strip');
    at(bar, 0, -h / 2 + STRIP_H / 2);
    const name = text(bar, tr(p.noAds ? 'NOADS_TITLE' : (p.name ?? 'STORE_BUNDLES')), NAME_FONT, { align: 'left', sharp: 2 });
    fit(name, NAME_W, NAME_FONT * 2, 56);
    at(name.node, NAME_X - NAME_W / 2, LINE_UP);
    this.price(bar, p, PRICE_X, 10 * R, PRICE_W, PRICE_H, PRICE_FONT);
    this.tag(top, p);
    return n;
  }

  /** Coin pack: cream top with a pile of coins and the amount, red strip under it with the price */
  private coinPack(p: IapProduct, i: number): Node {
    const n = box(`store_${p.id}`, this.list.content, COIN_STRIP_W, COIN_TOP_H);
    slice(n, 'skin/c_card', COIN_TOP_W, COIN_TOP_H, 'card');
    const glow = img(n, 'kit/fx_glow', COIN_ART, COIN_ART, 'glow');
    (glow.getComponent(Sprite) as Sprite).color = hex('#FFD34D');
    at(glow, 0, COIN_ART_Y);
    // the dearer, the higher the pile: rows of coins stacked up
    const pile = box('pile', n);
    at(pile, 0, COIN_ART_Y + 6);
    const rows = [[2], [3], [3, 2], [4, 3, 2], [4, 3, 2], [4, 4, 3, 2]][Math.min(i, 5)];
    const s = 58;
    rows.forEach((k, r) => {
      for (let c = 0; c < k; c++) at(img(pile, 'icon/coin', s, s, 'coin'), (c - (k - 1) / 2) * 40, r * 26 - (rows.length - 1) * 13);
    });
    const l = text(n, fmt(p.coins ?? 0), COIN_FONT, { sharp: 2 });
    at(l.node, 0, COIN_AMOUNT_Y);
    fit(l, COIN_TOP_W - 16, COIN_FONT * 2, 56);
    const bar = slice(n, 'skin/c_strip_red', COIN_STRIP_W, COIN_STRIP_H, 'strip');
    at(bar, 0, COIN_STRIP_Y);
    this.price(bar, p, 0, 5 * R, COIN_PRICE_W, COIN_PRICE_H, COIN_PRICE_FONT);
    this.tag(n, p, COIN_TOP_W, COIN_TOP_H);
    return n;
  }

  /** Corner sash (candy theme): purple "best value", red "popular"; the word runs along the sash */
  private tag(n: Node, p: IapProduct, w = CARD_W, h = CARD_TOP_H): void {
    if (!p.tag) return;
    const k = w < CARD_W ? 0.62 : 1;
    const size = SASH * k;
    const sash = img(n, p.tag === 'hot' ? 'skin/c_sash_red' : 'skin/c_sash_purple', size, size, 'tag');
    if (k === 1) at(sash, SASH_X, SASH_Y);
    else at(sash, -w / 2 + size / 2 - 8, h / 2 - size / 2 + 8);
    // the word sits on the band's middle line (candy_skin.py sash(): band from 0.56 to 0.86 of the side)
    const word = box('word', sash);
    at(word, -size * 0.145, size * 0.145);
    word.angle = 45;
    const l = text(word, tr(p.tag === 'hot' ? 'STORE_HOT' : 'STORE_BEST'), Math.round(SASH_FONT * Math.max(0.75, k)), { sharp: 2 });
    fit(l, size * 0.78, l.fontSize, 32);
  }

  private glassSection(title: string, y: number, n: number): number {
    if (n === 0) return y;
    const l = text(this.list.content, title, 38);
    at(l.node, 0, y - 30);
    return y - 62;
  }

  /** 去广告：左边图标，中间名字和一句说明，右边价钱 */
  private glassNoAds(p: IapProduct, w: number): Node {
    const n = glassPanel(this.list.content, w, GLASS_NOADS_H, `store_${p.id}`);
    at(noAdsIcon(n, 112), -w / 2 + 84, 0);
    const room = w - 168 - 216;
    const x = -w / 2 + 160;
    const name = text(n, tr('NOADS_TITLE'), 40, { align: 'left' });
    at(name.node, x, 38);
    fit(name, room, 40, 22);
    // 一句话分两行写（NOADS_LINE1 / 2），放不下缩字
    ['NOADS_LINE1', 'NOADS_LINE2'].forEach((key, i) => {
      const l = text(n, tr(key), 26, { align: 'left' });
      at(l.node, x, -14 - i * 38);
      fit(l, room, 26, 14);
    });
    this.price(n, p, w / 2 - 110, 0, 180, 104, 36);
    return n;
  }

  /** 礼包：磨砂的底，左边浅色的一块里排着金币和道具各多少，右边价钱 */
  private glassPack(p: IapProduct, w: number): Node {
    const n = glassPanel(this.list.content, w, GLASS_PACK_H, `store_${p.id}`);
    const iw = w - 236;
    const inset = glassCell(n, iw, GLASS_PACK_H - 40, 'inset');
    at(inset, -w / 2 + 20 + iw / 2, 0);
    const skills = Object.entries(p.skills ?? {});
    const cells: [string, string, number][] = [...(p.coins ? [['icon/coin', fmt(p.coins), 104] as [string, string, number]] : []), ...skills.map(([id, k]): [string, string, number] => [skillIcon(id), `×${k}`, 88])];
    const step = Math.min(128, (iw - 20) / cells.length);
    cells.forEach(([icon, num, s], k) => {
      const x = (k - (cells.length - 1) / 2) * step;
      at(img(inset, icon, Math.min(s, step - 8), Math.min(s, step - 8), 'icon'), x, 22);
      at(text(inset, num, 34).node, x, -62);
    });
    this.glassTag(n, p, w, GLASS_PACK_H);
    this.price(n, p, w / 2 - 110, 0, 180, 104, 36);
    return n;
  }

  /** 金币包：上面一堆金币、中间多少、下面价钱 */
  private glassCoinPack(p: IapProduct, w: number, i: number): Node {
    const n = glassPanel(this.list.content, w, GLASS_COIN_H, `store_${p.id}`);
    const glow = img(n, 'kit/fx_glow', 250, 250, 'glow');
    (glow.getComponent(Sprite) as Sprite).color = hex('#FFD34D');
    at(glow, 0, 76);
    // 越贵堆得越高：一层一层往上摞
    const pile = box('pile', n);
    at(pile, 0, 72);
    const rows = [[2], [3], [3, 2], [4, 3, 2]][Math.min(i, 3)];
    const s = 72;
    rows.forEach((k, r) => {
      for (let c = 0; c < k; c++) at(img(pile, 'icon/coin', s, s, 'coin'), (c - (k - 1) / 2) * 52, r * 40 - (rows.length - 1) * 20);
    });
    const l = text(n, fmt(p.coins ?? 0), 46);
    at(l.node, 0, -42);
    fit(l, w - 40, 46, 28);
    this.glassTag(n, p, w, GLASS_COIN_H);
    this.price(n, p, 0, -GLASS_COIN_H / 2 + 62, w - 60, 86, 36);
    return n;
  }

  /** 角标：热卖、最划算（左上角一块小牌） */
  private glassTag(n: Node, p: IapProduct, w: number, h: number): void {
    if (!p.tag) return;
    const t = slice(n, p.tag === 'hot' ? 'kit/tag_red' : 'kit/btn_green', 156, 50, 'tag');
    const l = text(t, tr(p.tag === 'hot' ? 'STORE_HOT' : 'STORE_BEST'), 26);
    fit(l, 132, 26, 14);
    at(l.node, 0, 2);
    at(t, -w / 2 + 92, h / 2 - 12);
    fx.breathe(t, 0.05, 1.2);
  }

  private price(n: Node, p: IapProduct, x: number, y: number, w: number, h: number, fontSize = PRICE_FONT): void {
    const b = button(n, { color: 'green', outlined: true, w, h, label: priceOf(p), fontSize, onTap: () => void this.buy(p, n) });
    at(b.node, x, y);
  }

  private async buy(p: IapProduct, card: Node): Promise<void> {
    const before = App.save.data.coins;
    if (!(await buyProduct(p))) return;
    // 金币从买的那张卡飞到页头的金币条（用户 2026-12-10：原来没给终点，飞到了屏幕中上方）；重画列表之前量，卡还在
    if (App.save.data.coins > before && card.isValid) {
      const tf = ui.fx.getComponent(UITransform) as UITransform;
      const from = tf.convertToNodeSpaceAR(card.worldPosition.clone());
      const to = tf.convertToNodeSpaceAR((this.coins.icon as Node).worldPosition.clone());
      coinsFly([from.x, from.y], this.coins.label, [to.x, to.y]);
    }
    this.draw();
    ui.refresh();
  }
}
