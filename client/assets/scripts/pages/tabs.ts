// 底部页签栏（docs/09 第 3 节，从 Animal Out 搬来的版式）：默认 商城 · 图册 · 主页 · 选关 · 排行榜（config/home.json 的 tabs；owner 2026-12-10:
// always five tabs; the album is off by default, so the progress-picture gallery is the fifth; a game with the album on can put `collect` in its place），
// 几页底下同一条，点了直接切过去；这几页不放返回键（pageHead 的 back: false）。
// 样子：一整条深色半透明的底（和主页入口键、各页的磨砂面板同一种颜色），从屏幕最下沿铺上来，高 BAR_H 的那截沉进底下安全区一半，上沿一道浅色细线。
// 没选中的只放彩色图标，不写字；选中的是一块金色格子（kit/cell_gold，和排行榜里自己那一行同一种），往上探出栏的上沿，里面一个大一号的图标，不写名字（owner 2026-12-10: the page it opens shows its title）。
// 商城要能充值才有（storeOpen），排行榜要这个包接了平台的榜、或者开着模拟榜（home.json 的 rank.source = demo），没有的不摆，剩下的平分。
// 红点：不在主页时，主页上的礼包、集市有东西可领，「主页」那个页签亮。
// 排行榜到了关才开（home.json 的 open.rank）：页签照常亮着、照常能点进去，到了排行榜页里再说还差几关（Animal Out 用户 2026-12-08：
// 不禁用页签、不弹提示；只写「第几关」看不懂，写还差几关）。
// 一条栏挂在外壳的 bars 层（页面上面、弹窗下面），几页共用：切页时栏不跟着页面淡入，不闪。
// 页面 show() 里 showTabs(这一页)，hide() 里 hideTabs(这一页)；栏每次 show 现画（语言、屏幕尺寸、有哪几个页签变了都跟着变）。
import { Color, Node } from 'cc';
import * as Achievements from '../core/meta/achievements';
import * as Pictures from '../core/meta/pictures';
import { App } from '../services/app';
import { buzz } from '../services/audio';
import * as fx from '../ui/fx';
import { tr } from '../ui/i18n';
import { at, blockInput, box, candyUi, fit, img, onTap, redDot, slice, text, tint } from '../ui/kit';
import { storeOpen } from '../ui/popups';
import { Screen } from '../ui/screen';
import { PAGE_BOTTOM, ui } from '../ui/shell';
import { sideState } from './side';

export type TabId = 'store' | 'collect' | 'pictures' | 'home' | 'levels' | 'rank';
const KNOWN: TabId[] = ['store', 'collect', 'pictures', 'home', 'levels', 'rank'];

/**
 * Home layout (`layout` in config/home.json, scaffold #30): "tabs" (default) = this bar under home and the tab pages;
 * "simple" = no bar: the tab pages become keys on home (pages/home.ts) and show a back key; showTabs / hideTabs do nothing
 */
export function tabsOn(): boolean {
  return App.config.home.layout !== 'simple';
}

/** 页签对应的页面（ui.register 的名字） */
export const TAB_PAGE: Record<TabId, string> = { store: 'store', collect: 'collect', pictures: 'pictures', home: 'home', levels: 'levels', rank: 'rank' };
/** 图标（ui/clay/ic_*，Codex 单独出的大图缩的，client/tools/clay_icons.py；每款游戏换成自己的） */
export const TAB_ICON: Record<TabId, string> = { store: 'clay/ic_store', collect: 'icon/tab_collect', pictures: 'clay/ic_pictures', home: 'clay/ic_home', levels: 'clay/ic_levels', rank: 'clay/ic_rank' };

/**
 * Tab tap feedback (owner 2026-12-10: tabs need sound and vibration): the bubbly pop (random pitch, services/audio.ts)
 * instead of the old 0.1 s "tab" tick that was hard to hear, plus a light buzz (off when vibration is off in settings)
 */
const TAB_SOUND = 'pop';

/**
 * Bar look (home.json `tabStyle`, owner 2026-12-12: keep both to swap later):
 * candy = blue band with a cream top line, the selected tab a raised blue tile reaching to the screen bottom with a larger
 * icon and its name under it, the others icon only (from the owner's reference);
 * glass = the 2026-12-10 look below (dark frosted band, gold cell, icon only)
 */
function candy(): boolean {
  const style = App.config.home.tabStyle;
  return style ? style === 'candy' : candyUi();
}
/**
 * Candy bar, from the reference's own layout (its "BottomPanel": 720-wide canvas matched on width, so x750/720; heights are
 * above the band's bottom edge, which is the half-sunk safe area here): band 150 tall; the selected tile 300 wide reaching
 * 175 up; tabs 250 apart; the other icons 100 at 55; the selected icon about 150 at 113 with its name under it (cap 34 ->
 * our font 52) at 37
 */
