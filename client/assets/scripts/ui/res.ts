// 界面资源缓存（docs/04 第 7 节）：启动时读界面部件、图标、字体和首页的图，之后同步取用；
// 其余的图（章节图、背景、玩法的图案）用到时再读——kit 的 img() 遇到还没读的图会先建空节点、读到再显示。
// 每一步都可能失败，失败就抛出，由加载页重试。字体和加载页的图在本地 boot 包里（不在 resources）。
import { AssetManager, Font, JsonAsset, Sprite, SpriteFrame, TTFFont, assetManager, director, resources } from 'cc';

const frames = new Map<string, SpriteFrame>();
const pending = new Map<string, Promise<SpriteFrame | null>>();
let font: Font | null = null;

/** 进度回调：已完成数、总数 */
export type Progress = (done: number, total: number) => void;

let bootBundle: Promise<AssetManager.Bundle> | null = null;

/** 读本地的 boot 包（加载页的背景、logo、文案、字体，打在安装包里）；只读一次，失败了下次再试 */
export function loadBootBundle(): Promise<AssetManager.Bundle> {
  if (!bootBundle) {
    bootBundle = new Promise<AssetManager.Bundle>((resolve, reject) => {
      assetManager.loadBundle('boot', (err: Error | null, b: AssetManager.Bundle) => (err ? reject(err) : resolve(b)));
    });
    bootBundle.catch(() => (bootBundle = null));
  }
  return bootBundle;
}

/** 图的键（'skin/j_btn_green'、'piece/p01'）→ resources 里的路径 */
function assetPath(key: string): string {
  return `ui/${key}/spriteFrame`;
}

/** 键 ← resources 里的路径 */
function keyOf(path: string): string {
  return path.replace(/^ui\//, '').replace(/\/spriteFrame$/, '');
}

/** 一次读一批图（读过的跳过），按文件数报进度 */
export function loadFrames(keys: string[], onProgress?: Progress): Promise<void> {
  const todo = Array.from(new Set(keys)).filter((k) => !frames.has(k));
  if (todo.length === 0) {
    onProgress?.(1, 1);
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    resources.load(
      todo.map(assetPath),
      SpriteFrame,
      (done: number, total: number) => onProgress?.(done, total),
      (err: Error | null, list: SpriteFrame[]) => {
        if (err) return reject(err);
        todo.forEach((k, i) => list[i] && frames.set(k, list[i]));
        resolve();
      },
    );
  });
}

/** 目录里所有图的键（只看目录表，不下载） */
export function keysIn(dir: string): string[] {
  return resources.getDirWithPath(dir, SpriteFrame).map((i) => keyOf(i.path));
}

/**
 * 首页用不到的大图：局内特效、宝箱。不挡首页：首页出来以后在后台读（Boot），进关前等它们读好（gameView.start）。
 * 按钮（j_btn_*）和首页装饰用的 j_orb 留在启动里
 */
const LATER = /^(skin\/j_(?!btn_|orb$)|icon\/chest)/;

function uiFrames(): string[] {
  return [...keysIn('ui/kit'), ...keysIn('ui/skin'), ...keysIn('ui/icon'), ...keysIn('ui/clay'), ...keysIn('ui/home')];
}

/** LATER 里结算页才用的（宝箱）。进关不等它们，一局打完早就在后台读好了 */
const RESULT = /^icon\/chest/;

/**
 * 首页出来之前要读好的界面图：部件、按钮、图标和首页背景。首页背景放进来：用到时才读的话要和后台那几 MB 抢网速，网慢时会空好几秒
 */
export function startupFrames(): string[] {
  return [...uiFrames().filter((k) => !LATER.test(k)), 'bg/home'];
}

/** 首页出来以后在后台读、进关前要读好的局内图（LATER 里除了 RESULT） */
export function gameFrames(): string[] {
  return uiFrames().filter((k) => LATER.test(k) && !RESULT.test(k));
}

/** 首页出来以后在后台读的结算页的图（RESULT），排在局内图后面 */
export function resultFrames(): string[] {
  return uiFrames().filter((k) => RESULT.test(k));
}

let fontLoading: Promise<Font> | null = null;
let baseFont: Font | null = null;
/** 另用一套字体的语言：游戏字体（荆南麦圆体）没有这些文字（字体是哪款见 client/tools/font_subset.py 的 LANG_FONTS，docs/10 第 8 节） */
const LANG_FONT: Record<string, string> = {
  ...Object.fromEntries(['ko', 'bn', 'hi', 'ar', 'th', 'ru'].map((l) => [l, `font/game_${l}`])),
  // 拉丁字母的几种语言共用一套粗圆体（Baloo 2 ExtraBold）：设计图的字是又宽又粗的圆体，游戏字体的拉丁字母太细
  ...Object.fromEntries(['en', 'de', 'fr', 'es', 'pt', 'it', 'tr', 'id', 'vi'].map((l) => [l, 'font/game_latin'])),
};
const langFonts = new Map<string, Font>();

