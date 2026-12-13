// 主页入口的两个整页：免费礼包、集市（签到是弹窗，在 pages/side.ts）（docs/01 第 3.1 节，docs/ux/side-pages.md），
// 还有主页左上角头像进的个人资料（docs/01 第 4.14 节）。从 Animal Out 搬来的版式（docs/09）：
// 功能页做整页不做弹窗；背景是主页背景虚化（ui/glass.ts 的 pageBg），内容放在深色磨砂面板上（和主页入口键一个质感），
// 标题不垫标题牌；返回键、金币条、按钮是底座的（ui/kit.ts）。规则在 core/meta/home.ts，这里只画。
// 领到东西弹底座的「恭喜获得」、金币不够弹底座的「金币不足」（短的确认，不算功能页）。
import { Node, Sprite, tween, UITransform } from 'cc';
import type { HomeConfig } from '../core/config';
import * as Avatar from '../core/meta/avatar';
import * as Home from '../core/meta/home';
import * as Rank from '../core/meta/rank';
import { takeFreeCoin } from '../core/meta/meta';
import * as Honors from '../game/honors';
import { bottomPad, glassCell, glassPanel, halo, pageBg, textPill } from '../ui/glass';
import type { GamePlayer } from '../platform/platformBase';
import { App } from '../services/app';
import { sfx } from '../services/audio';
import { today } from '../services/clock';
import * as fx from '../ui/fx';
import { tr } from '../ui/i18n';
import { at, box, button, capsule, Capsule, COLOR, fit, fmt, fmtCoins, img, lazyImg, onTap, opacity, sizeOf, slice, text } from '../ui/kit';
import { coinsFly, needCoins, offerAd, rewardPopup, watchAd } from '../ui/popups';
import { Screen } from '../ui/screen';
import { enterStagger, headBottom, Page, pageHead, pageHeight, pageScroller, ui } from '../ui/shell';
import { drawReward, gotItems, propIcon, propName } from './side';
import { hideTabs, refreshTabs, showTabs, TabId, tabPad, tabsOn } from './tabs';

/** 内容多宽、格子之间隔多少 */
const panelW = (): number => Math.min(702, Screen.innerW - 32);
/** 大卡片之间隔多少（礼包的横卡、集市的货） */
const CARD_GAP = 18;

/**
 * 两页共用的骨架：背景、页头、每秒看一眼日期（过了零点整页按新的一天重画）。
 * 内容画在一根从页头下面往下排的柱子里（draw 返回一共用了多高），矮屏放不下就上下滑（不缩小，左右和别的页一样宽）
 */
