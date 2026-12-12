// 界面外壳：分层、页面切换、顶栏、提示条。
// 外壳不带底栏：主页是总入口，别的页面都从主页点进去、左上角返回（docs/01）；顶栏按需显示：主页、商店。
// 有底部页签栏的页面（pages/tabs.ts）挂在 bars 层，页面不放返回键（pageHead 的 back: false）。
import { Graphics, Label, Node, Tween, UITransform, Vec3, tween } from 'cc';
import * as Album from '../core/meta/album';
import * as PlayerData from '../core/meta/playerData';
import * as Lives from '../core/meta/lives';
import { App } from '../services/app';
import { now } from '../services/clock';
import { bannerBusy } from './banner';
import { fadeIn, popIn } from './fx';
import { COIN_PILL, COINS_SHOWN_MAX, COLOR, Capsule, PILL_COIN_X, at, candyUi, capsule, coinPill, fmtCoins, hex, blockInput, box, fit, img, keyButton, onTap, opacity, pageTitle, plate, setImg, size, slice, text, tint, resizePlate, textWidth } from './kit';
import { closeAllPopups, initPopups, popupCount } from './popup';
import { Screen } from './screen';
import { Scroller } from './scroll';

/** 根页面：回到这里返回历史就清空 */
const HOME = 'home';
/** 按关开放的页面对应的功能开放项；没开放时点进去是锁页（docs/01） */
const PAGE_FEATURE: Record<string, string> = { collect: 'album', tasks: 'tasks' };
/** 页面最底下留的空（再加上机型的安全区，Screen.bottom 已经算进去了） */
export const PAGE_BOTTOM = 24;

/** 子页面页头的中线离屏幕顶多远、返回键多大、标题牌多高 */
export const HEAD_Y = 76;
const HEAD_KEY = 88;
/** 微信小游戏里的返回键（页头在胶囊那一行，比平常小一点） */
const HEAD_KEY_CAP = 76;
const HEAD_TITLE = 76;
/** 不垫标题牌的标题字号 */
/**
 * Bare title size per theme. Theme 2 from the reference: its title (TMP 66.8, Mikado cap 0.743) sits on the awning 85 below
 * the top of its 720-wide canvas -> our font (cap 0.671) 77, 88 below the top
 */
const BARE_TITLE: Record<number, number> = { 1: 50, 2: 77 };
const CANDY_TITLE_Y = 88;
/** Awning stripes: width of one dark + light pair, how far the scallops reach below the content top line */
const AWNING_PAIR = 168;
const AWNING_OVER = 6;
/** The awning reaches this much lower than the plain page head (reference: scallops end ~180 below the top); pages under it start lower too, see headBottom */
const AWNING_DROP = 44;
/** Navy band behind the awning (shows between the scallops) */
const AWNING_BACK = hex('#123E86');

/** The striped awning over a sub-page head, from the screen top down to y (screen coordinates) */
function awning(parent: Node, y: number): void {
  const n = box('awning', parent);
  const h = Screen.H / 2 - y + 4;
  at(tint(n, Screen.W + 4, h - 20, AWNING_BACK, 'back'), 0, y + 20 + (h - 20) / 2);
  const count = Math.ceil(Screen.W / AWNING_PAIR) + 1;
  const x0 = -(count * AWNING_PAIR) / 2 + AWNING_PAIR / 2;
  for (let i = 0; i < count; i++) at(img(n, 'skin/c_awning', AWNING_PAIR, h, 'stripes'), x0 + i * AWNING_PAIR, y + h / 2);
}
/** 页头下面的内容从这里开始（离屏幕顶） */
export const HEAD_BOTTOM = 136;

/** 金币条：宽、高、字号 */
const COINS_W = 196;
const COINS_H = COIN_PILL.coin;
/** 主题 1 的金币条（深色信息条）高 */
const GLASS_COINS_H = 64;
const coinsH = (): number => (candyUi() ? COINS_H : GLASS_COINS_H);

/** 微信小游戏里子页面的金币条放在胶囊那一行下面：它的中线 */
function coinsRowY(): number {
  return Screen.headY - Screen.headH / 2 - 10 - coinsH() / 2;
}

