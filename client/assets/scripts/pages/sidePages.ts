// 主页入口的两个整页：免费礼包、集市（每日礼包是弹窗，在 pages/side.ts）（docs/01 第 3.1 节）。版式见 docs/09：
// 功能页做整页不做弹窗；背景是主页背景虚化（ui/glass.ts 的 pageBg），内容放在深色磨砂面板上（和主页入口键一个质感），
// 标题不垫标题牌；返回键、金币条、按钮是底座的（ui/kit.ts）。规则在 core/meta/home.ts，这里只画。
// 领到东西弹底座的「恭喜获得」、金币不够弹底座的「金币不足」（短的确认，不算功能页）。
import { Node, Sprite, tween, UITransform } from 'cc';
import type { HomeConfig } from '../core/config';
import * as Home from '../core/meta/home';
import { takeFreeCoin } from '../core/meta/meta';
import { bottomPad, contentW, boardCell, boardPanel, halo, pageBg } from '../ui/parts';
import { App } from '../services/app';
import { sfx } from '../services/audio';
import { today } from '../services/clock';
import * as fx from '../ui/fx';
import { tr } from '../ui/i18n';
import { at, box, button, capsule, Capsule, fmt, fmtCoins, img, onTap, opacity, slice, text } from '../ui/kit';
import { coinsFly, needCoins, offerAd, rewardPopup, watchAd } from '../ui/popups';
import { Screen } from '../ui/screen';
import { enterStagger, headBottom, Page, pageHead, pageHeight, pageScroller, ui } from '../ui/shell';
import { drawReward, gotItems, propIcon, propName } from './side';

/** 大卡片之间隔多少（礼包的横卡、集市的货） */
const CARD_GAP = 18;

/**
 * 两页共用的骨架：背景、页头、每秒看一眼日期（过了零点整页按新的一天重画）。
 * 内容画在一根从页头下面往下排的柱子里（draw 返回一共用了多高），矮屏放不下就上下滑（不缩小，左右和别的页一样宽）
 */
abstract class SidePage extends Page {
  protected abstract readonly titleKey: string;
  protected root!: Node;
  protected coins!: Capsule;
  protected cfg: HomeConfig | null = null;
  /** 现在画的是哪一天的 */
  protected day = -1;
  /** 这一页正开着 */
  protected on = false;
  private view: Node | null = null;

  build(root: Node): void {
    this.root = root;
    pageBg(root);
    this.coins = pageHead(root, tr(this.titleKey), { coins: true, plate: false }) as Capsule;
    tween(root)
      .repeatForever(
        tween(root)
          .delay(1)
          .call(() => this.tick()),
      )
      .start();
  }

  override show(): void {
    this.on = true;
    this.cfg = App.config.home;
    this.entered(this.cfg);
    this.redraw(true);
  }

  override hide(): void {
    this.on = false;
  }

  override refresh(): void {
    this.coins.set(fmtCoins(App.save.data.coins));
    if (this.on && this.cfg) this.redraw(false);
  }

  /** 进了这一页（每次进来一回，画之前） */
  protected entered(_c: HomeConfig): void {}
  /** 每秒一下（日期没变时）：倒计时这类 */
  protected everySecond(): void {}

  private tick(): void {
    if (!this.on || !this.cfg) return;
    if (today() !== this.day) this.redraw(false);
    else this.everySecond();
  }

  protected redraw(enter: boolean): void {
    this.view?.destroy();
    const v = box('view', this.root, Screen.W, Screen.H);
    this.view = v;
    this.day = today();
    this.coins.set(fmtCoins(App.save.data.coins));
    const top = headBottom() - 12;
    const avail = top - Screen.foot - 8;
    const col = box('col', v);
    const used = this.draw(col, this.cfg!, avail);
    if (used <= avail) {
      // 不满一屏的：整列往下挪一点，空出来的上面留三成半、下面留六成半（全顶在上面，下半屏是空的）
      at(col, 0, top - (avail - used) * 0.35);
    } else {
      // 一屏放不下的上下滑，不缩小（2026-12-13 Animal Out 用户：缩了以后左右空得比别的页宽，「左右两边的间距改为和其他页面一样」）；
      // 滚动区从页头下面一直到屏幕最下沿，滑到底停在安全区上面；金币条、返回键放回最上层，照样点得到
      const keep = [this.coins.node, this.root.getChildByName('back')].filter((n): n is Node => !!n);
      const { list, page } = pageScroller(v, Screen.W, keep, top);
      col.parent = page;
      at(col, 0, top);
      list.setContentHeight(pageHeight(top - used, bottomPad(), top));
    }
    if (enter) enterStagger(col.children.slice());
  }