abstract class SidePage extends Page {
  protected abstract readonly titleKey: string;
  /** 在底部页签栏里的页：不放返回键，进来亮栏、走了收栏（pages/tabs.ts） */
  protected readonly tab: TabId | null = null;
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
    this.coins = pageHead(root, tr(this.titleKey), { coins: true, plate: false, back: !this.tab || !tabsOn() }) as Capsule;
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
    if (this.tab) showTabs(this.tab);
    this.cfg = App.config.home;
    this.entered(this.cfg);
    this.redraw(true);
  }

  override hide(): void {
    this.on = false;
    if (this.tab) hideTabs(this.tab);
  }

  override refresh(): void {
    this.coins.set(fmtCoins(App.save.data.coins));
    if (this.tab) refreshTabs();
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
    const top = headBottom(true) - 12;
    const avail = top - Screen.foot - 8;
    const col = box('col', v);
    const used = this.draw(col, this.cfg!, avail);
    if (used <= avail) {
      // 不满一屏的：整列往下挪一点，空出来的上面留三成半、下面留六成半（全顶在上面，下半屏是空的）
      at(col, 0, top - (avail - used) * 0.35);
    } else {
      // 一屏放不下的上下滑，不缩小（2026-12-13 Animal Out 用户：缩了以后左右空得比别的页宽，「左右两边的间距改为和其他页面一样」）；
      // 滚动区从页头下面一直到屏幕最下沿，滑到底停在安全区（在页签栏的页：栏）上面；金币条、返回键放回最上层，照样点得到
      const keep = [this.coins.node, this.root.getChildByName('back')].filter((n): n is Node => !!n);
      const { list, page } = pageScroller(v, Screen.W, keep, top);
      col.parent = page;
      at(col, 0, top);
      list.setContentHeight(pageHeight(top - used, this.tab ? tabPad() : bottomPad(), top));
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
    const pw = panelW();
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
      const row = glassPanel(col, pw, GIFT_H, `gift${i}`);
      at(row, 0, -GIFT_H / 2 - i * (GIFT_H + CARD_GAP));
      const gx = -pw / 2 + GIFT_BOX_W / 2 + 6;
      if (cur) at(halo(row, 150, true), gx, 0);
      const gift = img(row, 'clay/ic_gift', 150, 150, 'box');
      at(gift, gx, 0);
      const inset = glassCell(row, iw, GIFT_H - 40, 'inset');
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
    const pw = panelW();
    // 倒计时：一条深色的小条，宽度按最长的写法定（数字跳的时候不抖）；紧贴着标题下面（用户 2026-12-10：原来太靠下）
    this.clock = capsule(col, 0, 56, 'kit/ic_timer', tr('MARKET_NEW', untilMidnight()), 28, 'skin/f_hud', tr('MARKET_NEW', '00:00:00'));
    at(this.clock.node, 0, -24);
    let y = -70;
    // 看广告领金币（底座的 freeCoin，和「金币不足」共用每天的次数）
    if (coinAds) {
      const rh = 136;
      const row = glassPanel(col, pw, rh, 'free');
      at(row, 0, y - rh / 2);
      at(img(row, 'icon/coin', 92, 92, 'coin'), -pw / 2 + 80, 0);
      const amount = text(row, `+${eco.freeCoin.amount}`, 48, { align: 'left' });
      at(amount.node, -pw / 2 + 142, 0);
      const left = Math.max(0, eco.freeCoin.daily - (s.daily.day === day ? s.daily.freeCoin : 0));
      const b = button(row, {
        color: left > 0 ? 'yellow' : 'gray',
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
      if (left <= 0) b.setEnabled(false);
      else fx.breathe(b.node, 0.04, 1.2);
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
      const card = glassPanel(col, cw, ch, `slot${i}`);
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
        color: sl.sold ? 'gray' : 'green',
        w: cw - 34,
        h: 80,
        icon: sl.sold ? undefined : 'icon/coin',
        label: sl.sold ? tr('MARKET_SOLD') : fmt(sl.price),
        fontSize: 32,
        onTap: () => this.buy(c, day, i),
      });
      if (sl.sold) {
        b.setEnabled(false);
        grayOut(icon, 180);
      }
      at(b.node, 0, -ch / 2 + 54);
    });
    y -= Math.ceil(slots.length / cols) * (ch + CARD_GAP);
    // 看广告换一批（每天 rerolls 次）
    if (rerollAds) {
      const left = Home.rerollsLeft(s, c, day);
      const r = button(col, {
        color: left > 0 ? 'yellow' : 'gray',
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
      if (left <= 0) r.setEnabled(false);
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

/** 头像一行几个、格子之间隔多少、面板四边留多少、面板标题那行占多高 */
const AV_COLS = 6;
const AV_GAP = 12;
const AV_PAD = 22;
const AV_HINT = 100;
/** 上面那张名片多高、名片上的头像多大 */
const CARD_H = 236;
const FACE = 176;
/** 统计：一行三格、两行，一格多高 */
const STAT_COLS = 3;
const STAT_H = 134;

/**
 * 个人资料（docs/01 第 4.14 节；Animal Out 用户 2026-12-10：主页左上角的头像进来，「在这里设置头像」「显示玩家的信息，比如最高关卡……」
 * 「显示 Google Play / Apple 商店那头的信息」；排行榜页不放换头像的入口）。从上往下三块深色磨砂面板：
 * - 名片：左边大头像（金边），右边名字（平台游戏账号的名字，没有就「玩家」），下面一颗胶囊写是哪个平台的游戏账号、等级；
 *   没登录的胶囊旁边一个「登录」键；测试包写「测试包：不连游戏账号」（测试包不碰平台账号，和排行榜一样）。
 * - 统计：两行三格，每格上面大数、下面小字：通关、累计主计数、本周、最佳连击、收藏（到手的/全部）、成就（达成的/全部）。
 * - 头像：每个一格、一行六个，都能挑；正用着的金色格子、右下角一个勾。点一格就换上，存档、把分数带着新头像号再交一次
 */
export class ProfilePage extends SidePage {
  protected readonly titleKey = 'PROFILE_TITLE';
  /** 平台游戏账号上的自己：进页时读一次（读到前先画「…」） */
  private player: GamePlayer | null = null;
  private asked = 0;

  protected override entered(_c: HomeConfig): void {
    this.player = null;
    const seq = ++this.asked;
    void App.platform.gamePlayer().then((p) => {
      if (seq !== this.asked || !this.on) return;
      this.player = p;
      this.redraw(false);
    });
  }

  protected draw(col: Node, c: HomeConfig, _avail: number): number {
    const pw = panelW();
    let y = 0;
    y = this.card(col, c, pw, y);
    y = this.stats(col, c, pw, y - CARD_GAP);
    y = this.avatars(col, c, pw, y - CARD_GAP);
    return -y;
  }

  /** 名片：头像、名字、平台账号那颗胶囊 */
  private card(col: Node, c: HomeConfig, pw: number, y: number): number {
    const p = glassPanel(col, pw, CARD_H, 'card');
    at(p, 0, y - CARD_H / 2);
    const fx0 = -pw / 2 + 28 + FACE / 2;
    const ring = slice(p, 'kit/cell_gold', FACE + 16, FACE + 16, 'ring');
    at(ring, fx0, 0);
    at(lazyImg(ring, `avatar/${Avatar.current(c.avatars, App.save.data)}`, FACE - 8, FACE - 8), 0, 0);
    const left = fx0 + FACE / 2 + 34;
    const maxW = pw / 2 - 24 - left;
    const pl = this.player;
    const name = text(p, pl && pl.status === 'ok' && pl.name ? pl.name : tr('PROFILE_DEFAULT_NAME'), 46, { align: 'left' });
    fit(name, maxW, 46, 28);
    at(name.node, left, 44);
    // 平台账号：哪个平台、登没登、等级
    let line: string;
    if (!pl) line = '…';
    else if (pl.demo) line = tr('PROFILE_DEMO');
    else {
      const svc = pl.service === 'gamecenter' ? tr('PROFILE_GAMECENTER') : tr('PROFILE_PLAY');
      if (pl.status === 'ok') line = pl.level > 0 ? `${svc} · ${tr('PROFILE_PLAYER_LEVEL', pl.level)}` : svc;
      else line = `${svc} · ${pl.status === 'signed_out' ? tr('PROFILE_SIGNED_OUT') : tr('PROFILE_OFFLINE')}`;
    }
    const signIn = pl !== null && !pl.demo && pl.status === 'signed_out';
    const pillMax = signIn ? maxW - 150 : maxW;
    const pill = textPill(p, 'kit/capsule', line, 28, 58, pillMax);
    at(pill, left + sizeOf(pill).w / 2, -30);
    if (pl && pl.status === 'ok' && pl.title) {
      const t = text(p, pl.title, 26, { align: 'left', color: COLOR.yellow });
      fit(t, maxW, 26, 20);
      at(t.node, left, -84);
    }
    if (signIn) {
      const b = button(p, { color: 'green', w: 136, h: 64, label: tr('RANK_SIGNIN'), fontSize: 28, onTap: () => void this.signIn() });
      at(b.node, pw / 2 - 24 - 68, -30);
    }
    return y - CARD_H;
  }

  private async signIn(): Promise<void> {
    const ok = await App.platform.rankSignIn();
    if (!this.on) return;
    if (!ok) {
      ui.toast(tr('RANK_SIGNIN_FAIL'));
      return;
    }
    this.entered(this.cfg!);
  }

  /** 统计：两行三格 */
  private stats(col: Node, c: HomeConfig, pw: number, y: number): number {
    const s = App.save.data;
    // 收藏：底座按收藏卡算（到手几张 / 一共几张）；玩法有皮肤这类收藏的换成自己的
    const total = App.config.cards.length;
    const owned = App.config.cards.filter((d) => (s.cards[d.id] ?? 0) > 0).length;
    const items: [string, string][] = [
      [fmt(Rank.score(s, 'level', Date.now(), c.rank)), tr('PROFILE_CLEARED')],
      [fmt(s.home.stats.released), tr('PROFILE_RELEASED')],
      [fmt(Rank.score(s, 'week', Date.now(), c.rank)), tr('PROFILE_WEEK')],
      [fmt(s.bestCombo), tr('PROFILE_BEST_COMBO')],
      [`${owned}/${total}`, tr('PROFILE_COLLECTION')],
      [`${s.home.achieved.length}/${c.achievements.list.length}`, tr('PROFILE_ACHIEVEMENTS')],
    ];
    const pad = 18;
    const gap = 12;
    const rows = Math.ceil(items.length / STAT_COLS);
    const h = pad * 2 + rows * STAT_H + (rows - 1) * gap;
    const p = glassPanel(col, pw, h, 'stats');
    at(p, 0, y - h / 2);
    const cw = (pw - pad * 2 - gap * (STAT_COLS - 1)) / STAT_COLS;
    items.forEach(([v, k], i) => {
      const cell = glassCell(p, cw, STAT_H, `st${i}`);
      at(cell, ((i % STAT_COLS) - (STAT_COLS - 1) / 2) * (cw + gap), h / 2 - pad - STAT_H / 2 - Math.floor(i / STAT_COLS) * (STAT_H + gap));
      const n = text(cell, v, 48, { color: COLOR.yellow });
      fit(n, cw - 20, 48, 28);
      at(n.node, 0, 20);
      const l = text(cell, k, 26);
      fit(l, cw - 16, 26, 18);
      at(l.node, 0, -36);
      // The achievements cell opens the in-game achievements page (scaffold #26)
      if (i === items.length - 1) onTap(cell, () => ui.go('achievements'), { press: 0.95 });
    });
    return y - h;
  }

  /** 头像：标题一行，下面一行六个 */
  private avatars(col: Node, c: HomeConfig, pw: number, y: number): number {
    const s = App.save.data;
    const list = c.avatars.list;
    const now = Avatar.current(c.avatars, s);
    const cw = (pw - AV_PAD * 2 - AV_GAP * (AV_COLS - 1)) / AV_COLS;
    const rows = Math.ceil(list.length / AV_COLS);
    const h = AV_PAD + AV_HINT + rows * cw + (rows - 1) * AV_GAP + AV_PAD;
    const p = glassPanel(col, pw, h, 'avatars');
    at(p, 0, y - h / 2);
    // 标题一行、下面一行灰色小字，都靠左（原来并排一行，英文的提示长、缩不到那么小，压住了标题，真机看过）
    const title = text(p, tr('PROFILE_AVATAR'), 34, { align: 'left' });
    const hint = text(p, tr('AVATAR_HINT'), 24, { align: 'left', color: COLOR.gray });
    fit(hint, pw - AV_PAD * 2 - 12, 24, 16);
    at(title.node, -pw / 2 + AV_PAD + 6, h / 2 - AV_PAD - 20);
    at(hint.node, -pw / 2 + AV_PAD + 6, h / 2 - AV_PAD - 64);
    list.forEach((id, i) => {
      const on = id === now;
      const cell = on ? slice(p, 'kit/cell_gold', cw, cw, `av_${id}`) : glassCell(p, cw, cw, `av_${id}`);
      const x = ((i % AV_COLS) - (AV_COLS - 1) / 2) * (cw + AV_GAP);
      const cy = h / 2 - AV_PAD - AV_HINT - cw / 2 - Math.floor(i / AV_COLS) * (cw + AV_GAP);
      at(cell, x, cy);
      at(lazyImg(cell, `avatar/${id}`, cw - 16, cw - 16), 0, 0);
      if (on) at(img(cell, 'kit/ic_check', 40, 40, 'check'), cw / 2 - 16, -cw / 2 + 16);
      else onTap(cell, () => this.pick(c, id), { press: 0.94 });
    });
    return y - h;
  }

  private pick(c: HomeConfig, id: string): void {
    if (!Avatar.choose(c.avatars, App.save.data, id)) return;
    App.save.write();
    sfx('coin');
    // 平台的真榜上换成新头像：分数带着新的头像号再交一次（平台只在分数涨了时才换，下次过关就换上了）
    Honors.submit();
    this.refresh();
  }
}