/**
 * 子页面的页头（各页同一个位置、同一个大小）：左上角返回键，标题牌居中；要花金币的页面右边再放一条金币数。
 * 微信小游戏（有胶囊按钮）：返回键和标题挪到胶囊那一行、和胶囊一样高（标题居中，太长就缩小，不压胶囊），
 * 金币条放到下一行的右上角（上面太空；金币别和标题挤一行）。
 * 金币条是局内那种半透明深蓝底、白字（不要白底）。
 * 页面内容从 headBottom(有没有金币条) 往下排。返回金币条（没要就是 null），页面刷新时自己改数字。
 * plate: false = 标题不垫标题牌，只有白字描边（背景是场景图的页面，和局内顶上的「第 N 关」一个写法）
 */
/** 页头建过的金币条（金币往哪飞：coinsFly 没给终点时找最后建的、还显示着的那一个） */
const headCoins: Capsule[] = [];

/** 登记一个金币条，金币飞的时候能找到它（页头的自动登记；主页这种自己画的金币条画完调一下） */
export function watchCoins(c: Capsule): void {
  headCoins.push(c);
  c.node.once(Node.EventType.NODE_DESTROYED, () => {
    const i = headCoins.indexOf(c);
    if (i >= 0) headCoins.splice(i, 1);
  });
}

/** 现在屏幕上页头的金币条：金币图标在特效层（ui.fx）里的坐标和数字；没有显示着的返回 null */
export function headCoinsAt(): { to: [number, number]; label: Label } | null {
  for (let i = headCoins.length - 1; i >= 0; i--) {
    const c = headCoins[i];
    if (!c.node.isValid) {
      headCoins.splice(i, 1);
      continue;
    }
    if (!c.node.activeInHierarchy || !ui.fx) continue;
    const tf = ui.fx.getComponent(UITransform) as UITransform;
    const p = tf.convertToNodeSpaceAR((c.icon ?? c.node).worldPosition.clone());
    return { to: [p.x, p.y], label: c.label };
  }
  return null;
}

export function pageHead(
  parent: Node,
  title: string,
  o: { onBack?: () => void; coins?: boolean; plate?: boolean; back?: boolean; title?: boolean } = {},
): Capsule | null {
  const y = Screen.headY;
  const onBack = o.onBack ?? (() => ui.back());
  // Candy theme (owner 2026-12-12): sub-pages without a title plate get the striped awning across the head
  if (o.plate === false && candyUi()) awning(parent, headBottom(!!o.coins, true) + AWNING_OVER);
  // 微信版返回键 76（原来和胶囊一样高 61，太小）
  const key = Screen.cap ? HEAD_KEY_CAP : HEAD_KEY;
  // back: false = 不放返回键（底下有页签栏的页面，点页签切换；标题照样按有返回键的位置让开、居中）
  if (o.back !== false) {
    const back = keyButton(parent, 'blue', 'kit/ic_back', key, onBack);
    at(back, Screen.left + 24 + key / 2, y);
    back.name = 'back';
  }
  // title: false = 标题另外放（页面自己重画时把标题画在自己的层里，见 headTitle）
  if (o.title !== false) headTitle(parent, title, o);
  if (!o.coins) return null;
  if (!candyUi()) {
    // 主题 1：宽度按「9999」定（宽度自适应，右边别空一大截；数字多少条都一样宽，不跳）
    const c = capsule(parent, COINS_W, GLASS_COINS_H, 'icon/coin', fmtCoins(App.save.data.coins), 30, 'skin/f_hud', String(COINS_SHOWN_MAX));
    const cw = (c.node.getComponent(UITransform) as UITransform).width;
    at(c.node, Screen.right - 24 - cw / 2, Screen.cap ? coinsRowY() : y);
    watchCoins(c);
    return c;
  }
  // Candy coin pill (kit.coinPill): top left where there is no back key (tab pages, as in the reference), else top right
  const c = coinPill(parent, fmtCoins(App.save.data.coins));
  const cw = (c.node.getComponent(UITransform) as UITransform).width;
  const left = o.back === false && !Screen.cap;
  if (left) at(c.node, Screen.left + COIN_PILL.edge + PILL_COIN_X, Screen.top - COIN_PILL.edge + Screen.lift);
  else at(c.node, Screen.right - 24 - cw / 2, Screen.cap ? coinsRowY() : y);
  watchCoins(c);
  return c;
}

