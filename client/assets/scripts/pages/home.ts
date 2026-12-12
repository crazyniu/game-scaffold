// 主页（docs/09 第 6 节；版式从 Animal Out 搬来，2026-12-10 起是底座的默认版式）：
// 左上头像键（进个人资料页）、它右边金币条（点了进商城），右上设置键；金币条下面居中一条进度拼图（当前那幅的小图和「n/20」，点了进图册，scaffold #28）；
// 左边一列磨砂圆入口键（config/home.json 的 side：礼包、集市，底座的每日挑战、转盘、任务也能放）；
// 中间是展示区（每个游戏自己的画面，game/homeShow.ts；Animal Out 是背景图里的牛棚和趴在栅栏上的动物）；
// 下面写着关号的绿色开始键（呼吸），最底下是页签栏（pages/tabs.ts：商城 · 收藏 · 主页 · 选关 · 排行榜）。
// Simple layout (`layout: "simple"` in home.json, scaffold #30): no tab bar; the tab pages are frosted keys in a right column under settings.
// 不放游戏名的标题图；入口键不写名字，没开的图标变灰、右下一把小锁，点了提示还差几关；有东西可领的右上一个红点。
// 部件是底座的（ui/kit.ts、ui/glass.ts）；设置是底座的设置弹窗（测试包里连点标题开测试模式）。文字一律现场画（多语言）。
import { Node, Sprite, Tween, UITransform } from 'cc';
import * as Achievements from '../core/meta/achievements';
import * as Album from '../core/meta/album';
import * as Avatar from '../core/meta/avatar';
import * as DailyChallenge from '../core/meta/dailyChallenge';
import * as Features from '../core/meta/features';
import * as Tasks from '../core/meta/tasks';
import * as Wheel from '../core/meta/wheel';
import * as Flow from '../game/flow';
import { HomeShow } from '../game/homeShow';
import * as Honors from '../game/honors';
import { kindTag, levelKind } from '../game/levelKind';
import { App } from '../services/app';
import { today } from '../services/clock';
import * as fx from '../ui/fx';
import { coinBar, coinBarTopLeft, glassKey } from '../ui/glass';
import { tr } from '../ui/i18n';
import { at, box, Btn, button, candyUi, Capsule, fit, fmtCoins, img, keyButton, lazyImg, redDot, sizeOf, text } from '../ui/kit';
import { openPopup } from '../ui/popup';
import { settingsPopup, storeOpen } from '../ui/popups';
import { Screen } from '../ui/screen';
import { enterStagger, Page, ui, watchCoins } from '../ui/shell';
import { homeStrip, revealOnHome } from './pictures';
import { arriveHome, gateOpen, openSide, sideState, SideId } from './side';
import { barTop, hideTabs, pageTabs, refreshTabs, showTabs, TAB_ICON, TAB_PAGE, TabId, tabsOn } from './tabs';

/** 头像键多大（设置键是 76 的蓝圆键，头像键是磨砂圆键、大一点） */
const FACE_KEY = 88;
/** 入口键的直径、上下两个键中心隔多远、最上面那个键的中心比屏幕顶（安全区下沿）低多少 */
const SIDE = 124;
const SIDE_STEP = 150;
const SIDE_TOP = 210;
/** 入口键最下面一个离开始键至少这么远（矮屏上键距跟着收一点） */
const SIDE_CLEAR = 24;
/** 开始键多宽多高、中心最少比页签栏的上沿高多少（让开探出栏的金色格子）、字号（主题 1） */
const GLASS_PLAY = { w: 460, h: 132, above: 140, font: 60 };
/**
 * Theme 2 Play button from the reference's own layout ("PlayButton" 350x150, its centre 260 above the bottom of a 720-wide
 * canvas whose bar is 150 tall, so 110 above the bar; x750/720); the words "Level 1" there are cap 45 -> our font 70
 */
const CANDY_PLAY = { w: 365, h: 156, above: 115, font: 70 };
const play = (): typeof GLASS_PLAY => (candyUi() ? CANDY_PLAY : GLASS_PLAY);
/** Progress picture strip (pages/pictures.ts, scaffold #28; replaced the milestone bar): how far below the coin bar row, how tall */
const PRIZE_DY = 92;
const PRIZE_H = 90;

