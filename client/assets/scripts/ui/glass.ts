// 磨砂风的界面部件（docs/09，从 Animal Out 搬来的版式，用户 2026-12-10 定为底座的样子）：
// 深色半透明的磨砂圆键、磨砂面板和格子、顶栏金币条、关号、提示条、柔光、底栏道具键、引导的聚光、连击条。
// 按钮、弹窗、信息条还是 ui/kit.ts、ui/popups.ts 的；这里只放磨砂风自己的几样。图在 ui/clay/（client/tools/clay_shapes.py、clay_icons.py）。
import { Color, Label, Node, Sprite, SpriteFrame, Texture2D, tween, Tween, UITransform, Vec3 } from 'cc';
import * as fx from './fx';
import { Screen } from './screen';
import { at, box, candyUi, capsule, Capsule, COIN_PILL, coinPill, COINS_SHOWN_MAX, COLOR, fit, hex, img, keyButton, lazyImg, onTap, opacity, PILL_COIN_X, plate, resizePlate, sizeOf, slice, text, TextOpts, textWidth, tint } from './kit';

/** 顶栏金币条的高（主题 1 / 糖果） */
export const COIN_H = 60;

/**
 * Puts a coin bar at the screen's top left. Theme 2 as in the reference: the coin's centre COIN_PILL.edge in from the left
 * and down from the top (its coin sits at (60, 60) of a 720x1280 canvas); theme 1 the dark capsule 24 in, 64 down
 */
export function coinBarTopLeft(c: Capsule): void {
  if (candyUi()) at(c.node, Screen.left + COIN_PILL.edge + PILL_COIN_X, Screen.top - COIN_PILL.edge + Screen.lift);
  else at(c.node, Screen.left + 24 + sizeOf(c.node).w / 2, Screen.top - 64 + Screen.lift);
}

/** Coin bar on home and the result page: the candy coin pill (kit.coinPill); on home a tap opens the shop */
export function coinBar(parent: Node, s: string, onShop?: () => void): Capsule {
  if (candyUi()) {
    const c = coinPill(parent, s);
    if (onShop) onTap(c.node, onShop);
    return c;
  }
  // 主题 1：深色半透明的信息条（和底座各页页头的金币条是同一个部件），左边金币、右边白字
  const c = capsule(parent, 0, COIN_H, 'icon/coin', s, 32, 'skin/f_hud', String(COINS_SHOWN_MAX));
  if (!onShop) return c;
  // 主页的金币条能点：右头加底座顶栏那个绿色加号（ui/shell.ts 的金币条），整条点了进充值页。条加宽，图标和数字跟着往左挪
  const PLUS = 46;
  const { w, h } = sizeOf(c.node);
  resizePlate(c.node, w + PLUS, h);
  for (const n of [c.icon, c.label.node]) if (n) n.setPosition(n.position.x - PLUS / 2, n.position.y, 0);
  at(keyButton(c.node, 'green', 'kit/ic_plus', 48, null, 0.5), (w + PLUS) / 2 - 30, 0);
  onTap(c.node, onShop);
  return c;
}

/** 顶栏中间的关号：白字、深绿描边，直接压在场景上；太长（别的语言）缩到 maxW */
export function levelLabel(parent: Node, s: string, maxW: number): Label {
  const l = text(parent, s, 46, { outline: hex('#27461A'), sharp: 2 });
  fit(l, maxW, 92, 44);
  return l;
}

/**
 * 一条按字宽撑开的圆头条（提示、引导的话、小牌子）：skin 是底座的条（深色 f_hud、白色 f_dock…），高 h、最宽 maxW，
 * 字放不下才缩
 */
export function textPill(parent: Node, skin: string, msg: string, size: number, h: number, maxW: number, minW = 0, o: TextOpts = {}): Node {
  const n = plate(parent, skin, Math.max(minW, h * 2), h, 'pill');
  const l = text(n, msg, size, o);
  fit(l, maxW - h * 0.9, size, 20);
  resizePlate(n, Math.min(maxW, Math.max(minW, Math.round(textWidth(l) + h * 0.9))), h);
  at(l.node, 0, 1);
  return n;
}

// ---------------------------------------------------------------- 子页面的样子

/**
 * 子页面的背景（礼包、集市、个人资料、充值、排行榜……）：主页背景虚化、压暗（ui/bg/page.jpg，9:16，
 * 换主页背景时跟着重做：client/tools/clay_shapes.py），铺满整屏。不用纯色底，要和游戏的场景搭（Animal Out 用户 2026-12-07）。
 * 页头用 pageHead(root, 标题, { coins, plate: false })：标题不垫标题牌
 */