/**
 * 页头的标题（pageHead 里的那一个，同一个位置、同一个大小），parent 的坐标要和屏幕一样（原点在屏幕中心）。
 * 能滑的页面标题都固定不动，只滑下面的内容（用户 2026-12-09 晚：「所有页面都是一样的」，pageScroller 的 top）
 */
export function headTitle(parent: Node, title: string, o: { coins?: boolean; plate?: boolean } = {}): Node {
  const y = Screen.headY;
  const key = Screen.cap ? HEAD_KEY_CAP : HEAD_KEY;
  if (Screen.cap) {
    // 标题牌和平常一样大（缩到胶囊高太小了），居中；最宽只能到胶囊左边那个圆按钮前面（两边对称），字太长就缩小
    // 宽度按字来、两边留得窄一点，不撑到最小 220（标题牌再小一点，别贴着胶囊左边的圆按钮）。
    // 字号各页统一、不缩（标题文字大小统一）：放得下就居中；长标题（每日挑战）往左挪到圆按钮前面，
    // 返回键和圆按钮之间也放不下（很长的英文）才缩字
    const lo = Screen.left + 24 + key + 12;
    const hi = Screen.headRight - 8;
    const t = o.plate === false ? bareTitle(parent, title, Math.floor(hi - lo)) : pageTitle(parent, title, HEAD_TITLE, Math.floor(hi - lo), 150, 0.8);
    const tw = o.plate === false ? textWidth(t.getComponent(Label) as Label) : (t.getComponent(UITransform) as UITransform).width;
    at(t, Math.max(lo + tw / 2, Math.min(0, hi - tw / 2)), y);
    return t;
  }
  if (o.plate === false) {
    // 标题居中，两边让开返回键和金币条（按宽的那边对称着让）
    const side = 24 + Math.max(key, o.coins ? COINS_W : 0) + 16;
    const t = bareTitle(parent, title, Screen.innerW - side * 2);
    at(t, 0, candyUi() ? y - (CANDY_TITLE_Y - HEAD_Y) : y);
    return t;
  }
  const t = pageTitle(parent, title, HEAD_TITLE);
  at(t, 0, y);
  return t;
}

/**
 * 能上下滑的页面的滚动区，返回滚动区和一层「page」——page 里的坐标没滑的时候和屏幕一样（原点在屏幕中心），
 * 原来按屏幕坐标排的东西直接往里放。
 * 不给 top：滚动区和屏幕一样大（整页一起滑；现在没有页面这样用）。
 * 给 top（屏幕坐标）：滚动区从 top 到屏幕最下沿，上面的标题、页签固定不动，内容滑上去在 top 那条线裁掉
 * （充值、我的藏品、排行榜，用户 2026-12-09 晚：「保持标题固定，让内容往上滑」「所有页面都是一样的」）；在固定的那一截上拖照样能滑（parent 整页接拖动，
 * 用户 2026-12-09：「屏幕小的话只有中间一截能滑」），parent 要和屏幕一样大。
 * 金币条这类不跟着滑的挪到最上面一层（keepOnTop），不然被滚动区盖住、点不着
 */
export function pageScroller(parent: Node, w: number, keepOnTop: Node[] = [], top?: number): { list: Scroller; page: Node } {
  const t = top ?? Screen.H / 2;
  const h = t + Screen.H / 2;
  const list = new Scroller(parent, w, h, top === undefined ? undefined : parent);
  at(list.node, 0, t - h / 2);
  const page = box('page', list.content);
  at(page, 0, -t);
  for (const n of keepOnTop) if (n.isValid && n.parent) n.setSiblingIndex(n.parent.children.length - 1);
  return { list, page };
}

/** 滚动区上沿在 top（屏幕坐标，pageScroller 的 top；整页一起滑的是屏幕上沿），最下面那样东西的下沿是 bottom：内容一共多高（再垫上页签栏那一截） */
export function pageHeight(bottom: number, pad: number, top = Screen.H / 2): number {
  return top - bottom + pad;
}