/** 头像键的中心 x：和下面那列入口键对齐 */
function faceX(): number {
  return Screen.left + 24 + SIDE / 2;
}

/** 左边一列能放的入口：礼包、集市（pages/side.ts）；底座的每日挑战、转盘、任务（按关开放，core/meta/features.ts） */
interface SideDef {
  id: string;
  icon: string;
  /** 名字的文案键（解锁动画上用；键上不写名字） */
  name: string;
}
const SIDE_DEFS: Record<string, SideDef> = {
  gift: { id: 'gift', icon: 'clay/ic_gift', name: 'FREE_GIFT_TITLE' },
  market: { id: 'market', icon: 'clay/ic_market', name: 'MARKET_TITLE' },
  daily: { id: 'daily', icon: 'icon/entry_daily', name: 'UI_TAB_DAILY' },
  wheel: { id: 'wheel', icon: 'icon/entry_wheel', name: 'H_FEAT_WHEEL' },
  tasks: { id: 'tasks', icon: 'icon/tab_tasks', name: 'UI_TAB_TASKS' },
  achievements: { id: 'achievements', icon: 'icon/task_win', name: 'ACH_TITLE' },
  rank: { id: 'rank', icon: 'clay/ic_rank', name: 'RANK_TITLE' },
};
const OWN_SIDE = ['gift', 'market'];
/**
 * Keys that stay hidden (not greyed with a lock) until their level in home.json `open` (owner 2026-12-12: leaderboard and
 * achievements join late in the game; the code is there from the start, the keys only appear once open)
 */
const HIDDEN_UNTIL_OPEN = ['rank', 'achievements'];

interface SideKey {
  def: SideDef;
  node: Node;
  glyph: Node;
  lock: Node;
  dot: Node;
}

export class HomePage extends Page {
  private root!: Node;
  private coins!: Capsule;
  private play!: Btn;
  /** 开始键的壳（呼吸放在壳上，按钮自己按下时要缩放，两样动画不能抢同一个节点） */
  private playShell!: Node;
  private tag: Node | null = null;
  private prize!: { node: Node; refresh: () => void };
  private face: Node | null = null;
  private hudY = 0;
  private keys: SideKey[] = [];
  /** Simple layout (no tab bar, `layout` in home.json): the tab pages' keys, right column under the settings key */
  private pageKeys: { id: TabId; node: Node }[] = [];
  private showcase = new HomeShow();

  build(root: Node): void {
    this.root = root;
    const bgH = Math.max(Screen.H, Screen.W * 1.5) + 40;
    lazyImg(root, 'bg/home', (bgH * 1024) / 1536, bgH);

    const hudY = Screen.top - 64 + Screen.lift;
    this.hudY = hudY;
    this.coins = coinBar(root, '', storeOpen() ? () => ui.go('store') : undefined);
    // with the avatar key (home.json avatarKey) the coin bar sits right of it; without, at the top left like every page
    if (App.config.home.avatarKey) at(this.coins.node, faceX() + FACE_KEY / 2 + 14 + sizeOf(this.coins.node).w / 2, hudY);
    else coinBarTopLeft(this.coins);
    watchCoins(this.coins);
    at(keyButton(root, 'blue', 'kit/ic_gear', 76, () => settingsPopup('home')), Screen.right - 58, hudY);

    // Progress picture strip: the current picture's thumbnail with its covered pieces and a bar "n/20"; tap opens the gallery
    this.prize = homeStrip(root);
    at(this.prize.node, 0, hudY - PRIZE_DY);

    // 开始键：栅栏（展示区下沿）和页签栏中间；键上直接写关号
    const shell = box('play', root);
    this.playShell = shell;
    at(shell, 0, candyUi() ? barTop() + play().above : Math.max(barTop() + play().above, Screen.bottom + Screen.H * 0.27));
    this.play = button(shell, { color: 'green', w: play().w, h: play().h, label: tr('UI_LEVEL', 1), fontSize: play().font, onTap: () => Flow.startLevel(App.save.data.level) });

    // 展示区：进度条下面到开始键上面
    const top = hudY - PRIZE_DY - PRIZE_H / 2 - 10;
    const bottom = shell.position.y + play().h / 2 + 20;
    this.showcase.build(root, { top, bottom, k: Math.max(0.84, Math.min(1.22, (top - bottom) / 732)) });

    for (const id of App.config.home.side) {
      const def = SIDE_DEFS[id];
      if (!def || (!OWN_SIDE.includes(id) && !HIDDEN_UNTIL_OPEN.includes(id) && App.featureOff(id))) continue;
      const b = glassKey(root, def.icon, SIDE, () => this.tapSide(def), id);
      const lock = img(b, 'kit/ic_lock', 46, 46, 'lock');
      at(lock, SIDE / 2 - 18, -SIDE / 2 + 22);
      const dot = redDot(b, SIDE / 2 - 10, SIDE / 2 - 10, 28);
      this.keys.push({ def, node: b, glyph: b.getChildByName('icon') as Node, lock, dot });
    }
    if (!tabsOn()) this.buildPageKeys();
  }

