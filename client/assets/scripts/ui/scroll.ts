// 竖直滚动区：拖动 + 松手惯性 + 越界回弹，超出视口的内容裁掉。
// 内容坐标：content 的 (0,0) 在视口顶边正中，子节点往下摆（y 为负）。
// 列表里的按钮照常用 onTap：手指滑动超过 TAP_SLOP 就不算点（kit.onTap 里判断）。
import { EventTouch, Mask, Node, Tween, tween } from 'cc';
import { box } from './kit';

export class Scroller {
  readonly node: Node;
  readonly content: Node;
  private offset = 0;
  private maxOffset = 0;
  private finger: number | null = null;
  private vel = 0;
  private last = 0;
  private anim = { v: 0 };
  /** 每次滚动位置变了调（offset = 往下滚了多少）：长列表按可见范围再读图用 */
  onMove: ((offset: number) => void) | null = null;

  /**
   * dragOn：在哪个节点上拖都算滑这个列表（默认就是滚动区自己）。给的是滚动区的上层（比如整页）时，
   * 在固定不动的标题、页签上拖也能滑，滚动区里的触摸冒泡上去也只算一次
   */
  constructor(parent: Node, readonly w: number, readonly h: number, dragOn?: Node) {
    this.node = box('scroll', parent, w, h);
    const mask = this.node.addComponent(Mask);
    mask.type = Mask.Type.GRAPHICS_RECT;
    this.content = box('content', this.node, w, 0);
    this.place();
    const drag = dragOn ?? this.node;
    drag.on(Node.EventType.TOUCH_START, (e: EventTouch) => this.down(e));
    drag.on(Node.EventType.TOUCH_MOVE, (e: EventTouch) => this.move(e));
    drag.on(Node.EventType.TOUCH_END, (e: EventTouch) => this.up(e));
    drag.on(Node.EventType.TOUCH_CANCEL, (e: EventTouch) => this.up(e));
  }

  /** 内容总高（设计单位）变了就调 */
  setContentHeight(ch: number): void {
    this.maxOffset = Math.max(0, ch - this.h);
    this.offset = Math.min(this.offset, this.maxOffset);
    this.place();
  }

  scrollTo(offset: number, animate = false): void {
    const t = Math.max(0, Math.min(this.maxOffset, offset));
    Tween.stopAllByTarget(this.anim);
    if (!animate) {
      this.offset = t;
      this.place();
      return;
    }
    this.anim.v = this.offset;
    tween(this.anim)
      .to(0.4, { v: t }, { easing: 'quartOut', onUpdate: () => ((this.offset = this.anim.v), this.place()) })
      .start();
  }

  /** 现在滚到哪了（页面重画后用 scrollTo 放回去） */
  get offsetNow(): number {
    return Math.max(0, Math.min(this.maxOffset, this.offset));
  }

  stop(): void {
    this.finger = null;
    Tween.stopAllByTarget(this.anim);
  }

  private place(): void {
    // 页面重建时整块滚动区会被销毁，惯性动画可能还在跑
    if (!this.content.isValid) {
      this.stop();
      return;
    }
    this.content.setPosition(0, this.h / 2 + this.offset, 0);
    this.onMove?.(this.offset);
  }

  private down(e: EventTouch): void {
    const id = e.getID();
    // 已经有一根手指在拖：别的手指不接。同一个编号又按下来说明上一次的抬起没收到（拖着时页面切走了之类），
    // 当新的一次接着滑，不然列表一直认那根早就抬起的手指、再也滑不动（编号是复用的，抬起后下一次多半还是它）
    if (id === null || (this.finger !== null && this.finger !== id)) return;
    Tween.stopAllByTarget(this.anim);
    this.finger = id;
    this.vel = 0;
    this.last = Date.now();
  }

  private move(e: EventTouch): void {
    if (this.finger === null || this.finger !== e.getID()) return;
    const dy = e.getUIDelta().y;
    const t = Date.now();
    const dt = Math.max(1, t - this.last) / 1000;
    this.vel = this.vel * 0.3 + (dy / dt) * 0.7;
    this.last = t;
    const out = this.offset < 0 || this.offset > this.maxOffset;
    this.offset += out ? dy * 0.35 : dy;
    this.place();
  }

  private up(e: EventTouch): void {
    if (this.finger === null || this.finger !== e.getID()) return;
    this.finger = null;
    const v = (Date.now() - this.last) / 1000 > 0.1 ? 0 : this.vel;
    const target = Math.max(0, Math.min(this.maxOffset, this.offset + v * 0.35));
    if (Math.abs(target - this.offset) < 0.5) return;
    const dur = Math.min(0.9, 0.25 + Math.abs(target - this.offset) / 2500);
    this.anim.v = this.offset;
    tween(this.anim)
      .to(dur, { v: target }, { easing: 'quartOut', onUpdate: () => ((this.offset = this.anim.v), this.place()) })
      .start();
  }
}