/** 不垫标题牌的页面标题：白字描边，太长就缩字 */
function bareTitle(parent: Node, s: string, maxW: number): Node {
  if (!candyUi()) {
    const l = text(parent, s, BARE_TITLE[1]);
    fit(l, maxW, BARE_TITLE[1], 30);
    l.node.name = 'title';
    return l.node;
  }
  const l = text(parent, s, BARE_TITLE[2], { sharp: 2 });
  fit(l, maxW, BARE_TITLE[2] * 2, 60);
  l.node.name = 'title';
  return l.node;
}

/**
 * 子页面的内容从哪往下排（y）：页头下面。微信小游戏里有金币条的页面（金币条在胶囊那一行下面）再往下让出金币那一行
 */
export function headBottom(coins = false, awning = false): number {
  const base = Screen.headTop - HEAD_BOTTOM - (awning && candyUi() ? AWNING_DROP : 0);
  return Screen.cap && coins ? Math.min(base, coinsRowY() - coinsH() / 2 - 8) : base;
}

export abstract class Page {
  node!: Node;
  /** 这一页要不要顶栏（金币、生命、设置）：用得到才放，见 docs/01 */
  readonly topBar: boolean = false;
  abstract build(root: Node): void;
  /** 每次切到这一页时调；arg 是 go() 传进来的参数 */
  show(_arg?: unknown): void {}
  hide(): void {}
  /** 存档变了（领奖、花钱）后重画数字、红点 */
  refresh(): void {}
  /** 广告拉到了、没了（App.platform.onAdsChange）：有广告入口的页面跟着重画，默认整页 refresh；没有广告入口的页面覆盖成什么都不做 */
  adsChanged(): void {
    this.refresh();
  }
  /** 返回键；返回 false 表示自己处理了 */
  back(): boolean {
    return true;
  }
  /** 窗口变了，现在能不能重排：正演着、停不下来的时候返回 false，外壳过一秒再问 */
  canRelayout(): boolean {
    return true;
  }
  /** 窗口变了：自己按新尺寸重排好了返回 true（局内、结算不能重建）；返回 false = 外壳把这一页重建 */
  relayout(): boolean {
    return false;
  }
}

/**
 * 主页顶栏：一整条宝蓝亮面条——左端头像框压在条上，中间一道深色凹槽里放金币（带绿色加号）和生命，右端设置键。
 * 顶上垫一层淡渐变压住背景图
 */
class TopBar {
  node: Node;
  /** 金币数字和图标（别的页面飞金币时当落点） */
  readonly coins: Label;
  readonly coinIcon: Node;
  private lives: Label;
  private timer: Label;
  private lifeRoom = 0;
  private coinRoom = 0;
  private heart: Node;
  private avatar: Node;
  private frame: Node;
  private shownCoins = -1;
  private shownAvatar = '';
  /** 尺寸倍数：平常 1；微信小游戏里缩一点放进胶囊那一行 */
  private k = 1;
  /** 头像框边长 */
  private AV = 92;
  /**
   * 微信小游戏里两条小条按内容定宽、从左往右挨着排（宽度自适应）：金币条按「9999」定宽（不随数字跳），
   * 生命条随内容（回满前多一截倒计时）。平常（App、浏览器）两条平分头像和设置键之间的宽
   */
  private fitWidth = false;
  private lifeTap!: Node;
  private lifeX0 = 0;
  private PH = 72;