  /** Simple layout: shop, collection, level select, leaderboard as keys in the right column (same frosted keys as the left one) */
  private buildPageKeys(): void {
    for (const k of this.pageKeys) k.node.destroy();
    this.pageKeys = pageTabs().map((id) => ({ id, node: glassKey(this.root, TAB_ICON[id], SIDE, () => ui.go(TAB_PAGE[id]), `page_${id}`) }));
  }

  override show(): void {
    // 测试模式的试玩、代打用的是临时存档：回到主页就换回真存档（services/save.ts）
    App.save.leaveSandbox();
    App.flags.autoplay = false;
    showTabs('home');
    this.refresh();
    // 新玩家打开直接进关是 Boot 的 direct()（game_ui.json 的 directStart）；这里不再跳，不然从第 1 关点「主页」又被弹回关里
    this.showcase.show();
    if (!tabsOn() && this.pageKeys.map((k) => k.id).join() !== pageTabs().join()) this.buildPageKeys();
    enterStagger([...this.keys.filter((k) => k.node.active).map((k) => k.node), ...this.pageKeys.map((k) => k.node), this.playShell], 0.05);
    fx.delay(this.node, 0.5, () => {
      if (!this.node.active) return;
      Tween.stopAllByTarget(this.playShell);
      this.playShell.setScale(1, 1, 1);
      fx.breathe(this.playShell, 0.04, 1.4);
    });
    // 上次没交上的分数、成就补交一遍（一次启动只做一回）
    Honors.sync();
    // Newly opened keys play their unlock animation first; otherwise pop the daily gift if unclaimed (pages/side.ts)
    const fresh = Flow.takeUnlocks().map((f) => this.keys.find((k) => k.def.id === f)).filter((k): k is SideKey => !!k);
    if (fresh.length) fx.delay(this.node, App.config.ui.unlockGuide.delay, () => this.unlockGuide(fresh));
    else this.arrive();
  }

  override hide(): void {
    this.showcase.hide();
    hideTabs('home');
  }

  override refresh(): void {
    if (!this.root?.isValid) return;
    const lvl = App.save.data.level;
    this.coins.set(fmtCoins(App.save.data.coins));
    this.play.setLabel(tr('UI_LEVEL', lvl));
    // 难关、超难关：开始键右上角压一块同色小牌子
    this.tag?.destroy();
    this.tag = null;
    const kind = levelKind(lvl);
    if (kind !== 'normal') {
      const t = (this.tag = kindTag(this.play.node, kind, 44, 'tag'));
      at(t, play().w / 2 - 18 - (t.getComponent(UITransform) as UITransform).width / 2, play().h / 2 - 4);
    }
    this.faceKey();
    this.prize.refresh();
    for (const k of this.keys) {
      const st = this.state(k.def.id);
      k.node.active = st.open || !HIDDEN_UNTIL_OPEN.includes(k.def.id);
      k.lock.active = !st.open;
      // 没开的图标变灰（不调透明：半透明的键上再调透明，底下的背景透上来，发灰发脏）
      (k.glyph.getComponent(Sprite) as Sprite).grayscale = !st.open;
      k.dot.active = st.dot;
    }
    this.layoutKeys();
    refreshTabs();
  }

