// The shell of the interface: layers, changing pages, the head of side pages, toasts.
// No tab bar (owner 2026-12-18): home is the way to every page, every other page has the Back key at the top left (docs/01).
import { Director, EventKeyboard, Graphics, Input, KeyCode, Label, Node, Tween, UITransform, Vec3, director, input, sys, tween } from 'cc';
import { DEBUG } from 'cc/env';
import { backStep } from '../core/backKey';
import { mayRelayout } from '../core/relayout';
import { App } from '../services/app';
import { bannerBusy } from './banner';
import { fadeIn, popIn } from './fx';
import { backKey, backSize, coinPill } from './keys';
import { COLOR, Capsule, at, fmtCoins, blockInput, box, opacity, pageTitle, size, sizeOf, slice, text, tint } from './kit';
import { outlined } from './parts';
import { closeAllPopups, dismissTopPopup, initPopups, popupCount, relayoutPopups, topPopup } from './popup';
import { HOME_NOT, dropFrames } from './res';
import { Screen } from './screen';
import { Scroller } from './scroll';

/** 根页面：回到这里返回历史就清空 */
const HOME = 'home';
/** 页面最底下留的空（再加上机型的安全区，Screen.bottom 已经算进去了） */
export const PAGE_BOTTOM = 24;

/** A page comes in over the one before it: seconds, and the size it begins with (docs/09 §5.1) */
const PAGE_FADE = 0.2;
const PAGE_FROM = 1.02;

/** Height of a side page's title plate (its Back key and coin pill: ui/keys.ts) */
const HEAD_TITLE = 76;
/** Room a title leaves for the coin pill at the head's right end */
const COINS_ROOM = 204;
/** Size of a side page's title written straight on the picture */
const BARE_TITLE = 56;
/** 页头下面的内容从这里开始（离屏幕顶） */
export const HEAD_BOTTOM = 136;

/**
 * 子页面的页头（各页同一个位置、同一个大小）：左上角返回键，标题牌居中；要花金币的页面右边再放一条金币数。
 * 金币条是局内那种半透明深蓝底、白字（不要白底）。
 * 页面内容从 headBottom() 往下排。返回金币条（没要就是 null），页面刷新时自己改数字。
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
  // back: false = no back key (the title still keeps clear of where the key would be)
  if (o.back !== false) backKey(parent, o.onBack ?? (() => ui.back()));
  // title: false = 标题另外放（页面自己重画时把标题画在自己的层里，见 headTitle）
  if (o.title !== false) headTitle(parent, title, o);
  if (!o.coins) return null;
  const c = coinPill(parent, fmtCoins(App.save.data.coins));
  at(c.node, Screen.right - 24 - sizeOf(c.node).w / 2, Screen.headY);
  watchCoins(c);
  return c;
}

/**
 * 页头的标题（pageHead 里的那一个，同一个位置、同一个大小），parent 的坐标要和屏幕一样（原点在屏幕中心）。
 * 能滑的页面标题都固定不动，只滑下面的内容（用户 2026-12-09 晚：「所有页面都是一样的」，pageScroller 的 top）
 */
