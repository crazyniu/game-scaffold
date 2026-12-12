// 弹窗（docs/03）：压暗的背景 + 缩放回弹出现。白色圆角底板，上面写深蓝字（和别的容器一样）。
// 有标题时底板往上长 HEAD，蓝色标题牌骑在上沿正中；右上角红色关闭键压在板角上。标题区加在 h 之外，内容坐标不受影响。
import { Node, tween } from 'cc';
import { popIn, popOut, stop } from './fx';
import { COLOR, blockInput, box, fit, keyButton, LIGHT_INK, onTap, opacity, plate, resizePlate, setInk, slice, text, textWidth, tint } from './kit';

/** 标题区高度 */
export const HEAD = 64;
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
}

let layer: Node | null = null;
const stack: Popup[] = [];

export function initPopups(l: Node): void {
  layer = l;
}

export function popupCount(): number {
  return stack.length;
}

let changed: (() => void) | null = null;

/** 弹窗开了、关了都调一下（底部横幅跟着收起、放出来，ui/banner.ts） */
export function onPopups(f: () => void): void {
  changed = f;
}

export function closeAllPopups(): void {
  while (stack.length) stack[stack.length - 1].close();
}

/**
 * A popup board drawn into body (also used by pages that show a board, e.g. the board result screen): the white frame and,
 * with a title, the blue title plate on its top edge; content takes dark blue text. The frame grows up by HEAD for the
 * title, so content still centres on body.
 */
export function boardFrame(body: Node, w: number, h: number, title?: string): void {
  const head = title !== undefined ? HEAD : 0;
  setInk(body, LIGHT_INK);
  const frame = slice(body, 'skin/f_popup', w, h + head, 'frame');
  frame.setPosition(0, head / 2, 0);
  frame.setSiblingIndex(0);
  if (title === undefined) return;
  // 标题牌按字宽撑开，骑在框的上沿
  const bar = plate(body, 'skin/f_plate_blue', 260, 88, 'title');
  bar.setPosition(0, h / 2 + head - 8, 0);
  const l = text(bar, title, 46);
  l.node.setPosition(0, 5, 0);
  fit(l, w - 150 - 96, 46, 28);
  resizePlate(bar, Math.min(w - 150, Math.max(260, textWidth(l) + 96)), 88);
}

export function openPopup(o: PopupOpts): Popup {
  const root = box('popup', layer, Screen.W, Screen.H);
  blockInput(root);
  const dim = tint(root, Screen.W, Screen.H, COLOR.dim, 'dim');
  const op = opacity(dim);
  op.opacity = 0;
  tween(op).to(0.18, { opacity: 255 }).start();
  const head = o.title !== undefined ? HEAD : 0;
  const body = box('body', root, o.w, o.h);
  // 底板、标题牌（按主题）：内容仍以 body 中心为原点，框往上长出标题区
  boardFrame(body, o.w, o.h, o.title);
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
    // 关闭键：红色图标键 + 白叉，压在底板的右上角
    const x = keyButton(body, 'red', 'kit/ic_x', 72, onX, 0.5);
    x.setPosition(o.w / 2 - 18, o.h / 2 + head - 18, 0);
    x.name = 'close';
  }
  if (o.tapOutside) onTap(dim, () => p.close(), { press: 0, sound: null });
  popIn(body);
  stack.push(p);
  changed?.();
  return p;
}