  /** 入口开没开、红点亮不亮、第几关开 */
  private state(id: string): { open: boolean; dot: boolean; at: number } {
    if (OWN_SIDE.includes(id)) return sideState(id as SideId);
    const s = App.save.data;
    const eco = App.config.eco;
    const day = today();
    // Achievements page (scaffold #26) and leaderboard: open at their home.json `open` level; achievements dot while a reward waits
    if (id === 'achievements' || id === 'rank') {
      const open = gateOpen(id);
      const dot = open && id === 'achievements' && Achievements.claimable(s, App.config.home.achievements) > 0;
      return { open, dot, at: App.config.home.open[id] };
    }
    const open = App.featureOpen(id);
    let dot = false;
    if (open && id === 'wheel') dot = Wheel.spinsLeft(s, eco, day) > 0;
    else if (open && id === 'daily') dot = DailyChallenge.canStartFree(s, day);
    else if (open && id === 'tasks') dot = Tasks.claimable(s, eco, day) > 0 || Album.claimable(s, eco) > 0;
    return { open, dot, at: Features.unlockLevel(eco, id) };
  }

  private tapSide(def: SideDef): void {
    if (OWN_SIDE.includes(def.id)) {
      void openSide(def.id as SideId);
      return;
    }
    const st = this.state(def.id);
    if (st.open) ui.go(def.id);
    else {
      const left = Math.max(1, st.at - App.save.data.level);
      ui.toast(left === 1 ? tr('H_LOCK_LEFT_1') : tr('H_LOCK_LEFT', left));
    }
  }

  /** 左上角的头像键：自己挑的头像（core/meta/avatar.ts），点了进个人资料页 */
  private faceKey(): void {
    this.face?.destroy();
    this.face = null;
    if (!App.config.home.avatarKey) return;
    const k = glassKey(this.root, `avatar/${Avatar.current(App.config.home.avatars, App.save.data)}`, FACE_KEY, () => ui.go('profile'), 'face');
    at(k, faceX(), this.hudY);
    this.face = k;
  }

  /** Home arrival: new picture pieces first (pages/pictures.ts), then the daily gift (pages/side.ts) */
  private arrive(): void {
    const next = (): void => void arriveHome(() => this.refresh());
    if (!revealOnHome(next, () => this.refresh())) next();
  }

  /** 入口键从上往下挨着放；矮屏上最下面一个离开始键不到 SIDE_CLEAR 时，键距收小一点 */
  private layoutKeys(): void {
    const x = Screen.left + 24 + SIDE / 2;
    const top = Screen.top - SIDE_TOP + Screen.lift;
    const floor = this.playShell.position.y + play().h / 2 + SIDE_CLEAR + SIDE / 2;
    const shown = this.keys.filter((k) => k.node.active);
    const n = shown.length;
    const step = n > 1 ? Math.min(SIDE_STEP, (top - floor) / (n - 1)) : SIDE_STEP;
    shown.forEach((k, i) => at(k.node, x, top - i * step));
    const m = this.pageKeys.length;
    const pStep = m > 1 ? Math.min(SIDE_STEP, (top - floor) / (m - 1)) : SIDE_STEP;
    this.pageKeys.forEach((k, i) => at(k.node, Screen.right - 24 - SIDE / 2, top - i * pStep));
  }

  /** 入口到了关刚开放：播一次解锁动画并引导点进去 */
  private unlockGuide(list: SideKey[]): void {
    const [k, ...rest] = list;
    const p = openPopup({ w: 600, h: 560, title: tr('H_UNLOCK_TITLE'), onClose: () => (rest.length ? this.unlockGuide(rest) : this.arrive()) });
    at(img(p.body, k.def.icon, 200, 200, 'icon'), 0, 90);
    fx.rays(p.body, 320).setSiblingIndex(1);
    fx.sparkle(p.body, 0, 90, App.config.ui.unlockGuide.sparks, 200);
    const l = text(p.body, tr('H_UNLOCK_LINE', tr(k.def.name)), 40);
    fit(l, 520, 40, 26);
    at(l.node, 0, -60);
    const go = button(p.body, {
      color: 'green',
      w: 360,
      h: 100,
      label: tr('H_GO_LOOK'),
      onTap: () => {
        p.close();
        this.tapSide(k.def);
      },
    });
    at(go.node, 0, -180);
    fx.breathe(k.node, 0.08, 0.8);
  }
}