export function headTitle(parent: Node, title: string, o: { coins?: boolean; plate?: boolean } = {}): Node {
  const y = Screen.headY;
  const key = backSize();
  if (o.plate === false) {
    // 标题居中，两边让开返回键和金币条（按宽的那边对称着让）
    const side = 24 + Math.max(key, o.coins ? COINS_ROOM : 0) + 16;
    const t = bareTitle(parent, title, Screen.innerW - side * 2);
    at(t, 0, y);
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
 * （充值这类页面，用户 2026-12-09 晚：「保持标题固定，让内容往上滑」「所有页面都是一样的」）；在固定的那一截上拖照样能滑（parent 整页接拖动，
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
  const l = outlined(parent, s, BARE_TITLE, maxW, 'center', 30);
  l.node.name = 'title';
  return l.node;
}

/** 子页面的内容从哪往下排（y）：页头下面 */
export function headBottom(): number {
  return Screen.headTop - HEAD_BOTTOM;
}

export abstract class Page {
  node!: Node;
  abstract build(root: Node): void;
  /** 每次切到这一页时调；arg 是 go() 传进来的参数 */
  show(_arg?: unknown): void {}
  /** The page is left; it is still seen for PAGE_FADE seconds under the next one, so what it shows stays (gone) */
  hide(): void {}
  /** Nothing of it is seen any more: the place to throw away what the next show() builds anew */
  gone(): void {}
  /** 存档变了（领奖、花钱）后重画数字、红点 */
  refresh(): void {}
  /** The app goes to the background (it may be killed there): note what is not in the save yet; the caller writes it */
  hidden(): void {}

  /** 广告拉到了、没了（App.platform.onAdsChange）：有广告入口的页面跟着重画，默认整页 refresh；没有广告入口的页面覆盖成什么都不做 */
  adsChanged(): void {
    this.refresh();
  }
  /** What show() began is on the screen (the level page reads its level first). Never rejects */
  ready(): Promise<void> {
    return Promise.resolve();
  }
  /** 返回键；返回 false 表示自己处理了 */
  back(): boolean {
    return true;
  }
  /** 窗口变了，现在能不能重排：正演着、停不下来的时候返回 false，外壳过一秒再问 */
  canRelayout(): boolean {
    return true;
  }
  /** Can be laid out again while popups stand over it (the level, the result page); other pages wait until they are closed */
  readonly relayoutUnderPopups: boolean = false;
  /** 窗口变了：自己按新尺寸重排好了返回 true（局内、结算不能重建）；返回 false = 外壳把这一页重建 */
  relayout(): boolean {
    return false;
  }
}

export class Shell {
  root!: Node;
  bg!: Node;
  pages!: Node;
  popups!: Node;
  toasts!: Node;
  fx!: Node;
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

  /** Under the loading page: a page may build itself, but what the player should see begin waits for uncover() */
  private cover: { gone: Promise<void>; lift: () => void } | null = null;

  /** The first page is being built under the loading page */
  coverUp(): void {
    if (this.cover) return;
    let lift = (): void => undefined;
    const gone = new Promise<void>((resolve) => (lift = resolve));
    this.cover = { gone, lift };
  }

  /** The loading page begins to fade */
  uncover(): void {
    this.cover?.lift();
    this.cover = null;
  }

  /** Resolves when the loading page fades; null = nothing lies over the pages */
  get covered(): Promise<void> | null {
    return this.cover?.gone ?? null;
  }

  /** The open page stands (Page.ready) */
  pageReady(): Promise<void> {
    return this.current?.page.ready() ?? Promise.resolve();
  }

  /** Takes everything down again: building the first page went wrong, Boot starts it anew */
  reset(): void {
    closeAllPopups();
    this.root?.destroy();
    this.built.clear();
    this.registry.clear();
    this.current = null;
    this.history = [];
    this.cover = null;
    this.under = null;
  }

  private keys = false;

  /**
   * The system's back key (Android; Escape in a web debug build): core/backKey.ts says what one press does.
   * Cocos 3.8 names Android's back key "Backspace" (engine AndroidKeyCodes.cpp), so it arrives as BACKSPACE, not as MOBILE_BACK
   */
  private listenBackKey(): void {
    if (this.keys) return;
    this.keys = true;
    input.on(Input.EventType.KEY_UP, (e: EventKeyboard) => {
      const k = e.keyCode;
      if (k === KeyCode.MOBILE_BACK || (sys.isNative && k === KeyCode.BACKSPACE) || (DEBUG && k === KeyCode.ESCAPE)) this.backKey();
    });
  }

  private backKey(): void {
    const step = backStep({ loading: !this.current || this.covered !== null, busy: this.isBusy, popup: topPopup(), home: this.currentName === HOME });
    if (step === 'close-popup') dismissTopPopup();
    else if (step === 'page-back') this.back();
    else if (step === 'leave-app') {
      // Going to the background may be the end of the process: what was won is on the device first
      App.save.write();
      App.platform.leaveApp();
    }
  }

  /** Taps are locked (busy) */
  get isBusy(): boolean {
    return !!this.toasts?.getChildByName('busy');
  }

  /** Nobody is playing, reading a popup or waiting: something of the system may come up now */
  get calm(): boolean {
    return !!this.current && this.covered === null && this.currentName !== 'game' && !this.isBusy && popupCount() === 0;
  }

  init(canvas: Node): void {
    this.listenBackKey();
    this.root = box('ui', canvas, Screen.W, Screen.H);
    this.bg = box('bg', this.root, Screen.W, Screen.H);
    this.pages = box('pages', this.root, Screen.W, Screen.H);
    this.popups = box('popups', this.root, Screen.W, Screen.H);
    this.fx = box('fx', this.root, Screen.W, Screen.H);
    this.toasts = box('toasts', this.root, Screen.W, Screen.H);
    initPopups(this.popups);
  }

  register(name: string, make: () => Page): void {
    this.registry.set(name, make);
  }

  /** Takes down the pages that are built but not on the screen, so that their pictures can leave the memory. They are built again when they open */
  private forget(): void {
    for (const [name, p] of Array.from(this.built)) {
      if (p === this.current?.page || p === this.under?.page) continue;
      p.node.destroy();
      this.built.delete(name);
    }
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

  /** 切页面。主页是根，别的页面进历史，返回键回到上一页；回到主页历史清空 */
  go(name: string, arg?: unknown): void {
    this.open(name, arg, true);
  }

  private open(name: string, arg: unknown, push: boolean): void {
    this.dropUnder();
    const next = this.page(name);
    const prev = this.current;
    if (prev && prev.name === name) {
      this.navs++;
      prev.arg = arg;
      next.show(arg);
      return;
    }
    closeAllPopups();
    this.navs++;
    // 进了哪一页（Firebase 的屏幕浏览报告，docs/05 第 7 节）；同一页刷新不记
    App.platform.track('screen_view', { screen_name: name, screen_class: name });
    // The old page stays under the next one until that has come: no empty screen between them. Not where the loading page covers both
    const over = prev !== null && !this.cover;
    if (prev) {
      prev.page.hide();
      if (!over) this.putAway(prev.page);
    }
    // 要去的页面已经在历史里（如 局内 → 结算 → 下一关）：退回到那一层，历史不会越走越长
    const seen = this.history.indexOf(name);
    if (name === HOME) this.history = [];
    else if (seen >= 0) this.history.length = seen;
    else if (prev && push) this.history.push(prev.name);
    this.current = { name, page: next, arg };
    next.node.active = true;
    next.show(arg);
    fadeIn(next.node, PAGE_FADE);
    if (!prev || !over) return this.tidy();
    // show() may have gone on to another page by itself
    if (this.current?.page === next) this.layOver(prev.page, next.node);
    else if (this.current?.page !== prev.page) this.putAway(prev.page);
  }

  private putAway(page: Page): void {
    if (page.node.isValid) page.node.active = false;
    page.gone();
  }

  /** The old page under the coming one, and what lets no tap through to it */
  private under: { page: Page; lock: Node; next: Node } | null = null;

  private layOver(old: Page, next: Node): void {
    const lock = box('under', this.pages, Screen.W, Screen.H);
    blockInput(lock);
    next.setSiblingIndex(this.pages.children.length - 1);
    this.under = { page: old, lock, next };
    next.setScale(PAGE_FROM, PAGE_FROM, 1);
    tween(next)
      .to(PAGE_FADE, { scale: new Vec3(1, 1, 1) }, { easing: 'quadOut' })
      .call(() => this.dropUnder())
      .start();
  }

  /** The next page stands: the old one goes. Also at once, when something else happens to the pages before that */
  private dropUnder(): void {
    const u = this.under;
    if (!u) return;
    this.under = null;
    u.lock.destroy();
    if (u.next.isValid) {
      Tween.stopAllByTarget(u.next);
      u.next.setScale(1, 1, 1);
    }
    this.putAway(u.page);
    this.tidy();
  }

  /** Home stands and nothing is left of the page before it: the other pages and what only they show leave the memory (docs/05 §6) */
  private tidy(): void {
    if (this.currentName !== HOME || this.under) return;
    this.forget();
    director.once(Director.EVENT_AFTER_DRAW, () => {
      if (this.currentName === HOME) dropFrames(HOME_NOT);
    });
  }

  back(): void {
    if (!this.current || !this.current.page.back()) return;
    this.open(this.history.pop() ?? HOME, undefined, false);
  }

  /** The save changed: the open page draws itself again */
  refresh(): void {
    try {
      this.current?.page.refresh();
    } catch (e) {
      reportError('page.refresh', e);
    }
  }

  /** The app goes to the background (it may be killed there): note what is not in the save yet; the caller writes it */
  hidden(): void {
    this.current?.page.hidden();
  }

  /** 广告就绪变了：只通知当前页（页面自己决定要不要重画，地图这类没有广告入口的不动） */
  adsChanged(): void {
    try {
      this.current?.page.adsChanged();
    } catch (e) {
      reportError('page.adsChanged', e);
    }
  }

  /** 换语言：页面全部按新文案重建，回到当前页（局内、结算回主页） */
  rebuild(): void {
    const name = this.current?.name ?? HOME;
    this.dropUnder();
    closeAllPopups();
    // The page is left like any other: the banner of the result page goes, timers stop
    this.current?.page.hide();
    for (const p of this.built.values()) p.node.destroy();
    this.built.clear();
    this.current = null;
    this.history = [];
    this.go(name === 'game' || name === 'result' ? HOME : name);
  }

  /** The window changed: can the screen be laid out again now (core/relayout.ts); if not, Boot asks again in a second */
  get canRelayout(): boolean {
    const page = this.current?.page;
    return mayRelayout({
      popups: popupCount(),
      busy: this.isBusy,
      page: page ? { ready: page.canRelayout(), underPopups: page.relayoutUnderPopups } : null,
    });
  }

  /**
   * 窗口大小、安全区变了（Screen 已经重新量过）：各层改大小，页面按新尺寸重建、留在原来那一页；
   * 局内、结算自己重排（Page.relayout），不重开这一局
   */
  relayout(): void {
    this.dropUnder();
    for (const n of [this.root, this.bg, this.pages, this.popups, this.fx, this.toasts]) size(n, Screen.W, Screen.H);
    relayoutPopups();
    const cur = this.current;
    if (cur) size(cur.page.node, Screen.W, Screen.H);
    const kept = cur !== null && cur.page.relayout();
    if (cur && !kept) cur.page.hide();
    for (const [name, p] of Array.from(this.built)) {
      if (kept && cur && p === cur.page) continue;
      p.node.destroy();
      this.built.delete(name);
    }
    if (cur && !kept) {
      this.current = null;
      this.open(cur.name, cur.arg, false);
    }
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

  /**
   * The open page fades out as at a change of page and only the background stays (the way to an interstitial, game/flow.ts).
   * false: it comes back, for a page that stays open after all. The next go() fades its page in by itself
   */
  fadePage(out: boolean, seconds = 0.15): void {
    const n = this.current?.page.node;
    if (!n) return;
    const op = opacity(n);
    Tween.stopAllByTarget(op);
    tween(op).to(seconds, { opacity: out ? 0 : 255 }).start();
  }

  /** 全屏压暗挡住操作（广告、读关卡时）。spin：中间放一个转圈（等广告拉到时，只压暗的话像是没点上）。dim 0 = 只挡操作，画面不变 */
  busy(on: boolean, spin = false, dim = 120): void {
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
    if (dim > 0) opacity(tint(b, Screen.W, Screen.H, COLOR.dim, 'dim')).opacity = dim;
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
/** 出了错：写日志、报一条统计 app_error（App.trackError）；调试构建另外画在屏幕顶上（Mac 上截图就能看到） */
export function reportError(where: string, e: unknown): void {
  const msg = `${where}: ${e instanceof Error ? `${e.message}\n${(e.stack ?? '').split('\n').slice(1, 4).join('\n')}` : String(e)}`;
  console.error(msg);
  errorSink?.(msg);
  App.trackError(where, e);
}

/** 进场：依次弹出（总时长 ≤ 0.8 秒，docs/09） */
export function enterStagger(nodes: Node[], step = 0.06): void {
  nodes.forEach((n, i) => popIn(n, Math.min(0.5, i * step), 0.3));
}

export function width(n: Node): number {
  return (n.getComponent(UITransform) as UITransform).width;
}