  constructor(parent: Node, actions: { coins: () => void; lives: () => void; settings: () => void; profile: () => void }) {
    // 平面顶栏（新设计）：不再有一整条底板，四块东西各自浮在场景上——
    // 头像方块 | 金币小条（带绿色加号）| 生命小条（回满前带倒计时）| 设置键。两条小条是不凸起的白色圆角块，字深蓝不描边（容器一律是白的）。
    // 微信小游戏（有胶囊按钮）：整条挪到胶囊那一行、和胶囊一样高，右边停在胶囊左边（上面太空）；
    // 那一行放上设置键太挤，设置键挪到主页底部「开始」的左边（HomePage），这里只放头像、金币、生命
    const withKey = !Screen.cap;
    // 微信版：条和字按 0.84 倍（原来缩到胶囊高 0.73 倍，太小），头像单独放大到 84；整排宽按字体量过放得下
    const k = Screen.cap ? 0.84 : 1;
    this.k = k;
    const left = Screen.left + 20;
    const right = Screen.cap ? Screen.headRight : Screen.right - 20;
    const BW = right - left;
    this.node = box('topbar', parent, Screen.W, 120 * k);
    at(this.node, 0, Screen.headY);
    const L = left;
    const G = Math.round(14 * k);
    const AV = Screen.cap ? 84 : 92;
    this.AV = AV;
    const KEY = withKey ? 84 * k : 0;
    const PH = 72 * k;
    // 头像
    this.frame = img(this.node, 'skin/f_avatar', AV, AV, 'avatarFrame');
    at(this.frame, L + AV / 2, 0);
    this.avatar = img(this.frame, 'icon/avatar', (70 * AV) / 92, (70 * AV) / 92, 'avatar');
    at(this.avatar, 0, (5 * AV) / 92);
    onTap(this.frame, actions.profile);
    // 设置
    if (withKey) at(keyButton(this.node, 'blue', 'kit/ic_gear', KEY, actions.settings), right - KEY / 2, 0);
    // 两条小条平分头像和设置键之间的宽：金币略宽（最多 7 位数 + 加号）
    const room = BW - AV - KEY - G * (withKey ? 3 : 2);
    const CW = Math.round(room * 0.54);
    const lw = room - CW;
    this.fitWidth = !withKey;
    this.PH = PH;
    const coinTap = plate(this.node, 'skin/f_dock', CW, PH, 'coins');
    // 数字放在条的正中线上（按字体量过：数字的字形中心就在节点中心，字没上下居中）
    this.coins = text(coinTap, String(COINS_SHOWN_MAX), Math.round(36 * k), { align: 'left' });
    // 按内容定宽：图标区 76 + 「9999」的宽 + 10 + 加号区 61
    // +2：留一点余量，免得「9999」差零点几像素被缩一号字
    const cw = this.fitWidth ? Math.round((76 + 10 + 61) * k + textWidth(this.coins) + 2) : CW;
    if (this.fitWidth) resizePlate(coinTap, cw, PH);
    at(coinTap, L + AV + G + cw / 2, 0);
    this.coinIcon = img(coinTap, 'icon/coin', 58 * k, 58 * k, 'icon');
    at(this.coinIcon, -cw / 2 + 38 * k, 0);
    at(this.coins.node, -cw / 2 + 76 * k, 0);
    at(keyButton(coinTap, 'green', 'kit/ic_plus', 50 * k, null, 0.5), cw / 2 - 36 * k, 0);
    this.coinRoom = cw - (76 + 36 + 25 + 10) * k;
    onTap(coinTap, actions.coins);
    // 生命：图标 + 数量，回满前后面跟一个小号倒计时
    const lifeTap = plate(this.node, 'skin/f_dock', lw, PH, 'lives');
    this.lifeTap = lifeTap;
    this.lifeRoom = this.fitWidth ? right - (L + AV + G + cw + G) : lw;
    this.lifeX0 = L + AV + G + cw + G;
    at(lifeTap, this.lifeX0 + lw / 2, 0);
    this.heart = img(lifeTap, 'icon/heart', 58 * k, 58 * k, 'icon');
    at(this.heart, -lw / 2 + 38 * k, 0);
    this.lives = text(lifeTap, '5/5', Math.round(36 * k), { align: 'left' });
    at(this.lives.node, -lw / 2 + 76 * k, 0);
    this.timer = text(lifeTap, '', Math.round(24 * k), { align: 'left', color: hex('#5E86C0') });
    onTap(lifeTap, actions.lives);
  }