export function pageBg(root: Node): Node {
  if (!candyUi()) {
    // 主题 1：虚化的主页背景。图是 9:16；屏更长、更宽都铺满
    const h = Math.max(Screen.H, (Screen.W * 16) / 9) + 4;
    return lazyImg(root, 'bg/page', (h * 9) / 16, h);
  }
  // Candy theme (owner 2026-12-12, from the reference shop): flat navy page; no side frame (owner: no borders at the screen edges)
  const n = box('pageBg', root, Screen.W, Screen.H);
  tint(n, Screen.W + 4, Screen.H + 4, PAGE_NAVY, 'navy');
  return n;
}

/** Sub-page background colour (candy theme) */
const PAGE_NAVY = hex('#1B498A');

/** 深色磨砂面板（九宫格，圆角 36）：和主页入口键、局内道具键一个质感；上面的字是白字描边 */
export function glassPanel(parent: Node, w: number, h: number, name = 'glass'): Node {
  // Candy theme: clay/glass is drawn as the cream card (kit THEME)
  return slice(parent, 'clay/glass', w, h, name);
}

/** 面板里的浅色磨砂格子（九宫格，圆角 28） */
export function glassCell(parent: Node, w: number, h: number, name = 'cell'): Node {
  return slice(parent, 'clay/glass_cell', w, h, name);
}

/** 东西背后的一团柔光（今天的奖励、轮到的礼盒、到手的东西）；rays = 再加一圈慢慢转的光芒 */
export function halo(parent: Node, s: number, rays = false): Node {
  const n = box('halo', parent);
  if (rays) opacity(fx.rays(n, s * 1.3)).opacity = 130;
  opacity(img(n, 'kit/fx_glow', s, s, 'glow')).opacity = 200;
  return n;
}

/**
 * 能上下滑的列表一直画到屏幕最下沿（卡片从屏幕底下滑出来，不在底下留一截空：用户 2026-12-07）。
 * 滑到底时最后一样要停在安全区（手势条）上面：内容高度再垫上这么多
 */
export function bottomPad(): number {
  return Screen.foot + Screen.H / 2 + 12;
}

// ---------------------------------------------------------------- 道具键

/**
 * 道具键：一整张图（金黄圆环 + 彩色图标，ui/clay/ic_<道具>，client/tools/clay_icons.py 按圆环对齐出的）的边长。
 * 圆环外径是边长的 PROP_RING，环心比图的正中低 PROP_RING_DY（上面留给图标冒出环外的那一截）
 */
export const PROP_W = 168;
export const PROP_H = 168;
export const PROP_RING = 0.88;
export const PROP_RING_DY = -0.05 * PROP_H;

export interface PropKey {
  node: Node;
  /** 写数量；0 = 换成绿色加号（点了去买） */
  set(count: number): void;
}

/**
 * 深色半透明的磨砂圆键，上面一个彩色大图标（子节点 icon）：主页左边的入口键、头像键都用它
 */
export function glassKey(parent: Node, icon: string, size: number, onTapKey: () => void, name = 'glass'): Node {
  // Candy theme (owner 2026-12-12): the blue round key with a cream rim instead of the frosted disc
  const candy = candyUi();
  const n = img(parent, candy ? 'skin/c_round_blue' : 'clay/prop_disc', size, size, name);
  if (candy) at(img(n, icon, size * 0.68, size * 0.68, 'icon'), 0, size * 0.03);
  else at(img(n, icon, size * 0.7, size * 0.7, 'icon'), 0, size / 84);
  onTap(n, onTapKey, { press: 0.92 });
  return n;
}

/**
 * 局内底栏的道具键：金黄圆环里一个彩色大图标，整张是一张图，不写名字；
 * 数量是圆环右下角的红色圆牌（底座的红色圆键 f_key_red 加白字），用完了换成底座的绿色加号
 */
export function propKey(parent: Node, icon: string, onTapKey: () => void): PropKey {
  const s = PROP_W;
  const n = img(parent, icon, s, s, 'prop');
  onTap(n, onTapKey, { press: 0.92 });
  // 右下角：压在圆环的右下沿上（约 45° 的方向、环外径的 0.7 倍）
  const r = (s * PROP_RING) / 2;
  const bx = r * 0.74;
  const by = PROP_RING_DY - r * 0.7;
  const B = 54;
  const badge = img(n, 'skin/f_key_red', B, B, 'badge');
  at(badge, bx, by);
  const count = text(badge, '', 28);
  at(count.node, 0, B * 0.055);
  const plus = keyButton(n, 'green', 'kit/ic_plus', B, null, 0.56);
  at(plus, bx, by);
  return {
    node: n,
    set(c: number) {
      badge.active = c > 0;
      plus.active = c <= 0;
      count.string = String(Math.min(c, 99));
      fit(count, B - 12, 28, 20);
    },
  };
}

