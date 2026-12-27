// 加载页（docs/09）：一整张画（游戏名画在里面）、进度条、一行小提示。读失败时进度条换成提示和「重试」。
// 加载页出来时 resources 还没读，所以只用本地 boot 包里的图、文案和字体，按钮自己画。
// The painting: boot/bg.jpg for phones, boot/bg_wide.jpg for short phones and tablets; boot/picture.json says what of them must be seen.
// Text waits for its font (at most TEXT_WAIT seconds): a tip in the system's letters that then changes looks broken.
// 冷启动时上面先盖着工作室启动画面（studio/splash.ts）：盖着的时候进度条不走（hold），启动画面开始淡出时放开（release），
// 玩家看到的进度从 0 走起；真实加载照样在下面并行，不等它。只管画出来的进度，不碰加载的先后和失败重试。
import { AssetManager, Color, Director, Font, Graphics, JsonAsset, Label, Node, Sprite, SpriteFrame, UIOpacity, UITransform, assetManager, director, tween, Tween } from 'cc';
import { type BootPicture, pictureSpot } from '../core/play/bootPicture';
import { STUDIO } from '../studio/spec';
import { fontFor, uiFont } from './res';
import { Screen } from './screen';

type Table = Record<string, Record<string, string>>;

const BAR_W = 500;
const BAR_H = 32;
/** Rim around the bar's groove */
const BAR_LINE = 6;
/** The bar's middle, share of the screen's height from below, until boot/picture.json is there */
const BAR_Y = 0.075;
const GREEN = new Color(76, 196, 62, 255);
const RIM = new Color(18, 60, 120, 255);
const TRACK = new Color(10, 40, 90, 255);
const INK = new Color(18, 60, 120, 255);
const WHITE = Color.WHITE;
/** Behind the painting until it is there: the colour of the studio splash, so nothing flashes when that one goes */
const BEFORE = new Color().fromHEX(STUDIO.colors.background);
/** 小提示几秒换一条 */
const TIP_SECONDS = 3;
/** How long the tip waits for the game's font before it is written in the system's */
const TEXT_WAIT = 4;
/** 进度条每秒最多走多少（0–1）：加载太快也让条走完，不闪一下就没了（从 0 走满至少约 0.8 秒；启动画面后也一样） */
const BAR_SPEED = 1.25;
/** 落后多少就按它的几倍追（每秒），和 BAR_SPEED 取大的：启动画面淡出时真实进度往往已经过半，从 0 追上去先快后慢，0 到满约 0.7 秒 */
const CATCH_UP = 4;
/** 进度条压着不走最多几秒：启动画面万一没叫 release，到点自己放开，不卡在加载页 */
const HOLD_MAX = 4;

function node(name: string, parent: Node, w = 0, h = 0): Node {
  const n = new Node(name);
  n.layer = parent.layer;
  n.addComponent(UITransform).setContentSize(w, h);
  parent.addChild(n);
  return n;
}

function label(parent: Node, s: string, size: number, color: Color, outline: Color | null = null): Label {
  const l = node('text', parent).addComponent(Label);
  l.string = s;
  l.fontSize = size;
  l.lineHeight = Math.round(size * 1.3);
  const f = uiFont();
  if (f) {
    l.useSystemFont = false;
    l.font = f;
  } else {
    l.isBold = true;
  }
  l.color = color;
  l.horizontalAlign = Label.HorizontalAlign.CENTER;
  if (outline) {
    l.enableOutline = true;
    l.outlineColor = outline;
    l.outlineWidth = Math.max(2, Math.round(size / 12));
  }
  return l;
}

export class LoadingView {
  readonly root: Node;
  private table: Table = {};
  private lang: string;
  /** The painting */
  private art: SpriteFrame | null = null;
  private bar: Graphics;
  private barNode: Node;
  private tip: Label;
  /** The tip may be written: its font is there, or was waited for long enough */
  private lettersIn = false;
  private version: Label;
  private fail: Node | null = null;
  private tipIndex = 0;
  /** 目标进度和画出来的进度（画的追着目标走，不倒退） */
  private target = 0;
  private shown = 0;
  private finishing: (() => void) | null = null;
  /** 被启动画面盖着：画出来的进度停在 0，也不收尾 */
  private held = false;
  /** 底色（画读到之前露着）：收尾淡出时按透明度重画 */
  private fill: Graphics;
  /** 收尾淡出时 Graphics 画的东西的透明度（0–1）：Graphics 不跟着 UIOpacity 淡，画的时候直接乘进颜色 */
  private fade = 1;

