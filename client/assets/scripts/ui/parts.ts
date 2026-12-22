// Pieces of the fixed layout that several pages share (docs/09 sections 5 and 6): outlined words, the named shortcut icons of home, the
// booster keys of a level, boards and their cells, pictures with round upper corners, the background of side pages; then the notice
// pill, the soft glow, the spotlight of a guide and the combo chip. Boards are cream with dark blue text (the ink comes with the
// board, ui/kit.ts PART_INK). Settings, Back, Close and the coin pill: ui/keys.ts. Sizes: config/ui_layout.json.
import { Color, Label, Node, Sprite, SpriteFrame, Texture2D, tween, Tween, UITransform, Vec3 } from 'cc';
import * as fx from './fx';
import { Screen } from './screen';
import { App } from '../services/app';
import type { Rect } from '../core/meta/uiLayout';
import { at, box, COLOR, fit, hex, img, INK, keyButton, lazyImg, onTap, opacity, plate, redDot, resizePlate, resizeSlice, slice, text, TextOpts, textWidth, tint } from './kit';

/**
 * Words straight on a picture (names under shortcuts and boosters, titles of side pages, a level's name): cream with a thick dark
 * outline, drawn at twice the size. Keep it readable on any ground; only a word wider than maxW gets smaller
 */
export function outlined(parent: Node, s: string, size: number, maxW: number, align: 'left' | 'center' | 'right' = 'center', min = 20): Label {
  const l = text(parent, s, size, { sharp: 2, align, color: INK.cream, outline: COLOR.navy, outlineWidth: Math.max(3, size * 0.15) });
  fit(l, maxW, size * 2, min * 2);
  return l;
}

// ---------------------------------------------------------------- named shortcuts of home

export interface IconKey {
  node: Node;
  icon: Node;
  dot: Node;
  /** Middle of the icon; `edge` = how far left and right the name may reach */
  place(x: number, y: number, edge: [number, number]): void;
  /** Open: the picture in colour and its name. Not open yet: grey, a padlock, and `locked` ("Level 8") in place of the name */
  setOpen(open: boolean, locked: string): void;
}

/** A shortcut of home: a picture that stands free (no plate), its name under it. The size is the same for all of them */
export function iconKey(parent: Node, icon: string, label: string, fn: () => void, name = 'entry'): IconKey {
  const c = App.config.layout.columns;
  const s = c.icon;
  const n = box(name, parent, s + 20, s + 34);
  const ic = img(n, icon, s, s, 'icon');
  const room = c.step + 8;
  const word = outlined(n, label, c.name, room);
  word.node.name = 'name';
  // The name's lower edge stands columns.low under the icon's middle
  at(word.node, 0, -(c.low - c.name * 0.73));
  const dot = redDot(n, s / 2 - 6, s / 2 - 10, 28);
  dot.active = false;
  const lock = at(img(n, 'icon/lock', 50, 50, 'lock'), s / 2 - 18, -s / 2 + 34);
  lock.active = false;
  onTap(n, fn, { press: 0.92 });
  let sides: [number, number] | null = null;
  // A name wider than its icon never leaves the screen: it moves sideways
  const settle = (): void => {
    if (!sides) return;
    const w = textWidth(word) / 2 + 6;
    const x = n.position.x;
    word.node.setPosition(Math.max(sides[0] + w - x, Math.min(sides[1] - w - x, 0)), word.node.position.y, 0);
  };
  return {
    node: n,
    icon: ic,
    dot,
    place(x, y, edge) {
      at(n, x, y);
      sides = edge;
      settle();
    },
    setOpen(open, locked) {
      lock.active = !open;
      (ic.getComponent(Sprite) as Sprite).grayscale = !open;
      word.string = open ? label : locked;
      fit(word, room, c.name * 2, 40);
      settle();
    },
  };
}

// ---------------------------------------------------------------- notice pill

/**
 * 一条按字宽撑开的圆头条（提示、引导的话、小牌子）：skin 是底座的条（圆头 f_hud、圆角 f_dock…），高 h、最宽 maxW，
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
 * Content width of every outside page: SIDE_M on each side, the store page's margins (Animal Out owner 2026-12-13:
 * "every outside page keeps the same left and right margins, taken from the store page"; other pages used to cap at
 * 702 with 24 margins, which left wider gaps than the store on wide screens)
 */
export const SIDE_M = 20;
export const contentW = (): number => Screen.innerW - SIDE_M * 2;

/**
 * Background of the side pages (gifts, market, profile, store, leaderboard, level select): home's own picture, sharp, never a
 * blurred copy (owner 2026-12-22), over the whole screen, so that every page stays in the game's world.
 * The head on it: pageHead(root, title, { coins, plate: false })
 */
export function pageBg(root: Node): Node {
  const h = Math.max(Screen.H, Screen.W * 1.5) + 4;
  return lazyImg(root, 'bg/home', (h * 1024) / 1536, h);
}

