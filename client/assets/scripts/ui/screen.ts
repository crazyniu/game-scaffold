// 屏幕尺寸：设计分辨率 750×1334 竖屏，原点在屏幕中心。
// 普通手机适配宽度（宽 750，可见高度随机型变 1334 ~ 1624+）；比 750:1334 还宽的屏（平板、折叠屏、电脑上的小游戏窗口）
// 改成适配高度（高 1334，宽度大于 750），不然高度不够、版面挤坏（Boot 里按屏幕比例选，docs/09 第 1 节）。
// 安全区：刘海 / 灵动岛 / 状态栏占掉顶上一截，手势条占掉底下一截；微信小游戏右上角还有胶囊按钮，顶栏整体压到它下面。
// 左右也可能被占掉（曲面屏、横着开的窗口）：贴着左右边放的键、局内的场地都按 left / right / innerW 排，背景照样铺满。
// 窗口大小、安全区会变（折叠屏开合、分屏、电脑上拉窗口、切导航方式）：Boot 每秒看一次 measure()，变了就 init + applyPlatform 再重排。
import { sys, view } from 'cc';
import type { PlatformBase, WindowRect } from '../platform/platformBase';

/** 胶囊按钮下面再空多少（设计单位） */
const CAPSULE_GAP = 10;
/** 页头那一行的中线离「页头基准线」多远（和 shell.ts 的 HEAD_Y、主页顶栏一致） */
const HEAD_ROW = 76;
/**
 * 系统已经让出了一截（刘海、灵动岛、状态栏）时，顶栏、页头整体再往上收多少（设计单位）。
 * iPhone 的安全区本来就比灵动岛低半截，再空原来那么多，顶上就显得空（用户 2026-12-09：「顶部空的地方太大了」）
 */
const HEAD_LIFT = 22;

/** 左右最多空出多少（设计单位）：再大版面就挤坏了 */
const SAFE_X_MAX = 80;

/** 微信胶囊按钮在设计坐标里的范围（原点在屏幕中心，y 向上） */
export interface CapsuleRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export const Screen = {
  W: 750,
  H: 1334,
  /** 顶上被刘海、状态栏、胶囊按钮占掉的高度（设计单位） */
  safeTop: 0,
  /** 系统安全区的顶（刘海、灵动岛、状态栏），不算胶囊（设计单位） */
  notchTop: 0,
  /** 底下被手势条占掉的高度（设计单位） */
  safeBottom: 0,
  /** 左右两边各要空出多少（两边取大的那个，版面左右对称；设计单位）。竖着拿的普通手机是 0 */
  safeX: 0,
  /**
   * 微信小游戏右上角的胶囊按钮；没有（App、浏览器）是 null。
   * 有胶囊时页头（返回键、标题、金币，主页顶栏，局内顶栏）挪到胶囊那一行，不再空着
   */
  cap: noCapsule(),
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
   * 页头那一行的中线：有胶囊时和胶囊对齐，没有时在 top 往下 76。
   * 和胶囊对齐时整行不高过系统安全区：微信开发者工具模拟灵动岛机型时胶囊和灵动岛在同一行，
   * 页头左边的头像、金币就压到灵动岛上（真机上胶囊在状态栏下面，不受影响）
   */
  /**
   * 顶栏、页头往上收多少：系统让出了一截（notchTop > 0）、又没有微信胶囊时收 HEAD_LIFT，没让（浏览器、没刘海的屏）不收。
   * 主页顶栏、局内顶栏、子页面页头都按「离 top 多远 - lift」排，三处一起收
   */
  get lift(): number {
    return !this.cap && this.notchTop > 0 ? HEAD_LIFT : 0;
  },
  get headY(): number {
    if (!this.cap) return this.top - HEAD_ROW + this.lift;
    const mid = (this.cap.top + this.cap.bottom) / 2;
    return Math.min(mid, this.H / 2 - this.notchTop - this.headH / 2);
  },
  /**
   * 页头基准线：有页头的页面（主页、各子页面）按它往下排（替代 top）。有胶囊时比 top 高，页头在胶囊那一行，
   * 下面的内容跟着上移；没有胶囊时就是 top
   */
  get headTop(): number {
    return this.headY + HEAD_ROW;
  },
  /** 页头一行里的东西多高：有胶囊时和胶囊一样高（限在 56–72），没有时返回 0（各处用自己原来的尺寸） */
  get headH(): number {
    return this.cap ? Math.max(56, Math.min(72, this.cap.top - this.cap.bottom)) : 0;
  },
  /**
   * 页头一行右边能放到哪（x）：有胶囊时停在胶囊左边，还要让出胶囊左边一个圆按钮的位置
   * （微信在那里放了一个和胶囊一样高的圆按钮，开发者工具里能看到），没有胶囊时到右边安全区里留 24
   */
  get headRight(): number {
    if (!this.cap) return this.right - 24;
    const h = this.cap.top - this.cap.bottom;
    return this.cap.left - CAPSULE_GAP * 1.6 - h - CAPSULE_GAP * 1.6;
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
    return JSON.stringify([f.width, f.height, r, p.safeArea(), p.menuButton()]);
  },
  /** 平台给的安全区和胶囊按钮（平台创建以后、搭界面之前调一次） */
  applyPlatform(p: PlatformBase): void {
    const safe = p.safeArea();
    if (safe) {
      const k = this.W / safe.windowWidth;
      this.safeTop = clampInset(safe.top * k, 240);
      this.notchTop = this.safeTop;
      this.safeBottom = clampInset((safe.windowHeight - safe.bottom) * k, 160);
      this.safeX = Math.max(clampInset(safe.left * k, SAFE_X_MAX), clampInset((safe.windowWidth - safe.right) * k, SAFE_X_MAX));
    }
    const cap: WindowRect | null = p.menuButton();
    this.cap = null;
    if (cap) {
      const k = this.W / cap.windowWidth;
      this.cap = { left: cap.left * k - this.W / 2, right: cap.right * k - this.W / 2, top: this.H / 2 - cap.top * k, bottom: this.H / 2 - cap.bottom * k };
      // 页头被安全区往下推时（见 headY），下面的内容也要让开
      const pushed = Math.max(0, (this.cap.top + this.cap.bottom) / 2 - this.headY);
      this.safeTop = Math.max(this.safeTop, clampInset(cap.bottom * k + CAPSULE_GAP + pushed, 260));
    }
  },
};

/** 初始值「没有胶囊」（Cocos 构建用的 Babel 不认 as X | Y，用函数给类型） */
function noCapsule(): CapsuleRect | null {
  return null;
}

function clampInset(v: number, max: number): number {
  return Number.isFinite(v) ? Math.max(0, Math.min(max, Math.round(v))) : 0;
}