  /** lang: the system's language, until the save says which one the player chose (setLanguage); fallback: when a text is missing */
  constructor(canvas: Node, lang: string, private readonly fallback: string) {
    this.lang = lang;
    const root = node('loading', canvas, Screen.W, Screen.H);
    this.root = root;
    this.fill = node('fill', root).addComponent(Graphics);
    this.drawFill();

    this.barNode = node('bar', root, BAR_W, BAR_H);
    this.bar = this.barNode.addComponent(Graphics);
    this.tip = label(root, '', 34, WHITE, INK);
    (this.tip.node.getComponent(UITransform) as UITransform).width = Screen.innerW - 80;
    this.tip.overflow = Label.Overflow.RESIZE_HEIGHT;
    // Only beside a failure: it is asked for when a player reports a start that does not work
    this.version = label(root, '', 20, new Color(255, 255, 255, 200));
    this.version.node.active = false;
    this.place(BAR_Y);
    this.drawBar();

    // The font before everything else
    this.letters(lang);
    tween(root).delay(TEXT_WAIT).call(() => this.showText()).start();
    // 进度条追着目标走；小提示定时换
    tween(root)
      .repeatForever(tween(root).delay(1 / 30).call(() => this.step(1 / 30)))
      .start();
    tween(root)
      .repeatForever(tween(root).delay(TIP_SECONDS).call(() => this.nextTip()))
      .start();
  }

  /** Bar and tip at the bottom; the tip under the bar ends above the home indicator */
  private place(barY: number): void {
    const y = Math.max(Screen.H * (barY - 0.5), Screen.bottom + BAR_H / 2 + BAR_LINE + 60);
    this.barNode.setPosition(0, y, 0);
    this.tip.node.setPosition(0, y - BAR_H / 2 - BAR_LINE - 28, 0);
  }

  /** 本地 boot 包读到后：铺画、读文案 */
  useBundle(b: AssetManager.Bundle): void {
    b.load('picture', JsonAsset, (err: Error | null, a: JsonAsset) => {
      if (err || !this.root.isValid) return;
      this.picture(b, a.json as unknown as BootPicture);
    });
    b.load('strings', JsonAsset, (err: Error | null, a: JsonAsset) => {
      if (err || !this.root.isValid) return;
      this.table = a.json as Table;
      this.refreshText();
    });
  }

  private picture(b: AssetManager.Bundle, cfg: BootPicture): void {
    const art = Screen.H / Screen.W >= cfg.tallFrom ? cfg.tall : cfg.wide;
    this.place(cfg.barY);
    b.load(`${art.file}/spriteFrame`, SpriteFrame, (err: Error | null, sf: SpriteFrame) => {
      if (err || !this.root.isValid) return;
      const n = node('bg', this.root);
      n.setSiblingIndex(1);
      const sp = n.addComponent(Sprite);
      sp.sizeMode = Sprite.SizeMode.CUSTOM;
      sp.spriteFrame = this.art = sf;
      const { W, H } = Screen;
      const bar = H / 2 - this.barNode.position.y - BAR_H / 2 - BAR_LINE;
      const p = pictureSpot({ w: W, h: H, top: H / 2 - Screen.top, bar }, { ...art, w: sf.rect.width, h: sf.rect.height });
      (n.getComponent(UITransform) as UITransform).setContentSize(p.w, p.h);
      n.setPosition(0, H / 2 + p.cut - p.h / 2, 0);
      if (p.cut < 0) {
        // The sky goes on above: the same picture upside down, their rows meet
        const sky = node('sky', n);
        const more = sky.addComponent(Sprite);
        more.sizeMode = Sprite.SizeMode.CUSTOM;
        more.spriteFrame = sf;
        (sky.getComponent(UITransform) as UITransform).setContentSize(p.w, p.h);
        sky.setScale(1, -1, 1);
        sky.setPosition(0, p.h - 1, 0);
      }
      // It covers everything: the plain colour under it would only darken the way out to the first page
      const covered = (): void => void (this.fill.node.active = false);
      if (this.held) return covered();
      // Later than the studio splash: it comes out of the dark softly
      const op = n.addComponent(UIOpacity);
      op.opacity = 0;
      tween(op).to(0.25, { opacity: 255 }).call(covered).start();
    });
  }

  /** The font of a language, then the text */
  private letters(lang: string): void {
    fontFor(lang)
      .then((f) => {
        if (this.lang !== lang || !this.root.isValid) return;
        this.useFont(f);
        this.showText();
      })
      .catch((e: unknown) => console.warn('字体读不出来', e));
  }

  private showText(): void {
    this.lettersIn = true;
    this.refreshText();
  }

  private useFont(f: Font): void {
    for (const l of this.root.getComponentsInChildren(Label)) {
      l.useSystemFont = false;
      l.font = f;
      // 字体本身就是粗体，不再加粗
      l.isBold = false;
    }
  }

  /** 语言定了（读到存档以后） */
  setLanguage(lang: string): void {
    if (lang === this.lang) return;
    this.lang = lang;
    this.letters(lang);
    this.refreshText();
  }

  setVersion(v: string): void {
    this.version.string = v ? `v${v}` : '';
  }

  /** 上面盖着启动画面：先别走进度条（真实进度照样记着） */
  hold(): void {
    this.held = true;
    tween(this.root).delay(HOLD_MAX).call(() => this.release()).start();
  }

  /** 启动画面开始淡出了：进度条从现在画着的地方（0）追着真实进度走，追满了再收尾 */
  release(): void {
    this.held = false;
  }

