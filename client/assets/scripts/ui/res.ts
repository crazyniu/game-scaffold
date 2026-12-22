// 界面资源缓存（docs/04 第 7 节）：启动时读界面部件、图标、字体和首页要用的卡面，之后同步取用；
// 其余的图（收藏册封面、其余卡面、背景）用到时再读——kit 的 img() 遇到还没读的图会先建空节点、读到再显示。
// 微信版的 resources 是放在网上的远程包（tools/wechat/remote.mjs），所以这里每一步都可能因为网络失败，失败就抛出，由加载页重试。
// 字体在本地 boot 包里（不在 resources）：微信下载来的 TTF 注册失败时引擎会静默退回 Arial，整个界面变成系统字。
import { AssetManager, Font, JsonAsset, SpriteFrame, TTFFont, assetManager, resources } from 'cc';

const frames = new Map<string, SpriteFrame>();
const pending = new Map<string, Promise<SpriteFrame | null>>();
let font: Font | null = null;

/** 进度回调：已完成数、总数 */
export type Progress = (done: number, total: number) => void;

/** 读 resources 包本身（微信版要从网上下它的目录；别的平台引擎启动时已经读好，这里直接返回） */
export function ensureResources(): Promise<void> {
  if (assetManager.getBundle('resources')) return Promise.resolve();
  return new Promise((resolve, reject) => {
    assetManager.loadBundle('resources', (err: Error | null) => (err ? reject(err) : resolve()));
  });
}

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

/** 图的键（'skin/j_btn_green'、'card/c01'）→ resources 里的路径 */
function assetPath(key: string): string {
  return key.startsWith('card/') ? `${key}/spriteFrame` : `ui/${key}/spriteFrame`;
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
 * 首页用不到的大图：局内特效和夸奖字、美术数字、卡面、奖牌、宝箱（约 5 MB）。
 * 不挡首页：首页出来以后在后台读（Boot），进关前等它们读好（gameView.start）。按钮（j_btn_*）和首页装饰用的 j_orb 留在启动里
 */
const LATER = /^(skin\/j_(?!btn_|orb$)|icon\/(chest|card_back))/;

function uiFrames(): string[] {
  return [...keysIn('ui/kit'), ...keysIn('ui/skin'), ...keysIn('ui/icon'), ...keysIn('ui/clay'), ...keysIn('ui/home')];
}

/**
 * LATER 里结算、开箱、收藏才用的：卡面、奖牌、宝箱（约 1.7 MB）。进关不等它们，一局打完早就在后台读好了。
 * 卡背（icon/card_back）局内的连击目标卡、幸运泡也用，归局内
 */
const REWARD = /^(skin\/j_(card_|medal_)|icon\/chest)/;

/**
 * 首页出来之前要读好的界面图：部件、按钮、图标和首页背景（约 1.5 MB）。原来界面图全部读完才进首页（约 6.5 MB），
 * 4G 下微信版冷启动二十几秒（按 CPU 4 倍慢、9 Mbps 网速量的）。卡面不在这里，由 Boot 另读。
 * 首页背景原来是用到时才读，现在要和后台那几 MB 抢网速，网慢时会空好几秒，所以放进来
 */
export function startupFrames(): string[] {
  return [...uiFrames().filter((k) => !LATER.test(k)), 'bg/home'];
}

/** 首页出来以后在后台读、进关前要读好的局内图（LATER 里除了 REWARD） */
export function gameFrames(): string[] {
  return uiFrames().filter((k) => LATER.test(k) && !REWARD.test(k));
}


/** 首页出来以后在后台读的结算、开箱、收藏用图（REWARD），排在局内图后面 */
export function rewardFrames(): string[] {
  return uiFrames().filter((k) => REWARD.test(k));
}

let fontLoading: Promise<Font> | null = null;
let baseFont: Font | null = null;
/** 另用一套字体的语言：游戏字体（荆南麦圆体）没有这些文字（字体是哪款见 client/tools/font_subset.py 的 LANG_FONTS，docs/10 第 8 节）。
 * 放在 resources 而不是 boot 包：微信版不带这些语言，不占微信的主包 */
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
            // 小游戏上 wx.loadFont 失败时引擎不报错，family 静默变成 'Arial'，界面全成系统字——这里报出来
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

/** 已读好的图：'kit/dot_red'、'skin/j_btn_green'、'icon/coin'、'card/c01'；没读的返回 null（不报警，img() 会去读） */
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

/** 用到时再读的图（背景、收藏卡面），读到前返回 null；读不到（没网）也返回 null，下次再试 */
/** 资源包里有没有这张图（看资源清单，不下载） */
export function hasFrame(path: string): boolean {
  return resources.getInfoWithPath(assetPath(path), SpriteFrame) !== null;
}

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

// 皮肤 / 农场的预览图占显存，由仍在用的预览节点持有，不放进全局界面缓存。
const previewLoads = new Map<string, Promise<SpriteFrame | null>>();
const previews = new Map<string, { frame: SpriteFrame; users: number }>();

/** 同图并发只读一次；回传释放函数给节点，最后一个节点销毁时还给引擎。 */
export function usePreviewFrame(
  key: string,
  use: (frame: SpriteFrame | null, retain: () => () => void) => void,
): void {
  const deliver = (f: SpriteFrame | null): void => {
    use(f, () => {
      if (!f) return () => {};
      const live = previews.get(key) ?? { frame: f, users: 0 };
      if (live.users++ === 0) {
        f.addRef();
        previews.set(key, live);
      }
      return () => {
        if (--live.users !== 0) return;
        previews.delete(key);
        f.decRef();
      };
    });
  };
  const hit = previews.get(key);
  if (hit) {
    deliver(hit.frame);
    return;
  }
  let pending = previewLoads.get(key);
  if (!pending) {
    let finish!: (frame: SpriteFrame | null) => void;
    pending = new Promise((resolve) => { finish = resolve; });
    previewLoads.set(key, pending);
    void pending.then(deliver);
    resources.load(assetPath(key), SpriteFrame, (err: Error | null, f: SpriteFrame) => {
      previewLoads.delete(key);
      if (err || !f) {
        finish(null);
        return;
      }
      // 读完时所有请求节点可能已经销毁；也要把这一份还给引擎。
      f.addRef();
      finish(f);
      void Promise.resolve().then(() => f.decRef());
    });
    return;
  }
  void pending.then(deliver);
}

export function loadJson<T>(path: string): Promise<T> {
  return new Promise((resolve, reject) => {
    resources.load(path, JsonAsset, (err: Error | null, a: JsonAsset) => {
      if (err) reject(err);
      else resolve(a.json as T);
    });
  });
}
