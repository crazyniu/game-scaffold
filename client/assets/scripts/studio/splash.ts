// 工作室启动画面（Littlejoy Games，studio/README.md）：冷启动时盖在最上面——深色底，笑脸和字标停一下（笑脸眨一次眼）、
// 整页淡出，露出下面已经在加载的加载页（或已经搭好的第一屏）。和加载并行，不另外等。所有游戏共用：这个文件和 spec.ts 原样复制，不按游戏改。
// Cocos 的引擎插屏先出同一张画面（studio/make.py 生成的 client/settings/splash-logo.png），
// 把笑脸和字标淡入；进游戏后这里接着画——位置、大小和引擎那张一模一样，一出来就是满的，看着是同一段动画。
// 参数全在 spec.ts（studio/make.py 按 studio/studio.json 生成）；长度单位是定稿图的 360×640 屏幕，按可见区域的高度等比放大（和引擎插屏一样）。
// 全部用 Graphics 画（字标也拆成了方块），不读图：第一帧就是完整的。只依赖 cc，不碰游戏自己的模块。
// 淡出不用 UIOpacity：它管不到 Graphics（Cocos 3.8 实测笑脸和底色不跟着淡），所以每一帧把透明度直接画进颜色里重画。
import { _decorator, BlockInputEvents, Color, Component, Graphics, Node, UITransform, tween, view } from 'cc';
import { STUDIO } from './spec';

const { ccclass } = _decorator;

/** 一直待在父节点的最上层：加载页收尾、弹窗、搭好的第一屏后加进来的都压在它下面，直到它淡出 */
@ccclass('StudioSplashOnTop')
class OnTop extends Component {
  protected override lateUpdate(): void {
    const parent = this.node.parent;
    if (parent && this.node.getSiblingIndex() !== parent.children.length - 1) this.node.setSiblingIndex(parent.children.length - 1);
  }
}

function child(name: string, parent: Node): Node {
  const n = new Node(name);
  n.layer = parent.layer;
  n.addComponent(UITransform);
  parent.addChild(n);
  return n;
}

/** '#rrggbb' + 透明度（0–1） */
function color(hex: string, alpha: number): Color {
  const c = new Color().fromHEX(hex);
  c.a = Math.round(255 * Math.max(0, Math.min(1, alpha)));
  return c;
}

/**
 * 笑脸（一帧）和字标，k：定稿图 1 个 CSS 像素是几个设计单位。整组的中心在节点原点。
 * 方块边对边、不重叠（半透明时重叠处会深一道）
 */
function drawLockup(g: Graphics, blink: boolean, k: number, alpha: number): void {
  const { layout, colors } = STUDIO;
  const rows = blink ? STUDIO.logo.blink : STUDIO.logo.open;
  const cell = layout.logoPixel;
  const logoW = rows[0].length * cell;
  const logoH = rows.length * cell;
  const groupH = logoH + layout.gap + layout.fontSize;
  // 定稿图的坐标（左上角原点、y 往下）换成节点坐标
  const rect = (x: number, y: number, w: number, h: number, hex: string): void => {
    g.fillColor = color(hex, alpha);
    g.rect(x * k, (groupH / 2 - y - h) * k, w * k, h * k);
    g.fill();
  };
  const logoColors = colors.logo as Record<string, string>;
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      let end = x + 1;
      while (end < row.length && row[end] === row[x]) end++;
      const c = logoColors[row[x]];
      if (c) rect(-logoW / 2 + x * cell, y * cell, (end - x) * cell, cell, c);
      x = end;
    }
  });
  const word = STUDIO.wordmark;
  const wx = -word.width / 2;
  const wy = logoH + layout.gap;
  for (const [x, y, w, h, c] of word.rects) rect(wx + x, wy + y, w, h, c === 'l' ? colors.littlejoy : colors.games);
}

/**
 * 盖上工作室启动画面。canvas：游戏的 UI 根节点。引擎插屏刚放完同一个画面，所以一出来就是满的。
 * onReveal：开始淡出、下面的画面要露出来的那一刻调（游戏的加载页这时让进度条从 0 走起，不然玩家一看就是一半或满的）。
 * 淡出完、节点销毁后 resolve。每次冷启动调一次（Boot.onLoad），从后台切回来不会再出
 */
export function showStudioSplash(canvas: Node, onReveal?: () => void): Promise<void> {
  const { layout, colors, timing: t } = STUDIO;
  const vis = view.getVisibleSize();
  // 定稿图的 1 个 CSS 像素在这块屏上是多少设计单位：按高度（引擎插屏也是按屏幕高度放 logo 的），再乘 scale
  const k = (vis.height / layout.reference[1]) * layout.scale;

  const root = child('studioSplash', canvas);
  root.addComponent(BlockInputEvents);
  root.addComponent(OnTop);
  // 底色铺得比屏幕大得多：转屏、窗口变大时也盖得住
  const side = Math.max(vis.width, vis.height) * 4;
  (root.getComponent(UITransform) as UITransform).setContentSize(side, side);
  const bg = child('bg', root).addComponent(Graphics);
  const lockup = child('lockup', root);
  lockup.setPosition(0, layout.lift * k, 0);
  const art = lockup.addComponent(Graphics);

  /** 现在的样子：整页透明度（淡出）、眼睛闭没闭 */
  const state = { page: 1, blink: false };
  const render = (): void => {
    bg.clear();
    bg.fillColor = color(colors.background, state.page);
    bg.rect(-side / 2, -side / 2, side, side);
    bg.fill();
    art.clear();
    drawLockup(art, state.blink, k, state.page);
  };
  render();

  return new Promise<void>((resolve) => {
    const eyes = (closed: boolean): void => {
      state.blink = closed;
      render();
    };
    tween(root)
      .delay(t.blinkAt)
      .call(() => eyes(true))
      .delay(t.blinkFor)
      .call(() => eyes(false))
      .delay(Math.max(0, t.hold - t.blinkAt - t.blinkFor))
      .call(() => {
        onReveal?.();
        tween(state)
          .to(t.fadeOut, { page: 0 }, { onUpdate: render })
          .call(() => {
            root.destroy();
            resolve();
          })
          .start();
      })
      .start();
  });
}