/** Board of a side page: cream, dark blue text, corners 32. `look`: the current chapter's coloured frame, a locked chapter's dark card */
export function boardPanel(parent: Node, w: number, h: number, name = 'board', look: 'plain' | 'now' | 'dark' = 'plain'): Node {
  return slice(parent, look === 'plain' ? 'skin/f_board' : `skin/f_board_${look}`, w, h, name);
}

/** Cell on a board: pale blue, corners 20 */
export function boardCell(parent: Node, w: number, h: number, name = 'cell'): Node {
  return slice(parent, 'skin/f_inset', w, h, name);
}

/** The colour of a board, for the corners laid over a picture on it (tools/art/flat_skin.py CREAM, NAVY) */
export const BOARD = { cream: hex('#FFF4DC'), dark: hex('#1C3A66') };

/**
 * A picture w x h whose upper corners look round: `draw` fills it, cream (or dark) corners are laid over it. No stencil mask, which iOS
 * loses on the second visit (docs/12 section 8)
 */
export function roundTopPic(parent: Node, w: number, h: number, corner: Color, draw: (clip: Node) => void): Node {
  const n = box('pic', parent, w, h);
  draw(n);
  const c = at(slice(n, 'skin/f_round_top', w + 2, h + 2, 'corners'), 0, 0);
  (c.getChildByName('skin')!.getComponent(Sprite) as Sprite).color = corner;
  return n;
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

// ---------------------------------------------------------------- boosters of a level

const FULL = new Color(255, 255, 255, 255);
/** The disc of a booster that is used up */
const EMPTY = new Color(196, 208, 220, 255);

export interface BoosterKey {
  /** The box that takes the tap */
  node: Node;
  /** The picture (nudges breathe on it) */
  icon: Node;
  /** Count or a word ("FREE") on the badge; '' = used up: a green plus instead, a tap buys */
  set(count: string): void;
  /** Not open yet: grey, a padlock, and this word in place of the name; null = open */
  lock(word: string | null): void;
  /** Nothing to use it on right now */
  dim(on: boolean): void;
  /** Chosen, waiting for its target: lit ring, a little larger */
  choose(on: boolean): void;
}

/**
 * A booster key at the bottom of a level (docs/09 section 6): a disc in the material of the home, the picture standing a little out of
 * it, the name on its lower rim, the count at the top right. Sizes: ui_layout.json `boosters`; places: uiLayout.boosterRow
 */
export function boosterKey(parent: Node, icon: string, label: string, room: number, fn: () => void, name = 'booster'): BoosterKey {
  const c = App.config.layout.boosters;
  const n = box(name, parent, Math.min(c.box, room), c.box);
  const body = at(box('body', n), 0, c.discY);
  const disc = img(body, 'skin/f_tool', c.disc, c.disc, 'disc');
  // Both discs stand ready, so that choosing never waits for a picture
  const lit = img(body, 'skin/f_tool_on', c.disc, c.disc, 'chosen');
  lit.active = false;
  const art = at(img(body, icon, c.art * 0.86, c.art * 0.86, 'icon'), 0, c.artY - c.discY);
  const word = outlined(n, label, c.name, room - 12);
  at(word.node, 0, c.discY - c.disc / 2 - 6);
  const r = c.disc / 2;
  const badge = at(slice(body, 'skin/f_badge', c.badge, c.badge, 'badge'), r * 0.78, r * 0.74);
  const count = text(badge, '', 28, { sharp: 2 });
  const plus = at(keyButton(body, 'green', 'kit/ic_plus', c.badge, null, 0.56), r * 0.78, r * 0.74);
  const padlock = at(img(body, 'icon/lock', 56, 56, 'lock'), r * 0.62, -r * 0.36);
  padlock.active = false;
  let locked = false;
  let left = '';
  const show = (): void => {
    badge.active = !locked && left !== '';
    plus.active = !locked && left === '';
    padlock.active = locked;
    (disc.getComponent(Sprite) as Sprite).color = locked || left === '' ? EMPTY : FULL;
    (art.getComponent(Sprite) as Sprite).grayscale = locked;
  };
  if (fn) onTap(n, fn, { press: 0.92 });
  show();
  return {
    node: n,
    icon: art,
    set(v) {
      left = v;
      count.string = v;
      const w = Math.min(room * 0.6, Math.max(c.badge, Math.round(textWidth(count) + 26)));
      fit(count, w - 14, 56, 36);
      resizeSlice(badge, w, c.badge);
      // Wider than round (a word): grows to the left, its right end stays
      at(badge, r * 0.78 - (w - c.badge) / 2, r * 0.74);
      show();
    },
    lock(v) {
      locked = v !== null;
      word.string = v ?? label;
      fit(word, room - 12, c.name * 2, 40);
      show();
    },
    dim(on) {
      opacity(art).opacity = on ? 120 : 255;
    },
    choose(on) {
      lit.active = on;
      disc.active = !on;
      body.setScale(on ? 1.07 : 1, on ? 1.07 : 1, 1);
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

// ---------------------------------------------------------------- Combo strip and "+N"

const CHIP_PAD = 24;
const PIP_GAP = 6;
const PIP_OFF = hex('#E3CDA4');
const PIP_ON = hex('#FF7A3D');
/** Middle of the words in the part of the strip that shows, of the steps, of the time line (from the strip's middle) */
const CHIP_ROW = 5;
const CHIP_STEPS = -16;
const CHIP_TIME = -26;

/**
 * Combo strip of a level, directly under the coin pill, never over the level's number, goals or counters (owner 2026-12-22; docs/09
 * section 8): "COMBO xN" left, what the next hit pays right, a row of steps lighting up with the combo's tiers, a thin line = time left.
 * It slides out from under the pill and back in when the combo breaks, so add it before the pill. Place: uiLayout.levelTop().combo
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

  /** `place` = where it stands when it is out, homeY = the pill's middle, steps = how many steps the row has */
  constructor(parent: Node, private place: Rect, private homeY: number, steps: number, private word: string) {
    const w = place.w;
    this.node = at(box('combo', parent), place.x, homeY);
    this.body = plate(this.node, 'skin/f_hud', w, place.h, 'body');
    const left = -w / 2 + CHIP_PAD;
    const right = w / 2 - CHIP_PAD;
    this.count = text(this.body, `${word} ×2`, 26, { align: 'left' });
    at(this.count.node, left, CHIP_ROW);
    this.coin = at(img(this.body, 'icon/coin', 30, 30, 'coin'), right - 13, CHIP_ROW);
    this.reward = text(this.body, '+0', 26, { align: 'right', color: COLOR.yellow });
    at(this.reward.node, right - 32, CHIP_ROW);
    const n = Math.max(1, Math.min(10, Math.floor(steps)));
    const room = right - left;
    const pw = (room - PIP_GAP * (n - 1)) / n;
    for (let i = 0; i < n; i++) this.pips.push(at(tint(this.body, pw, 9, PIP_OFF, 'pip'), left + pw / 2 + i * (pw + PIP_GAP), CHIP_STEPS));
    this.timer = tint(this.body, room, 4, hex('#5B7596'), 'timer');
    (this.timer.getComponent(UITransform) as UITransform).setAnchorPoint(0, 0.5);
    at(this.timer, left, CHIP_TIME);
    opacity(this.node).opacity = 0;
    this.node.active = false;
  }

  /** The combo stands at n: `lit` steps on, the next hit pays `next` coins (0 = nothing more in this level) */
  set(n: number, lit: number, next: number): void {
    this.count.string = `${this.word} ×${n}`;
    fit(this.count, this.place.w - CHIP_PAD * 2 - (next > 0 ? 76 : 0), 26, 18);
    this.reward.string = `+${next}`;
    this.reward.node.active = this.coin.active = next > 0;
    this.pips.forEach((p, i) => ((p.getComponent(Sprite) as Sprite).color = i < lit ? PIP_ON : PIP_OFF));
    if (lit > 0 && lit <= this.pips.length) fx.punch(this.pips[lit - 1], 1.5, 0.16);
    this.time(1);
    if (!this.shown) this.show();
    else this.punch(1.06);
  }

  punch(k: number): void {
    fx.punch(this.body, k, 0.12);
  }

  /** Time left (0-1): the line at the bottom shrinks to the left */
  time(k: number): void {
    this.timer.setScale(Math.max(0, Math.min(1, k)), 1, 1);
  }

  /** The coin beside the reward, in the parent's coordinates: coins earned fly off from here */
  coinSpot(): Vec3 {
    return new Vec3(this.place.x + this.coin.position.x, this.place.y + this.coin.position.y, 0);
  }

  get visible(): boolean {
    return this.shown;
  }

  private show(): void {
    this.shown = true;
    this.node.active = true;
    Tween.stopAllByTarget(this.node);
    const op = opacity(this.node);
    Tween.stopAllByTarget(op);
    this.node.setPosition(this.place.x, this.homeY, 0);
    this.node.setScale(0.7, 0.4, 1);
    tween(this.node).to(0.24, { position: new Vec3(this.place.x, this.place.y, 0), scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
    tween(op).to(0.12, { opacity: 255 }).start();
  }

  /** The combo broke: back under the pill */
  hide(): void {
    if (!this.shown) return;
    this.shown = false;
    Tween.stopAllByTarget(this.node);
    const op = opacity(this.node);
    Tween.stopAllByTarget(op);
    tween(this.node)
      .to(0.22, { position: new Vec3(this.place.x, this.homeY, 0), scale: new Vec3(0.7, 0.4, 1) }, { easing: 'quadIn' })
      .call(() => (this.node.active = false))
      .start();
    tween(op).delay(0.08).to(0.14, { opacity: 0 }).start();
  }
}

/** "+N", the coins earned in this level, beside the coin pill on its height. Place: uiLayout.levelTop().plus; 0 = not there */
export function plusChip(parent: Node, place: Rect): { node: Node; set(n: number): void } {
  const n = at(plate(parent, 'skin/f_hud', place.w, place.h, 'plus'), place.x, place.y);
  const l = text(n, '', 28, { color: COLOR.yellow, sharp: 2 });
  n.active = false;
  return {
    node: n,
    set(v) {
      n.active = v > 0;
      l.string = `+${v}`;
      fit(l, place.w - 18, 56, 36);
    },
  };
}