// ---------------------------------------------------------------- 引导的聚光

let holeFrame: SpriteFrame | null = null;
/** 一张中间透明、越往外越黑的圆洞贴图：现场算出来的（128 × 128），不占包体 */
function hole(): SpriteFrame {
  if (holeFrame) return holeFrame;
  const S = 128;
  const data = new Uint8Array(S * S * 4);
  const c = (S - 1) / 2;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      // 离中心 0.58 个半径以内全透，到边上全黑，中间平滑过渡
      const t = Math.min(1, Math.max(0, (Math.hypot(x - c, y - c) / (S / 2) - 0.58) / 0.4));
      data[(y * S + x) * 4 + 3] = Math.round(255 * t * t * (3 - 2 * t));
    }
  }
  const tex = new Texture2D();
  tex.reset({ width: S, height: S, format: Texture2D.PixelFormat.RGBA8888 });
  tex.uploadData(data);
  const f = new SpriteFrame();
  f.texture = tex;
  holeFrame = f;
  return f;
}

/**
 * 引导用的聚光：整屏压暗，只亮着节点所在那一点周围半径 r 的一圈（边是虚的）。挪节点，亮的那一圈跟着走。
 * 自己不挡点击；alpha 是暗的那一片有多黑（0–255）
 */
export function spotlight(parent: Node, r: number, alpha: number): Node {
  const n = box('spot', parent);
  const mid = box('hole', n, r * 2, r * 2);
  const sp = mid.addComponent(Sprite);
  sp.sizeMode = Sprite.SizeMode.CUSTOM;
  sp.spriteFrame = hole();
  (mid.getComponent(UITransform) as UITransform).setContentSize(r * 2, r * 2);
  // 圆洞那张图的四周接四大块黑的，铺到屏幕外
  const FAR = 3200;
  const black = new Color(0, 0, 0, 255);
  at(tint(n, FAR, r * 2, black, 'l'), -r - FAR / 2, 0);
  at(tint(n, FAR, r * 2, black, 'r'), r + FAR / 2, 0);
  at(tint(n, FAR * 2 + r * 2, FAR, black, 't'), 0, r + FAR / 2);
  at(tint(n, FAR * 2 + r * 2, FAR, black, 'b'), 0, -r - FAR / 2);
  const o = opacity(n);
  o.opacity = 0;
  tween(o).to(0.25, { opacity: alpha }).start();
  return n;
}

// ---------------------------------------------------------------- 连击条

export const CHIP_W = 236;
export const CHIP_H = 68;
const CHIP_PAD = 22;
const PIP_GAP = 6;
const PIP_OFF = new Color(255, 255, 255, 56);
const PIP_ON = new Color(255, 205, 58, 255);
const PIP_FLASH = new Color(255, 250, 215, 255);

/**
 * 连击条：挂在左上角金币条的正下方（顶栏里，不压场地），让人一眼看懂「连得多 → 多给金币」：
 * 上一行左边「COMBO ×N」，右边「+几个金币」是下一次奖励；中间一排小格是离下一次奖励还差几下，连上一下亮一格，
 * 亮满了格子一闪、金币从这里飞进上面的金币条；最下面一道细线是连击还剩多少时间。
 * 出来时从金币条底下滑下来，断了缩回金币条里
 */
export class ComboChip {
  readonly node: Node;
  private coin: Node;
  private body: Node;
  private count: Label;
  private reward: Label;
  private pips: Node[] = [];
  private timer: Node;
  private shown = false;
  /** 现在亮几格、下一次奖励给几个 */
  private lit = 0;
  private next = 0;