const CR = 750 / 720;
const C_BAR_H = 150 * CR;
const C_SEL_W = 300 * CR;
const C_SEL_UP = 25 * CR;
const C_PITCH = 250 * CR;
const C_ICON = 100 * CR;
const C_ICON_Y = 55 * CR;
const C_SEL_ICON = 150 * CR;
const C_SEL_ICON_Y = 113 * CR;
const C_NAME = 52;
const C_NAME_Y = 37 * CR;
/** Tab names under the selected candy tile */
const TAB_NAME: Record<TabId, string> = { store: 'UI_TAB_SHOP', collect: 'UI_TAB_COLLECTION', pictures: 'PIC_TITLE', home: 'UI_TAB_HOME', levels: 'MAP_TITLE', rank: 'TAB_RANK' };

/** 栏在安全区上面多高 */
const GLASS_BAR_H = 150;
function barH(): number {
  return candy() ? C_BAR_H : GLASS_BAR_H;
}
/** 没选中的图标多大 */
const ICON_S = 96;
/** 选中的金色格子多宽、多高，探出栏上沿多少；格子上的图标多大 */
const SEL_W = 140;
const SEL_H = 146;
const SEL_UP = 26;
const SEL_ICON = 120;
/** 栏的底色（clay/glass 中间的颜色，比它不透明得多：真机上 178 时充值、皮肤页滑到栏底下的价钱、卡片还认得出来，主页的栅栏也透上来）、上沿细线 */
const BASE = new Color(22, 38, 20, 215);
const EDGE = new Color(255, 255, 255, 52);

let bar: Node | null = null;
/** 现在亮着的是哪一页的栏；null = 收着 */
let current: TabId | null = null;
let dots = new Map<TabId, Node>();
/** 画栏时有哪几个页签（商城、排行榜后来才有 / 没了要重画） */
let drawn = '';

/**
 * 栏往底下的安全区里沉多少：只沉一半。安全区下半截只是手势条那一带，点按照样能点；整条都垫在安全区上面的话，
 * 图标底下空出一大截（真机上华为报 72，图标上面 27、下面 99），像浮在栏的上半边
 */
function sink(): number {
  return Screen.safeBottom / 2;
}

/** 栏的上沿（不算探出去的金色格子）：页面的内容排到这上面为止 */
export function barTop(): number {
  if (!tabsOn()) return Screen.bottom;
  return Screen.bottom - sink() + barH();
}

/** 选中的金色格子探出去的顶：贴着栏放的东西（排行榜固定的自己那一行）排到这上面 */
export function barClear(): number {
  if (!tabsOn()) return Screen.bottom + PAGE_BOTTOM;
  return barTop() + (candy() ? C_SEL_UP : SEL_UP);
}

/**
 * 能上下滑的列表滑到底时，最后一样要停在栏的上面、不被探出去的金色格子挡住：内容高度再垫上这么多
 * （列表本身照样画到屏幕最下沿，从栏底下滑出来；不在栏的页面用 ui/glass.ts 的 bottomPad）
 */
export function tabPad(): number {
  return barClear() + Screen.H / 2 + 8;
}

/** The tab pages this build has besides home (simple layout: one home key each; the gallery has the picture strip on home instead) */
export function pageTabs(): TabId[] {
  return shown().filter((id) => id !== 'home' && (tabsOn() || id !== 'pictures'));
}

/** This page is one of the bar's tabs in this build (then it has no back key and shows the bar) */
export function isTab(id: TabId): boolean {
  return tabsOn() && shown().includes(id);
}

function shown(): TabId[] {
  const want = (App.config.home.tabs as TabId[]).filter((id) => KNOWN.includes(id));
  return want.filter((id) => {
    if (id === 'store') return storeOpen();
    if (id === 'rank') return App.config.home.rank.source === 'demo' || App.platform.hasCapability('leaderboard');
    if (id === 'collect') return App.featureOpen('album');
    return true;
  });
}

/** 进了一个有栏的页面：画栏，选中这一页 */
export function showTabs(id: TabId): void {
  if (!tabsOn()) {
    current = null;
    if (bar?.isValid) bar.active = false;
    return;
  }
  current = id;
  draw();
}

/** 离开有栏的页面：收起（下一页有栏的话它的 show 会再画） */
export function hideTabs(id: TabId): void {
  if (current !== id) return;
  current = null;
  if (bar?.isValid) bar.active = false;
}

/** 存档、价钱变了：红点重看；页签多了少了整条重画 */
export function refreshTabs(): void {
  if (!current) return;
  if (shown().join(',') !== drawn || !bar?.isValid) draw();
  else void updateDots();
}