  refresh(): void {
    const s = App.save.data;
    const eco = App.config.eco;
    const t = now();
    if (this.shownCoins !== s.coins) {
      this.coins.string = fmtCoins(s.coins);
      fit(this.coins, this.coinRoom, Math.round(36 * this.k), Math.round(22 * this.k));
      if (this.shownCoins >= 0) popIn(this.coins.node, 0, 0.2);
      this.shownCoins = s.coins;
    }
    // 集齐收藏的头像框：换成金色
    const k = this.k;
    const av0 = this.AV;
    setImg(this.frame, Album.hasFrame(s) ? 'skin/f_avatar_gold' : 'skin/f_avatar', av0, av0);
    // 头像换成收藏卡的卡面（docs/01）
    const av = PlayerData.avatarOf(s);
    if (av !== this.shownAvatar) {
      this.shownAvatar = av;
      setImg(this.avatar, av ? `card/${av}` : 'icon/avatar', (70 * av0) / 92, (70 * av0) / 92);
    }
    const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    let tail = '';
    if (Lives.isUnlimited(s, t)) {
      setImg(this.heart, 'icon/heart_inf', 58 * k, 58 * k);
      this.lives.string = '∞';
      tail = mmss(Lives.unlimitedLeft(s, t));
    } else {
      setImg(this.heart, 'icon/heart', 58 * k, 58 * k);
      const n = Lives.count(s, eco, t);
      const full = n >= eco.lives.max;
      this.lives.string = full ? `${n}/${eco.lives.max}` : String(n);
      if (!full) tail = mmss(Lives.secondsToNext(s, eco, t));
    }
    this.timer.string = tail;
    this.lives.updateRenderData(true);
    const lw = (this.lives.node.getComponent(UITransform) as UITransform).width;
    if (this.fitWidth) {
      // 生命条随内容定宽：图标区 76 + 数量 +（倒计时：8 + 倒计时宽）+ 右边留 20，最宽到胶囊左边
      fit(this.timer, this.lifeRoom - (76 + 8 + 20) * k - lw, Math.round(24 * k), Math.round(18 * k));
      const tw = tail ? 8 * k + textWidth(this.timer) : 0;
      const w = Math.min(this.lifeRoom, Math.round(76 * k + lw + tw + 20 * k));
      resizePlate(this.lifeTap, w, this.PH);
      at(this.lifeTap, this.lifeX0 + w / 2, 0);
      at(this.heart, -w / 2 + 38 * k, 0);
      at(this.lives.node, -w / 2 + 76 * k, 0);
      at(this.timer.node, -w / 2 + 76 * k + lw + 8 * k, -2 * k);
      return;
    }
    const tx = this.lives.node.position.x + lw + 8 * k;
    at(this.timer.node, tx, -2 * k);
    // 倒计时最多写到这一条的右边留 18 的地方
    fit(this.timer, this.lifeRoom / 2 - 18 * k - tx, Math.round(24 * k), Math.round(18 * k));
  }
}

export class Shell {
  root!: Node;
  bg!: Node;
  pages!: Node;
  bars!: Node;
  popups!: Node;
  toasts!: Node;
  fx!: Node;
  topbar!: TopBar;
  private registry = new Map<string, () => Page>();
  private built = new Map<string, Page>();
  private current: { name: string; page: Page; arg: unknown } | null = null;
  /** 从主页一路点进来经过的页面，返回键照着它往回走 */
  private history: string[] = [];
  /** 切过几次页（含同一页换参数重进）：等广告这类异步的回来时比一比，切过页就作废 */
  navs = 0;

  /** 当前页面的名字（没有页面时是空串） */
  get pageName(): string {
    return this.current?.name ?? '';
  }

  init(canvas: Node, topActions: ConstructorParameters<typeof TopBar>[1]): void {
    this.root = box('ui', canvas, Screen.W, Screen.H);
    this.bg = box('bg', this.root, Screen.W, Screen.H);
    this.pages = box('pages', this.root, Screen.W, Screen.H);
    this.bars = box('bars', this.root, Screen.W, Screen.H);
    this.popups = box('popups', this.root, Screen.W, Screen.H);
    this.fx = box('fx', this.root, Screen.W, Screen.H);
    this.toasts = box('toasts', this.root, Screen.W, Screen.H);
    initPopups(this.popups);
    this.topbar = new TopBar(this.bars, topActions);
  }

  register(name: string, make: () => Page): void {
    this.registry.set(name, make);
  }

  page<T extends Page>(name: string): T {
    let p = this.built.get(name);
    if (!p) {
      const make = this.registry.get(name);
      if (!make) throw new Error(`没有这个页面：${name}`);
      p = make();
      p.node = box(name, this.pages, Screen.W, Screen.H);
      p.build(p.node);
      p.node.active = false;
      this.built.set(name, p);
    }
    return p as T;
  }

  get currentName(): string {
    return this.current?.name ?? '';
  }

  /** 现在开着的页面：启动时 Boot 看它有没有 whenReady()，有就让加载页盖着等它准备好 */
  get currentPage(): Page | null {
    return this.current?.page ?? null;
  }

