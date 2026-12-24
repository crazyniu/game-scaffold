// Popups (docs/09 section 9): the page goes dark, a cream board jumps in, dark blue words. With a title the board grows up by
// ui_layout.json popup.head: the title is written on the board (no plate, no ribbon), Close stands beside it. The head is not part of
// `h`, so content keeps its coordinates. Without a title Close sits on the board's corner.
import { Node, tween } from 'cc';
import { App } from '../services/app';
import { popIn, popOut, stop } from './fx';
import { closeKey } from './keys';
import { COLOR, blockInput, box, fit, LIGHT_INK, onTap, opacity, setInk, size, slice, text, textWidth, tint } from './kit';
import { Screen } from './screen';

export interface PopupOpts {
  w: number;
  h: number;
  title?: string;
  /** 旧参数（整块宝蓝底），现在所有弹窗同一种浅色卡片 */
  blue?: boolean;
  /** 不给关闭键（必须点按钮离开） */
  noClose?: boolean;
  /** 点压暗处也关 */
  tapOutside?: boolean;
  /** 旧参数（角落吉祥物），不再显示 */
  mascot?: string | null;
  onClose?: () => void;
  /** 点了右上角的关闭键：窗关掉以后再做什么（按钮关的、切页关的不算；那些走 onClose） */
  onX?: () => void;
}

export interface Popup {
  root: Node;
  /** 面板，内容往这里加；原点在面板中心 */
  body: Node;
  close(): void;
  /** What its X does; absent = it has none and must be answered */
  dismiss?: () => void;
}

let layer: Node | null = null;
const stack: Popup[] = [];

export function initPopups(l: Node): void {
  layer = l;
}

export function popupCount(): number {
  return stack.length;
}

/** The top popup for the back key (core/backKey.ts): none, one with an X, one that must be answered */
export function topPopup(): 'none' | 'x' | 'must' {
  const p = stack[stack.length - 1];
  return !p ? 'none' : p.dismiss ? 'x' : 'must';
}

/** As a tap on the top popup's X */
export function dismissTopPopup(): void {
  stack[stack.length - 1]?.dismiss?.();
}

let changed: (() => void) | null = null;

/** 弹窗开了、关了都调一下（底部横幅跟着收起、放出来，ui/banner.ts） */
export function onPopups(f: () => void): void {
  changed = f;
}

/** The window changed while popups are open: the dark ground covers the new screen, the board stands in its middle anyway */
export function relayoutPopups(): void {
  for (const p of stack) {
    size(p.root, Screen.W, Screen.H);
    const dim = p.root.getChildByName('dim');
    if (dim) size(dim, Screen.W, Screen.H);
  }
}

export function closeAllPopups(): void {
  while (stack.length) stack[stack.length - 1].close();
}

/** How far a popup with a title hangs below the middle: its head does not push it up all the way */
export function popupSink(): number {
  return App.config.layout.popup.sink;
}

/**
 * A popup board drawn into body (also used by pages that show a board, e.g. the board result screen): the cream frame and, with a
 * title, the title in its head. The frame grows up for the title, so content still centres on body. `close`: room for the Close key;
 * a long title moves left of it, and only then shrinks
 */
export function boardFrame(body: Node, w: number, h: number, title?: string, close = false): void {
  const c = App.config.layout;
  const head = title !== undefined ? c.popup.head : 0;
  setInk(body, LIGHT_INK);
  const frame = slice(body, 'skin/f_popup', w, h + head, 'frame');
  frame.setPosition(0, head / 2, 0);
  frame.setSiblingIndex(0);
  if (title === undefined) return;
  const lo = -w / 2 + 28;
  const hi = w / 2 - (close ? c.popup.closeX + c.keys.close / 2 + 14 : 28);
  const holder = box('title', body, 10, 70);
  const l = text(holder, title, c.popup.title, { sharp: 2 });
  fit(l, hi - lo, c.popup.title * 2, 60);
  const tw = textWidth(l);
  size(holder, tw, 70);
  holder.setPosition(Math.max(lo + tw / 2, Math.min(0, hi - tw / 2)), h / 2 + head - c.popup.closeY, 0);
}

export function openPopup(o: PopupOpts): Popup {
  const root = box('popup', layer, Screen.W, Screen.H);
  blockInput(root);
  const dim = tint(root, Screen.W, Screen.H, COLOR.dim, 'dim');
  const op = opacity(dim);
  op.opacity = 0;
  tween(op).to(0.18, { opacity: 255 }).start();
  const c = App.config.layout.popup;
  const head = o.title !== undefined ? c.head : 0;
  const body = box('body', root, o.w, o.h);
  if (head) body.setPosition(0, -c.sink, 0);
  boardFrame(body, o.w, o.h, o.title, !o.noClose);
  blockInput(body);
  let closed = false;
  const p: Popup = {
    root,
    body,
    close() {
      if (closed) return;
      closed = true;
      const i = stack.indexOf(p);
      if (i >= 0) stack.splice(i, 1);
      changed?.();
      stop(body);
      stop(dim);
      tween(op).to(0.14, { opacity: 0 }).start();
      popOut(body, 0.14, () => root.destroy());
      o.onClose?.();
    },
  };
  if (!o.noClose) {
    const onX = (): void => {
      // 收起的那一小会儿里再点一下不算
      if (closed) return;
      p.close();
      o.onX?.();
    };
    p.dismiss = onX;
    if (head) closeKey(body, onX).setPosition(o.w / 2 - c.closeX, o.h / 2 + head - c.closeY, 0);
    else closeKey(body, onX).setPosition(o.w / 2 - 18, o.h / 2 - 18, 0);
  }
  if (o.tapOutside) onTap(dim, () => p.close(), { press: 0, sound: null });
  popIn(body);
  stack.push(p);
  changed?.();
  return p;
}