function draw(): void {
  bar?.destroy();
  dots = new Map();
  const ids = shown();
  drawn = ids.join(',');
  const top = barTop();
  const n = box('tabs', ui.bars, Screen.W, Screen.H);
  bar = n;
  if (candy()) {
    drawCandy(n, ids, top);
    void updateDots();
    return;
  }
  const BAR_H = GLASS_BAR_H;
  // 底：从屏幕最下沿到栏的上沿；挡住点按，点在栏的空处不漏到下面的列表
  const h = top + Screen.H / 2;
  const base = tint(n, Screen.W + 4, h, BASE, 'base');
  at(base, 0, top - h / 2);
  blockInput(base);
  at(tint(n, Screen.W + 4, 2, EDGE, 'edge'), 0, top);
  const w = Screen.innerW / ids.length;
  const cy = top - BAR_H / 2;
  ids.forEach((id, i) => {
    const x = Screen.left + w * (i + 0.5);
    if (id === current) {
      const sel = slice(n, 'kit/cell_gold', SEL_W, SEL_H, `tab_${id}`);
      at(sel, x, top + SEL_UP - SEL_H / 2);
      // Icon only, no name (owner 2026-12-10: the page it opens shows its title)
      at(img(sel, TAB_ICON[id], SEL_ICON, SEL_ICON, 'icon'), 0, 0);
      fx.popIn(sel, 0, 0.22);
      // Tapping the tab you are on: same sound and buzz, no page change (owner 2026-12-10: every tab tap gets feedback)
      onTap(sel, () => buzz('light'), { press: 0.95, sound: TAB_SOUND });
      return;
    }
    const slot = box(`tab_${id}`, n, w, BAR_H);
    at(slot, x, cy);
    const icon = img(slot, TAB_ICON[id], ICON_S, ICON_S, 'icon');
    onTap(
      slot,
      () => {
        buzz('light');
        go(id);
      },
      { press: 0.9, sound: TAB_SOUND },
    );
    const dot = redDot(icon, ICON_S / 2 - 8, ICON_S / 2 - 8, 28);
    dot.active = false;
    dots.set(id, dot);
  });
  void updateDots();
}

/** Candy bar (owner 2026-12-12): blue band from the screen bottom up to `top`, cream line on top; selected = raised tile */
function drawCandy(n: Node, ids: TabId[], top: number): void {
  const h = top + Screen.H / 2;
  const base = img(n, 'skin/c_tabbar', Screen.W + 4, h, 'base');
  at(base, 0, top - h / 2);
  blockInput(base);
  const w = Math.min(C_PITCH, Screen.innerW / ids.length);
  const bottom = -Screen.H / 2;
  const bandBottom = Math.max(bottom, Screen.bottom - sink());
  ids.forEach((id, i) => {
    const x = (i - (ids.length - 1) / 2) * w;
    if (id === current) {
      const selH = top + C_SEL_UP - bottom;
      const sel = img(n, 'skin/c_tab_sel', C_SEL_W, selH, `tab_${id}`);
      at(sel, x, bottom + selH / 2);
      const icon = img(sel, TAB_ICON[id], C_SEL_ICON, C_SEL_ICON, 'icon');
      // big icon poking over the band's top, its name under it in the band (as in the reference)
      const y0 = bandBottom - (bottom + selH / 2);
      at(icon, 0, y0 + C_SEL_ICON_Y);
      const l = text(sel, tr(TAB_NAME[id]), C_NAME, { sharp: 2 });
      fit(l, C_SEL_W - 24, C_NAME * 2, 40);
      at(l.node, 0, y0 + C_NAME_Y);
      fx.popIn(sel, 0, 0.22);
      onTap(sel, () => buzz('light'), { press: 0.97, sound: TAB_SOUND });
      return;
    }
    const slot = box(`tab_${id}`, n, w, C_BAR_H);
    at(slot, x, bandBottom + C_BAR_H / 2);
    const icon = img(slot, TAB_ICON[id], C_ICON, C_ICON, 'icon');
    at(icon, 0, C_ICON_Y - C_BAR_H / 2);
    onTap(
      slot,
      () => {
        buzz('light');
        go(id);
      },
      { press: 0.9, sound: TAB_SOUND },
    );
    const dot = redDot(icon, C_ICON / 2 - 8, C_ICON / 2 - 8, 28);
    dot.active = false;
    dots.set(id, dot);
  });
}

/** 红点：不在主页时，礼包、集市有东西可领就亮「主页」（排行榜没到关也不变灰、不上锁） */
async function updateDots(): Promise<void> {
  for (const [id, dot] of dots) {
    if (!dot.isValid) continue;
    if (id === 'home')
      dot.active =
        App.config.home.side.some((s) => (s === 'gift' || s === 'market') && sideState(s).dot) ||
        (App.config.home.side.includes('achievements') && Achievements.claimable(App.save.data, App.config.home.achievements) > 0);
    else if (id === 'pictures') dot.active = Pictures.unclaimed(App.save.data, App.config.home.pictures) > 0;
  }
}

function go(id: TabId): void {
  if (id === current) return;
  // 没到关的页签（排行榜）也照样打开，到了页面里再说还差几关
  ui.go(TAB_PAGE[id]);
}