  /** 这一页建好了、现在没开着：丢掉，下次进时重建（入口有没有是建页面时定的，比如商店价钱后来才查到） */
  stale(name: string): void {
    if (this.current?.name === name) return;
    const p = this.built.get(name);
    if (!p) return;
    p.node.destroy();
    this.built.delete(name);
  }

  /** 切页面。主页是根，别的页面进历史，返回键回到上一页；回到主页历史清空 */
  go(name: string, arg?: unknown): void {
    this.open(name, arg, true);
  }

  private open(name: string, arg: unknown, push: boolean): void {
    // 没开放的功能：换成锁页（docs/01：入口是灰的带锁，但可以点进去看锁页）
    const f = PAGE_FEATURE[name];
    if (f && !App.featureOpen(f)) {
      name = 'lock';
      arg = { feature: f };
    }
    const next = this.page(name);
    const prev = this.current;
    if (prev && prev.name === name) {
      this.navs++;
      prev.arg = arg;
      next.show(arg);
      this.refreshTopbar();
      return;
    }
    closeAllPopups();
    this.navs++;
    // 进了哪一页（Firebase 的屏幕浏览报告，docs/05 第 7 节）；同一页刷新不记
    App.platform.track('screen_view', { screen_name: name, screen_class: name });
    if (prev) {
      prev.page.hide();
      prev.page.node.active = false;
    }
    // 要去的页面已经在历史里（如 局内 → 结算 → 下一关）：退回到那一层，历史不会越走越长
    const seen = this.history.indexOf(name);
    if (name === HOME) this.history = [];
    else if (seen >= 0) this.history.length = seen;
    else if (prev && push) this.history.push(prev.name);
    this.current = { name, page: next, arg };
    next.node.active = true;
    next.show(arg);
    fadeIn(next.node, 0.15);
    this.topbar.node.active = next.topBar;
    // show() 已经把页面画好了，这里只刷顶栏：原来还调一遍页面的 refresh()，收藏、任务、地图等整页又重建一次，
    // 刚建好的进场动画也被销毁
    this.refreshTopbar();
  }

  back(): void {
    if (!this.current || !this.current.page.back()) return;
    this.open(this.history.pop() ?? HOME, undefined, false);
  }

  private refreshTopbar(): void {
    try {
      if (this.topbar.node.active) this.topbar.refresh();
    } catch (e) {
      reportError('topbar.refresh', e);
    }
  }

  /** 存档变了以后调：当前页、顶栏一起刷新 */
  refresh(): void {
    // 各自兜住：一块出错不连累别的
    for (const [name, f] of [
      ['page', () => this.current?.page.refresh()],
      ['topbar', () => this.topbar.node.active && this.topbar.refresh()],
    ] as const) {
      try {
        f();
      } catch (e) {
        reportError(`${name}.refresh`, e);
      }
    }
  }

  /** 广告就绪变了：只通知当前页（页面自己决定要不要重画，地图这类没有广告入口的不动） */
  adsChanged(): void {
    try {
      this.current?.page.adsChanged();
    } catch (e) {
      reportError('page.adsChanged', e);
    }
  }

  /** 换语言：页面全部按新文案重建，回到当前页（局内、结算、锁页回主页） */
  rebuild(topActions: ConstructorParameters<typeof TopBar>[1]): void {
    const name = this.current?.name ?? HOME;
    closeAllPopups();
    for (const p of this.built.values()) p.node.destroy();
    this.built.clear();
    this.current = null;
    this.history = [];
    this.topbar.node.destroy();
    this.topbar = new TopBar(this.bars, topActions);
    this.go(name === 'game' || name === 'result' || name === 'lock' ? HOME : name);
  }

  /** 窗口变了，现在能不能重排：开着弹窗、盖着遮罩（放广告、读关卡）、页面正演着时等一等 */
  get canRelayout(): boolean {
    return popupCount() === 0 && !this.toasts.getChildByName('busy') && (this.current?.page.canRelayout() ?? true);
  }