  /** 从 y = 0 往下画（y 为负），返回一共用了多高 */
  protected abstract draw(col: Node, c: HomeConfig, avail: number): number;

  /** 画的时候的那一天、那份存档还作数（看广告回来、弹窗关掉以后再发东西前问一下：跨了零点、换了云端存档的不发） */
  protected still(day: number, save: unknown): boolean {
    return this.on && this.day === day && today() === day && App.save.data === save;
  }
}

/** 图变灰（开过的礼盒、卖掉的货、没到手的）；a 是不透明度 */
function grayOut(n: Node, a = 255): void {
  const sp = n.getComponent(Sprite);
  if (sp) sp.grayscale = true;
  if (a < 255) opacity(n).opacity = a;
}

// ---------------------------------------------------------------- 免费礼包

/**
 * 每天几个礼盒，按顺序开：一条条一样大的磨砂横卡从上往下排（和充值页的礼包一个排法），每条三样、位置都一样：
 * 左边礼盒，中间一块浅色磨砂里排着里面是什么，右边状态——开过的绿勾，轮到的「打开」（看广告，一直在喘气），没轮到的小锁。
 * 轮到的那条礼盒背后一圈光、上下轻轻晃；开过的礼盒变灰、里面的东西变淡。
 * 用户 2026-12-07 看过前两版：礼盒一大两小「大小不一致，都没对齐」；改成三张竖卡又「宽高比太大了」（又窄又高），所以是横卡
 */
/** 一条礼包多高；礼盒那一块、状态那一块各占多宽 */
const GIFT_H = 196;
const GIFT_BOX_W = 190;
const GIFT_STATE_W = 236;

export class GiftPage extends SidePage {
  protected readonly titleKey = 'FREE_GIFT_TITLE';

  protected draw(col: Node, c: HomeConfig): number {
    const s = App.save.data;
    const day = this.day;
    const list = c.gift;
    const n = list.length;
    // 每个礼包看一次广告；这一版没有广告就直接领
    const hasAds = offerAd('rv_gift');
    const opened = Home.giftOpened(s, day);
    const pw = contentW();
    let busy = false;
    const open = async (i: number): Promise<void> => {
      if (busy || !this.still(day, s) || Home.giftOpened(s, day) !== i) return;
      busy = true;
      const ok = !hasAds || (await watchAd('rv_gift'));
      busy = false;
      if (!ok) return;
      if (!this.still(day, s)) return this.refresh();
      const got = Home.openGift(s, c, today(), i, day);
      if (!got) return this.refresh();
      App.save.write();
      sfx('coins');
      this.refresh();
      // 领到金币的照样能再看一次广告翻倍（所有给金币的地方都能翻倍）
      rewardPopup(gotItems(got.got), { coins: got.got.coins, onClose: () => ui.refresh() });
    };
    const iw = pw - GIFT_BOX_W - GIFT_STATE_W;
    list.forEach((r, i) => {
      const cur = i === opened;
      const row = boardPanel(col, pw, GIFT_H, `gift${i}`);
      at(row, 0, -GIFT_H / 2 - i * (GIFT_H + CARD_GAP));
      const gx = -pw / 2 + GIFT_BOX_W / 2 + 6;
      if (cur) at(halo(row, 150, true), gx, 0);
      const gift = img(row, 'clay/ic_gift', 150, 150, 'box');
      at(gift, gx, 0);
      const inset = boardCell(row, iw, GIFT_H - 40, 'inset');
      at(inset, -pw / 2 + GIFT_BOX_W + iw / 2, 0);
      drawReward(inset, r, iw - 20, 84, 20);
      const sx = pw / 2 - GIFT_STATE_W / 2;
      if (i < opened) {
        grayOut(gift, 200);
        opacity(inset).opacity = 140;
        at(img(row, 'kit/ic_check', 76, 76, 'check'), sx, 0);
      } else if (cur) {
        fx.bob(gift, 5, 1.6);
        onTap(gift, () => void open(i), { press: 0.94 });
        const b = button(row, {
          color: hasAds ? 'yellow' : 'green',
          w: GIFT_STATE_W - 40,
          h: 104,
          icon: hasAds ? 'kit/ic_video' : undefined,
          label: tr(hasAds ? 'FREE_GIFT_OPEN' : 'UI_CLAIM'),
          fontSize: 34,
          onTap: () => void open(i),
        });
        at(b.node, sx, 0);
        fx.breathe(b.node, 0.04, 1.2);
      } else {
        at(img(row, 'kit/ic_lock', 60, 60, 'lock'), sx, 0);
      }
    });
    return n * GIFT_H + (n - 1) * CARD_GAP;
  }
}