  /** 0–1；不倒退 */
  setProgress(p: number): void {
    this.target = Math.max(this.target, Math.min(1, p));
  }

  /**
   * 加载失败：进度条换成一行提示和「重试」，点了调 retry。key 是提示的文案：BOOT_FAIL 下载不下来（网络），
   * BOOT_ERROR 别的（某一步卡住了、搭界面出了错）
   */
  showFail(retry: () => void, key = 'BOOT_FAIL'): void {
    // 搭到一半的界面可能已经盖在上面：挪到最上层
    const parent = this.root.parent;
    if (parent) this.root.setSiblingIndex(parent.children.length - 1);
    this.barNode.active = false;
    this.tip.node.active = false;
    this.fail?.destroy();
    const f = node('fail', this.root);
    f.setPosition(0, this.barNode.position.y + 60, 0);
    this.fail = f;
    this.version.node.active = true;
    this.version.node.setPosition(Screen.right - 60, f.position.y - 60, 0);
    label(f, this.t(key), 34, WHITE, INK).node.setPosition(0, 40, 0);
    const btn = node('retry', f, 260, 96);
    btn.setPosition(0, -60, 0);
    this.pill(btn.addComponent(Graphics), 260, 96, 0, GREEN);
    label(btn, this.t('BOOT_RETRY'), 40, WHITE, new Color(30, 110, 30, 255));
    btn.on(Node.EventType.TOUCH_END, () => {
      this.hideFail();
      retry();
    });
  }

  /** 收起失败提示，换回进度条（自动重试成了时调；点「重试」也走这里） */
  hideFail(): void {
    if (!this.fail) return;
    this.fail.destroy();
    this.fail = null;
    this.barNode.active = true;
    this.tip.node.active = true;
    this.version.node.active = false;
  }

  /** 进度条走到头、停一下，整页淡出后销毁（第一页已经在下面搭好，加载页先挪到最上层盖着它）；开始淡出时调 onFade */
  finish(onFade: () => void): Promise<void> {
    const parent = this.root.parent;
    if (parent) this.root.setSiblingIndex(parent.children.length - 1);
    this.setProgress(1);
    return new Promise((resolve) => {
      this.finishing = () => {
        const op = this.root.addComponent(UIOpacity);
        tween(op)
          .delay(0.2)
          .call(onFade)
          .to(
            0.25,
            { opacity: 0 },
            {
              onUpdate: () => {
                this.fade = op.opacity / 255;
                this.drawFill();
                this.drawBar();
              },
            },
          )
          .call(() => {
            Tween.stopAllByTarget(this.root);
            this.root.destroy();
            // The painting is as large as the screen and never shown again. A frame later: nothing draws it any more
            const { art } = this;
            if (art) director.once(Director.EVENT_AFTER_DRAW, () => assetManager.releaseAsset(art));
            resolve();
          })
          .start();
      };
    });
  }

  private step(dt: number): void {
    if (this.held) return;
    if (this.shown < this.target) {
      this.shown = Math.min(this.target, this.shown + Math.max(BAR_SPEED, CATCH_UP * (this.target - this.shown)) * dt);
      this.drawBar();
    }
    if (this.finishing && this.shown >= 1) {
      const f = this.finishing;
      this.finishing = null;
      f();
    }
  }

  private drawFill(): void {
    const g = this.fill;
    g.clear();
    g.fillColor = new Color(BEFORE.r, BEFORE.g, BEFORE.b, Math.round(255 * this.fade));
    g.rect(-Screen.W / 2, -Screen.H / 2, Screen.W, Screen.H);
    g.fill();
  }

  /** A bar with round ends from x (its left edge; 0 = centred on the node) */
  private pill(g: Graphics, w: number, h: number, x: number, c: Color): void {
    g.fillColor = new Color(c.r, c.g, c.b, Math.round(c.a * this.fade));
    g.roundRect(x === 0 ? -w / 2 : x, -h / 2, w, h, h / 2);
    g.fill();
  }

  private drawBar(): void {
    const g = this.bar;
    g.clear();
    this.pill(g, BAR_W + BAR_LINE * 2, BAR_H + BAR_LINE * 2, 0, RIM);
    this.pill(g, BAR_W, BAR_H, 0, TRACK);
    if (this.shown > 0) this.pill(g, Math.max(BAR_H, BAR_W * this.shown), BAR_H, -BAR_W / 2, GREEN);
  }

  private t(key: string): string {
    return this.table[this.lang]?.[key] || this.table[this.fallback]?.[key] || this.table.en?.[key] || '';
  }

  private tips(): string[] {
    const all = this.table[this.lang] ?? {};
    return Object.keys(all)
      .filter((k) => k.startsWith('BOOT_TIP_'))
      .map((k) => all[k]);
  }

  private nextTip(): void {
    this.tipIndex++;
    this.refreshText();
  }

  private refreshText(): void {
    const list = this.tips();
    if (this.lettersIn && list.length) this.tip.string = list[this.tipIndex % list.length];
  }
}