  /**
   * 窗口大小、安全区变了（Screen 已经重新量过）：各层改大小，页面按新尺寸重建、留在原来那一页；
   * 局内、结算自己重排（Page.relayout），不重开这一局
   */
  relayout(topActions: ConstructorParameters<typeof TopBar>[1]): void {
    for (const n of [this.root, this.bg, this.pages, this.bars, this.popups, this.fx, this.toasts]) size(n, Screen.W, Screen.H);
    const cur = this.current;
    if (cur) size(cur.page.node, Screen.W, Screen.H);
    const kept = cur !== null && cur.page.relayout();
    if (cur && !kept) cur.page.hide();
    for (const [name, p] of Array.from(this.built)) {
      if (kept && cur && p === cur.page) continue;
      p.node.destroy();
      this.built.delete(name);
    }
    const bar = this.topbar.node.active;
    this.topbar.node.destroy();
    this.topbar = new TopBar(this.bars, topActions);
    this.topbar.node.active = bar;
    if (cur && !kept) {
      this.current = null;
      this.open(cur.name, cur.arg, false);
    } else this.refreshTopbar();
  }

  /** 屏幕中间偏上的一条提示，1.6 秒后消失 */
  toast(msg: string): void {
    const n = slice(this.toasts, 'kit/capsule', Math.min(Screen.W - 80, msg.length * 30 + 90), 80, 'toast');
    at(n, 0, 220);
    text(n, msg, 32);
    popIn(n, 0, 0.2);
    tween(n)
      .delay(1.4)
      .by(0.3, { position: new Vec3(0, 40, 0) })
      .call(() => n.destroy())
      .start();
    tween(opacity(n)).delay(1.4).to(0.3, { opacity: 0 }).start();
  }

  /** 全屏压暗挡住操作（广告、读关卡时）。spin：中间放一个转圈（等广告拉到时，只压暗的话像是没点上） */
  busy(on: boolean, spin = false): void {
    bannerBusy(on);
    const old = this.toasts.getChildByName('busy');
    if (!on) {
      // 转圈的缓动一直在转，先停掉再销毁
      const ring = old?.getChildByName('spin');
      if (ring) {
        Tween.stopAllByTarget(ring);
        Tween.stopAllByTarget(opacity(ring));
      }
      old?.destroy();
      return;
    }
    if (old) return;
    const b = box('busy', this.toasts, Screen.W, Screen.H);
    blockInput(b);
    opacity(tint(b, Screen.W, Screen.H, COLOR.dim, 'dim')).opacity = 120;
    if (spin) spinner(b);
  }
}

/** 转圈的大小：半径、线宽、转一圈几秒、过多久才出来（等得短就不闪一下） */
const SPIN_R = 44;
const SPIN_LINE = 12;
const SPIN_SECONDS = 0.9;
const SPIN_DELAY = 0.25;

/** 白色的四分之三圆环，一直转（用代码画，不占包体） */
function spinner(parent: Node): void {
  const n = box('spin', parent, SPIN_R * 2, SPIN_R * 2);
  const g = n.addComponent(Graphics);
  g.lineWidth = SPIN_LINE;
  g.lineCap = Graphics.LineCap.ROUND;
  g.strokeColor = COLOR.white;
  g.arc(0, 0, SPIN_R, 0, Math.PI * 1.5, true);
  g.stroke();
  const op = opacity(n);
  op.opacity = 0;
  tween(op).delay(SPIN_DELAY).to(0.15, { opacity: 255 }).start();
  tween(n)
    .repeatForever(tween(n).by(SPIN_SECONDS, { angle: -360 }))
    .start();
}

export const ui = new Shell();

let errorSink: ((msg: string) => void) | null = null;
export function setErrorSink(f: (msg: string) => void): void {
  errorSink = f;
}
/** 调试构建把错误画在屏幕顶上（Mac 上截图就能看到），正式构建只写日志 */
export function reportError(where: string, e: unknown): void {
  const msg = `${where}: ${e instanceof Error ? `${e.message}\n${(e.stack ?? '').split('\n').slice(1, 4).join('\n')}` : String(e)}`;
  console.error(msg);
  errorSink?.(msg);
}

/** 进场：依次弹出（总时长 ≤ 0.8 秒，docs/09） */
export function enterStagger(nodes: Node[], step = 0.06): void {
  nodes.forEach((n, i) => popIn(n, Math.min(0.5, i * step), 0.3));
}

export function width(n: Node): number {
  return (n.getComponent(UITransform) as UITransform).width;
}