/** 读游戏字体（boot 包的 game.ttf）；加载页和启动步骤都会调，只读一次 */
function loadBaseFont(): Promise<Font> {
  if (baseFont) return Promise.resolve(baseFont);
  if (!fontLoading) {
    fontLoading = loadBootBundle().then(
      (b) =>
        new Promise<Font>((resolve, reject) => {
          b.load('game', TTFFont, (err: Error | null, f: TTFFont) => {
            if (err) return reject(err);
            // 字体没装上时引擎不报错，family 静默变成 'Arial'，界面全成系统字——这里报出来
            const family: unknown = Reflect.get(f, '_fontFamily');
            if (typeof family !== 'string' || !family || family === 'Arial') console.warn(`游戏字体没装上（family=${String(family)}），界面会用系统字体`);
            else console.log(`游戏字体：${family}`);
            baseFont = f;
            resolve(f);
          });
        }),
    );
    fontLoading.catch(() => (fontLoading = null));
  }
  return fontLoading;
}

/** 这种语言专用的字体（LANG_FONT 里的语言有），不改界面字体；没有专用字体返回 null */
export async function langFont(lang: string): Promise<Font | null> {
  const path = LANG_FONT[lang];
  if (!path) return null;
  let f = langFonts.get(lang);
  if (!f) {
    f = await new Promise<Font>((resolve, reject) => {
      resources.load(path, TTFFont, (err: Error | null, t: TTFFont) => (err ? reject(err) : resolve(t)));
    });
    langFonts.set(lang, f);
  }
  return f;
}

/** 读这种语言要用的字体，并把它设成界面字体（启动时用；换语言要先确认这次选择还是最新的，用 fontFor + useFont） */
export async function loadFont(lang = ''): Promise<Font> {
  const base = await loadBaseFont();
  font = (await langFont(lang)) ?? base;
  return font;
}

/** 把界面字体设成已经读好的 f（换语言时先用 fontFor 读，确认这次选择还是最新的，再调它） */
export function useFont(f: Font): void {
  font = f;
}

export function uiFont(): Font | null {
  return font;
}

/** 这种语言该用的字体：有专用字体（韩文）用专用的，否则用游戏字体 */
export async function fontFor(lang: string): Promise<Font> {
  return (await langFont(lang)) ?? (await loadBaseFont());
}

/** 已读好的图：'kit/dot_red'、'skin/j_btn_green'、'icon/coin'、'piece/p01'；没读的返回 null（不报警，img() 会去读） */
export function peek(path: string): SpriteFrame | null {
  return frames.get(path) ?? null;
}

/** 已读好的图；没读的报警（启动时就该读好的部件用这个） */
export function frame(path: string): SpriteFrame | null {
  const f = frames.get(path);
  if (!f) console.warn(`没有这张图：${path}`);
  return f ?? null;
}

export function has(path: string): boolean {
  return frames.has(path);
}

/** 资源包里有没有这张图（看资源清单，不下载） */
export function hasFrame(path: string): boolean {
  return resources.getInfoWithPath(assetPath(path), SpriteFrame) !== null;
}

/** 用到时再读的图（背景、章节图），读到前返回 null；读不到也返回 null，下次再试 */
export function frameAsync(path: string): Promise<SpriteFrame | null> {
  const hit = frames.get(path);
  if (hit) return Promise.resolve(hit);
  let p = pending.get(path);
  if (!p) {
    p = new Promise((resolve) => {
      resources.load(assetPath(path), SpriteFrame, (err: Error | null, sf: SpriteFrame) => {
        pending.delete(path);
        if (err) {
          console.warn(`读图失败 ${path}`, err);
          resolve(null);
        } else {
          frames.set(path, sf);
          resolve(sf);
        }
      });
    });
    pending.set(path, p);
  }
  return p;
}

/** What home has no use for once it stands: the pictures of the levels (also the cards of the level list) and of the result page */
export const HOME_NOT: readonly string[] = ['bg/chapter_', 'win/'];

/**
 * Lets go of the pictures under `dirs`: they leave the graphics memory. What a node still shows stays, also on a page that is only hidden
 * (ui/shell.ts takes those down a frame before). Whoever needs a picture again reads it again (img, lazyImg, loadFrames)
 */
export function dropFrames(dirs: readonly string[]): void {
  const shown = new Set((director.getScene()?.getComponentsInChildren(Sprite) ?? []).map((s) => s.spriteFrame));
  for (const [key, f] of Array.from(frames)) {
    if (shown.has(f) || !dirs.some((d) => key.startsWith(d))) continue;
    assetManager.releaseAsset(f);
    frames.delete(key);
  }
}

export function loadJson<T>(path: string): Promise<T> {
  return new Promise((resolve, reject) => {
    resources.load(path, JsonAsset, (err: Error | null, a: JsonAsset) => {
      if (err) reject(err);
      else resolve(a.json as T);
    });
  });
}
