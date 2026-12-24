// 屏幕尺寸：设计分辨率 750×1334 竖屏，原点在屏幕中心。
// 普通手机适配宽度（宽 750，可见高度随机型变 1334 ~ 1624+）；比 750:1334 还宽的屏（平板、折叠屏、电脑上的网页窗口）
// 改成适配高度（高 1334，宽度大于 750），不然高度不够、版面挤坏（Boot 里按屏幕比例选，docs/09 第 1 节）。
// 安全区：刘海 / 灵动岛 / 状态栏占掉顶上一截，手势条占掉底下一截。
// 左右也可能被占掉（曲面屏、横着开的窗口）：贴着左右边放的键、局内的场地都按 left / right / innerW 排，背景照样铺满。
// 窗口大小、安全区会变（折叠屏开合、分屏、电脑上拉窗口、切导航方式）：Boot 每秒看一次 measure()，变了就 init + applyPlatform 再重排。
import { sys, view } from 'cc';
import type { PlatformBase } from '../platform/platformBase';

/** 页头那一行的中线离「页头基准线」多远（子页面页头） */
const HEAD_ROW = 76;
/**
 * 系统已经让出了一截（刘海、灵动岛、状态栏）时，顶栏、页头整体再往上收多少（设计单位）。
 * iPhone 的安全区本来就比灵动岛低半截，再空原来那么多，顶上就显得空（用户 2026-12-09：「顶部空的地方太大了」）
 */
const HEAD_LIFT = 22;

/** 左右最多空出多少（设计单位）：再大版面就挤坏了 */
const SAFE_X_MAX = 80;

export const Screen = {
  W: 750,
  H: 1334,
  /** 顶上被刘海、状态栏占掉的高度（设计单位） */
  safeTop: 0,
  /** 系统安全区的顶（刘海、灵动岛、状态栏；设计单位） */
  notchTop: 0,
  /** 底下被手势条占掉的高度（设计单位） */
  safeBottom: 0,
  /** 左右两边各要空出多少（两边取大的那个，版面左右对称；设计单位）。竖着拿的普通手机是 0 */
  safeX: 0,
  get top(): number {
    return this.H / 2 - this.safeTop;
  },
  get bottom(): number {
    return -this.H / 2 + this.safeBottom;
  },
  /** 贴着底下那一排（主页的入口条、充值页的列表）的下沿：紧挨着手势条的上面 */
  get foot(): number {
    return this.bottom + (this.safeBottom > 0 ? 6 : 16);
  },
  /** 贴着左边、右边的键从这里往里排 */
  get left(): number {
    return -this.W / 2 + this.safeX;
  },
  get right(): number {
    return this.W / 2 - this.safeX;
  },
  /** 左右安全区之间多宽 */
  get innerW(): number {
    return this.W - this.safeX * 2;
  },
  /**
   * 顶栏、页头往上收多少：系统让出了一截（notchTop > 0）时收 HEAD_LIFT，没让（浏览器、没刘海的屏）不收。
   * 主页顶栏、局内顶栏、子页面页头都按「离 top 多远 - lift」排，三处一起收
   */
  get lift(): number {
    return this.notchTop > 0 ? HEAD_LIFT : 0;
  },
  /** 页头那一行的中线：在 top 往下 76 */
  get headY(): number {
    return this.top - HEAD_ROW + this.lift;
  },
  /** 页头基准线：有页头的页面（主页、各子页面）按它往下排 */
  get headTop(): number {
    return this.headY + HEAD_ROW;
  },
  /** 屏幕比设计稿还宽（宽高比大于 750:1334）时返回 true，Boot 用它选适配高度 */
  wide(): boolean {
    const f = view.getFrameSize();
    return f.height > 0 && f.width / f.height > 750 / 1334 + 0.01;
  },
  /** 引擎的安全区：sys.getSafeAreaRect() 已经是设计单位 */
  init(): void {
    const v = view.getVisibleSize();
    this.W = v.width;
    this.H = v.height;
    try {
      const r = sys.getSafeAreaRect();
      this.safeTop = clampInset(v.height - (r.y + r.height), 240);
      this.notchTop = this.safeTop;
      this.safeBottom = clampInset(r.y, 160);
      this.safeX = Math.max(clampInset(r.x, SAFE_X_MAX), clampInset(v.width - (r.x + r.width), SAFE_X_MAX));
    } catch {
      this.safeTop = 0;
      this.notchTop = 0;
      this.safeBottom = 0;
      this.safeX = 0;
    }
  },
  /** 窗口大小和安全区这会儿的样子，用来看变没变（一串数，不拿来排版） */
  measure(p: PlatformBase): string {
    const f = view.getFrameSize();
    let r: unknown = null;
    try {
      r = sys.getSafeAreaRect();
    } catch {
      /* 取不到就只看窗口和平台给的 */
    }
    return JSON.stringify([f.width, f.height, r, p.safeArea()]);
  },
  /** 平台给的安全区（平台创建以后、搭界面之前调一次） */
  applyPlatform(p: PlatformBase): void {
    const safe = p.safeArea();
    if (safe) {
      const k = this.W / safe.windowWidth;
      this.safeTop = clampInset(safe.top * k, 240);
      this.notchTop = this.safeTop;
      this.safeBottom = clampInset((safe.windowHeight - safe.bottom) * k, 160);
      this.safeX = Math.max(clampInset(safe.left * k, SAFE_X_MAX), clampInset((safe.windowWidth - safe.right) * k, SAFE_X_MAX));
    }
  },
};

function clampInset(v: number, max: number): number {
  return Number.isFinite(v) ? Math.max(0, Math.min(max, Math.round(v))) : 0;
}