  /**
   * (x, y) 是连击条的中心，homeY 是它缩回去的地方（金币条的中心）；every 是每连够几只给一次奖励（那一排有几格）
   */
  constructor(parent: Node, private x: number, private y: number, private homeY: number, every: number, private word: string) {
    this.node = box('combo', parent);
    at(this.node, x, homeY);
    this.body = plate(this.node, 'skin/f_hud', CHIP_W, CHIP_H, 'body');
    const left = -CHIP_W / 2 + CHIP_PAD;
    const right = CHIP_W / 2 - CHIP_PAD;
    this.count = text(this.body, `${word} ×2`, 26, { align: 'left' });
    at(this.count.node, left, 14);
    this.coin = img(this.body, 'icon/coin', 30, 30, 'coin');
    at(this.coin, right - 13, 14);
    this.reward = text(this.body, '+0', 26, { align: 'right', color: COLOR.yellow });
    at(this.reward.node, right - 32, 14);
    const n = Math.max(1, Math.min(10, Math.floor(every)));
    const room = right - left;
    const pw = (room - PIP_GAP * (n - 1)) / n;
    for (let i = 0; i < n; i++) {
      const p = tint(this.body, pw, 9, PIP_OFF, 'pip');
      at(p, left + pw / 2 + i * (pw + PIP_GAP), -11);
      this.pips.push(p);
    }
    this.timer = tint(this.body, room, 4, new Color(255, 255, 255, 150), 'timer');
    (this.timer.getComponent(UITransform) as UITransform).setAnchorPoint(0, 0.5);
    at(this.timer, left, -24);
    opacity(this.node).opacity = 0;
    this.node.active = false;
  }

  /** 连到第 n 只：lit = 那一排亮几格，next = 下一次奖励给几个金币。还没出来就从金币条底下滑出来 */
  set(n: number, lit: number, next: number): void {
    this.count.string = `${this.word} ×${n}`;
    // 右边要留给「+N」和金币，连击数位数多了放不下就缩一点
    fit(this.count, CHIP_W - CHIP_PAD * 2 - 96, 26, 18);
    this.lit = lit;
    this.next = next;
    this.paint();
    if (lit > 0 && lit <= this.pips.length) fx.punch(this.pips[lit - 1], 1.5, 0.16);
    this.time(1);
    if (!this.shown) this.show();
    else fx.punch(this.body, 1.06, 0.12);
  }

  /** 按现在的数画：亮几格、「+N」写几 */
  private paint(): void {
    this.reward.string = `+${this.next}`;
    this.pips.forEach((p, i) => ((p.getComponent(Sprite) as Sprite).color = i < this.lit ? PIP_ON : PIP_OFF));
  }

  /** 剩余时间（0–1）：最下面那道线从右往左缩 */
  time(k: number): void {
    this.timer.setScale(Math.max(0, Math.min(1, k)), 1, 1);
  }

  /**
   * 到了一档奖励（先 set 成格子全亮、「+N」是这一档给的数）：格子一闪，「+N」跳一下；闪完格子清空，「+N」换成下一档 next。
   * 闪的这一小会儿里又连上了，闪完按最新的画。金币怎么飞由调用方做（要飞进它的金币条，从 coinSpot 出发）
   */
  pay(next: number): void {
    for (const p of this.pips) {
      (p.getComponent(Sprite) as Sprite).color = PIP_FLASH;
      fx.punch(p, 1.5, 0.2);
    }
    fx.punch(this.reward.node, 1.5, 0.24);
    this.lit = 0;
    this.next = next;
    fx.delay(this.node, 0.32, () => {
      this.paint();
      fx.punch(this.reward.node, 1.3, 0.2);
    });
  }

  /** 连击条落定以后，「+N」旁边那枚金币在哪（父节点坐标）：奖励的金币从这里飞出去 */
  coinSpot(): Vec3 {
    return new Vec3(this.x + this.coin.position.x, this.y + this.coin.position.y, 0);
  }

  get visible(): boolean {
    return this.shown;
  }

  /** 从金币条底下滑出来 */
  private show(): void {
    this.shown = true;
    this.node.active = true;
    Tween.stopAllByTarget(this.node);
    const op = opacity(this.node);
    Tween.stopAllByTarget(op);
    this.node.setPosition(this.x, this.homeY, 0);
    this.node.setScale(0.7, 0.4, 1);
    tween(this.node).to(0.24, { position: new Vec3(this.x, this.y, 0), scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
    tween(op).to(0.12, { opacity: 255 }).start();
  }

  /** 连击断了：缩回金币条里 */
  hide(): void {
    if (!this.shown) return;
    this.shown = false;
    Tween.stopAllByTarget(this.node);
    const op = opacity(this.node);
    Tween.stopAllByTarget(op);
    tween(this.node)
      .to(0.22, { position: new Vec3(this.x, this.homeY, 0), scale: new Vec3(0.7, 0.4, 1) }, { easing: 'quadIn' })
      .call(() => (this.node.active = false))
      .start();
    tween(op).delay(0.08).to(0.14, { opacity: 0 }).start();
  }
}