// ---------------------------------------------------------------- 集市

/** 离本地零点还有多久（时:分:秒） */
function untilMidnight(): string {
  const d = new Date();
  const left = 86400 - (d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds());
  const two = (n: number): string => String(n).padStart(2, '0');
  return `${two(Math.floor(left / 3600))}:${two(Math.floor((left % 3600) / 60))}:${two(left % 60)}`;
}

/** 每天换一批货：上面倒计时、一条看广告领金币，中间 3 列的货（一张卡一样，打折的左上角挂红牌），下面看广告换一批 */
export class MarketPage extends SidePage {
  protected readonly titleKey = 'MARKET_TITLE';
  private clock: Capsule | null = null;
  private busy = false;

  protected override everySecond(): void {
    if (this.clock?.node.isValid) this.clock.set(tr('MARKET_NEW', untilMidnight()));
  }

  protected draw(col: Node, c: HomeConfig): number {
    const s = App.save.data;
    const day = this.day;
    const eco = App.config.eco;
    const coinAds = offerAd('rv_free_coin');
    const rerollAds = offerAd('rv_market_refresh');
    // 进了货就算今天看过了（入口的红点灭）
    const slots = Home.marketSlots(s, c, day);
    App.save.write();
    const pw = contentW();
    // 倒计时：一条深色的小条，宽度按最长的写法定（数字跳的时候不抖）；紧贴着标题下面（用户 2026-12-10：原来太靠下）
    this.clock = capsule(col, 0, 56, 'kit/ic_timer', tr('MARKET_NEW', untilMidnight()), 28, 'skin/f_hud', tr('MARKET_NEW', '00:00:00'));
    at(this.clock.node, 0, -24);
    let y = -70;
    // 看广告领金币（底座的 freeCoin，和「金币不足」共用每天的次数）
    if (coinAds) {
      const rh = 136;
      const row = boardPanel(col, pw, rh, 'free');
      at(row, 0, y - rh / 2);
      at(img(row, 'icon/coin', 92, 92, 'coin'), -pw / 2 + 80, 0);
      const amount = text(row, `+${eco.freeCoin.amount}`, 48, { align: 'left' });
      at(amount.node, -pw / 2 + 142, 0);
      const left = Math.max(0, eco.freeCoin.daily - (s.daily.day === day ? s.daily.freeCoin : 0));
      const b = button(row, {
        color: 'yellow',
        enabled: left > 0,
        w: 260,
        h: 96,
        icon: left > 0 ? 'kit/ic_video' : undefined,
        label: left > 0 ? tr('UI_CLAIM') : tr('SHOP_AD_DONE'),
        fontSize: left > 0 ? 36 : 28,
        onTap: async () => {
          if (this.busy || left <= 0) return;
          this.busy = true;
          const ok = await watchAd('rv_free_coin');
          this.busy = false;
          if (!ok || !this.still(day, s)) return this.refresh();
          const before = s.coins;
          // 底座的领金币：按日期清每天的次数
          if (takeFreeCoin(s, eco, today())) {
            App.save.write();
            sfx('coins');
            ui.toast(`+${s.coins - before}`);
            // 金币从领取键飞到页头的金币条（用户 2026-12-10：原来只有声音）；重画之前量，键还在
            if (b.node.isValid) {
              const from = (ui.fx.getComponent(UITransform) as UITransform).convertToNodeSpaceAR(b.node.worldPosition.clone());
              coinsFly([from.x, from.y]);
            }
          }
          this.refresh();
        },
      });
      if (left > 0) fx.breathe(b.node, 0.04, 1.2);
      at(b.node, pw / 2 - 24 - 130, 0);
      y -= rh + CARD_GAP;
    }
    // 货：3 列 3 行（一行一种道具：1 个、3 个、9 个），一张卡一样：图、右下角数量、价钱按钮
    const cols = 3;
    const cw = (pw - CARD_GAP * (cols - 1)) / cols;
    const ch = 262;
    slots.forEach((sl, i) => {
      const x = ((i % cols) - (cols - 1) / 2) * (cw + CARD_GAP);
      const cy = y - ch / 2 - Math.floor(i / cols) * (ch + CARD_GAP);
      const card = boardPanel(col, cw, ch, `slot${i}`);
      at(card, x, cy);
      const it = Home.parseItem(sl.item);
      const icon = img(card, propIcon(it.tool), 120, 120, 'icon');
      at(icon, 0, 50);
      at(text(card, `×${it.n}`, 34).node, 62, 6);
      // 打折的那格：左上角一块红牌写折扣
      if (sl.sale && !sl.sold) {
        const off = slice(card, 'kit/tag_red', 104, 50, 'off');
        at(off, -cw / 2 + 52, ch / 2 - 30);
        at(text(off, `-${Math.round((1 - c.market.sale) * 100)}%`, 26).node, 0, 2);
      }
      const b = button(card, {
        color: 'green',
        enabled: !sl.sold,
        w: cw - 34,
        h: 80,
        icon: sl.sold ? undefined : 'icon/coin',
        label: sl.sold ? tr('MARKET_SOLD') : fmt(sl.price),
        fontSize: 32,
        onTap: () => this.buy(c, day, i),
      });
      if (sl.sold) grayOut(icon, 180);
      at(b.node, 0, -ch / 2 + 54);
    });
    y -= Math.ceil(slots.length / cols) * (ch + CARD_GAP);
    // 看广告换一批（每天 rerolls 次）
    if (rerollAds) {
      const left = Home.rerollsLeft(s, c, day);
      const r = button(col, {
        color: 'yellow',
        enabled: left > 0,
        w: 340,
        h: 104,
        icon: left > 0 ? 'kit/ic_video' : undefined,
        label: tr('MARKET_REROLL'),
        fontSize: 38,
        onTap: async () => {
          if (this.busy || Home.rerollsLeft(s, c, today()) <= 0) return;
          this.busy = true;
          const ok = await watchAd('rv_market_refresh');
          this.busy = false;
          if (!ok || !this.still(day, s) || !Home.reroll(s, c, today())) return this.refresh();
          App.save.write();
          this.refresh();
        },
      });
      at(r.node, 0, y - 20 - 52);
      y -= 20 + 104 + 12;
    }
    return -y;
  }

  private buy(c: HomeConfig, day: number, i: number): void {
    const s = App.save.data;
    if (this.busy || !this.still(day, s)) return;
    const sl = Home.marketSlots(s, c, day)[i];
    if (!sl || sl.sold) return;
    if (s.coins < sl.price) {
      needCoins(sl.price - s.coins, () => ui.refresh());
      return;
    }
    const got = Home.buy(s, c, day, i);
    if (!got) return;
    App.save.write();
    sfx('coin');
    this.refresh();
    for (const [id, n] of Object.entries(got.tools)) ui.toast(`${tr(propName(id))} +${n}`);
  }
}

// ---------------------------------------------------------------- 个人资料
