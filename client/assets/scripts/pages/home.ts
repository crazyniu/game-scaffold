// Home, in the layout every game has (docs/09 section 6, owner 2026-12-22: "the layout is fixed, only the theme changes"): coins top left,
// Settings alone top right, named shortcuts in two columns, one big hero in front of a small, simple, sharp place, a low chapter bar that opens
// the level select, and the Play key as the only big strong key. No tab bar, no avatar, no game title.
// Where everything stands: core/meta/uiLayout.ts homeLayout with config/ui_layout.json (checked by tests/uiLayout.test.ts).
// What a game changes: ui/bg/home.jpg, ui/home/hero.png, ui/home/play.png, ui/clay/ic_levels.png (chapter bar), the shortcut icons, words.
// Which shortcuts there are: config/home.json `side` (left) and `pages` (right), at most three each. Not open yet: grey with a padlock
// and "Level N", a tap says how many levels are left; a red dot where something waits.
import { Label, Node, Tween, tween, UITransform } from 'cc';
import { homeLayout, HomeLayout } from '../core/meta/uiLayout';
import * as Flow from '../game/flow';
import * as Honors from '../game/honors';
import { kindTag, levelKind } from '../game/levelKind';
import { App } from '../services/app';
import { nextLevel } from '../services/run';
import { chapterDone, chapterName, chapterOf } from '../ui/chapters';
import * as fx from '../ui/fx';
import { tr } from '../ui/i18n';
import { coinPill, settingsKey } from '../ui/keys';
import { at, Bar, box, Capsule, fit, fmtCoins, img, INK, lazyImg, onTap, progressBar, sizeOf, slice, text } from '../ui/kit';
import { IconKey, iconKey } from '../ui/parts';
import { settingsPopup } from '../ui/popups';
import { storeOpen } from '../ui/store';
import { Screen } from '../ui/screen';
import { enterStagger, Page, ui, watchCoins } from '../ui/shell';
import type { SideId } from '../core/config';
import { arriveHome } from './dailyGift';
import { openSide, sideState } from './side';

/** The left column: the market and the free gifts (pages/side.ts). A new page of the game's own joins here, in pages/side.ts and in home.json `open` */
interface SideDef {
  id: SideId;
  icon: string;
  /** Key of the name in the strings */
  name: string;
}
const SIDE_DEFS: Record<string, SideDef> = {
  gift: { id: 'gift', icon: 'clay/ic_gift', name: 'FREE_GIFT_TITLE' },
  market: { id: 'market', icon: 'clay/ic_market', name: 'MARKET_TITLE' },
};

/** The right column: pages home opens (home.json `pages`). The level select has no shortcut: the chapter bar opens it */
type PageId = 'store';
const PAGE_DEFS: Record<PageId, { icon: string; name: string }> = {
  store: { icon: 'clay/ic_store', name: 'STORE_TITLE' },
};

/** The pages this build has shortcuts for: the store only with purchases */
function homePages(): PageId[] {
  return (App.config.home.pages as PageId[]).filter((id) => id in PAGE_DEFS && (id !== 'store' || storeOpen()));
}

interface SideKey {
  def: SideDef;
  key: IconKey;
}

export class HomePage extends Page {
  private root!: Node;
  private coins!: Capsule;
  private hero!: Node;
  private bar!: { name: Label; count: Label; progress: Bar; room: number };
  /** The Play key in a shell: the shell breathes, the key itself gives way under the finger */
  private play!: Node;
  private playShell!: Node;
  private playLabel!: Label;
  private tag: Node | null = null;
  private keys: SideKey[] = [];
  private pageKeys: { id: PageId; key: IconKey }[] = [];

  build(root: Node): void {
    this.root = root;
    for (const id of App.config.home.side) {
      const def = SIDE_DEFS[id];
      if (def) this.keys.push({ def, key: null as unknown as IconKey });
    }
    const l = this.layout();
    const bgH = Math.max(Screen.H, Screen.W * 1.5) + 40;
    lazyImg(root, 'bg/home', (bgH * 1024) / 1536, bgH);
    this.buildHero(root, l);

    this.coins = coinPill(root, '', storeOpen() ? () => ui.go('store') : undefined);
    watchCoins(this.coins);
    settingsKey(root, () => settingsPopup('home'));

    for (const k of this.keys) k.key = iconKey(root, k.def.icon, tr(k.def.name), () => void openSide(k.def.id), k.def.id);
    this.buildPageKeys();
    this.buildBar(root, l);
    this.buildPlay(root, l);
  }

  /** Where everything stands, from the shortcuts there are */
  private layout(): HomeLayout {
    return homeLayout(App.config.layout, Screen, { left: this.keys.length, right: homePages().length });
  }

  /** The one hero of the game, alone in front. Its picture has the proportions of `hero.k`, the figure stands on its lower edge */
  private buildHero(root: Node, l: HomeLayout): void {
    const h = l.hero;
    // Turns and bobs about a point near its foot
    const pivot = h.h * 0.38;
    this.hero = at(box('hero', root), h.x, h.y - pivot);
    const pic = at(img(this.hero, 'home/hero', h.w, h.h, 'pic'), 0, pivot);
    onTap(pic, () => fx.squash(this.hero, 0.95), { press: 0 });
  }

  /** The store in the right column */
  private buildPageKeys(): void {
    for (const k of this.pageKeys) k.key.node.destroy();
    this.pageKeys = homePages().map((id) => ({ id, key: iconKey(this.root, PAGE_DEFS[id].icon, tr(PAGE_DEFS[id].name), () => ui.go(id), `page_${id}`) }));
  }

  /** The way to the level select: one quiet line. A small map, the chapter's name, cleared / levels, a thin line of progress under them */
  private buildBar(root: Node, l: HomeLayout): void {
    const { w, h } = l.bar;
    const key = at(box('chapter', root, l.barTap.w, l.barTap.h), l.bar.x, l.bar.y);
    const face = slice(key, 'skin/f_chapter_bar', w, h, 'face');
    at(img(face, 'clay/ic_levels', h * 0.72, h * 0.72, 'map'), -w / 2 + 48, 2);
    const left = -w / 2 + 86;
    const right = w / 2 - 58;
    const name = text(face, '', 30, { sharp: 2, align: 'left' });
    at(name.node, left, 11);
    const count = text(face, '', 26, { sharp: 2, align: 'right', color: INK.sub });
    at(count.node, right, 11);
    const progress = progressBar(face, right - left, 9, 'green');
    at(progress.node, (left + right) / 2, -17);
    at(img(face, 'kit/ic_next', 26, 26, 'next'), w / 2 - 34, 2);
    onTap(key, () => ui.go('levels'), { press: 0.97 });
    this.bar = { name, count, progress, room: right - left };
  }

  /**
   * Play: an object of the game's world with the level number (ui/home/play.png, 600 wide; whatever rises above the key's 148 goes up from
   * there). The number and the triangle are set here, for every language
   */
  private buildPlay(root: Node, l: HomeLayout): void {
    const { w, h, x, y } = l.play;
    const shell = (this.playShell = at(box('play', root), x, y));
    const b = (this.play = box('button', shell, w, h));
    const pic = img(b, 'home/play', w, undefined, 'pic');
    at(pic, 0, Math.max(0, (sizeOf(pic).h - h) / 2));
    at(img(b, 'kit/ic_play', h * 0.5, h * 0.5, 'tri'), w / 2 - 82, h * 0.05);
    this.playLabel = text(b, '', App.config.layout.play.font, { sharp: 2, color: INK.cream, outline: null, shadow: false });
    at(this.playLabel.node, -24, h * 0.05);
    onTap(b, () => Flow.startLevel(nextLevel()), { press: 0.96 });
  }

  override show(): void {
    // 测试模式的试玩、代打用的是临时存档：回到主页就换回真存档（services/save.ts）
    App.save.leaveSandbox();
    App.flags.autoplay = false;
    if (this.pageKeys.map((k) => k.id).join() !== homePages().join()) this.buildPageKeys();
    this.refresh();
    // 新玩家打开直接进关是 Boot 的 direct()（game_ui.json 的 directStart）；这里不再跳，不然从第 1 关点「主页」又被弹回关里
    this.idle(true);
    enterStagger([...this.keys.map((k) => k.key.node), ...this.pageKeys.map((k) => k.key.node), this.playShell], 0.05);
    fx.delay(this.node, 0.5, () => {
      if (!this.node.active) return;
      Tween.stopAllByTarget(this.playShell);
      this.playShell.setScale(1, 1, 1);
      fx.breathe(this.playShell, 0.02, 1.4);
    });
    // 上次没交上的分数、成就补交一遍（一次启动只做一回）
    Honors.sync();
    // The daily gift, if it has not popped in this launch yet (pages/dailyGift.ts)
    void arriveHome(() => this.refresh());
  }

  override hide(): void {
    this.idle(false);
  }

  /** The hero rocks a little about its foot */
  private idle(on: boolean): void {
    Tween.stopAllByTarget(this.hero);
    this.hero.angle = 0;
    if (!on) return;
    tween(this.hero)
      .repeatForever(tween(this.hero).to(1.7, { angle: 1.6 }, { easing: 'sineInOut' }).to(1.7, { angle: -1.6 }, { easing: 'sineInOut' }))
      .start();
  }

  override refresh(): void {
    if (!this.root?.isValid) return;
    const lvl = nextLevel();
    this.coins.set(fmtCoins(App.save.data.coins));
    const { w, h, font } = App.config.layout.play;
    this.playLabel.string = tr('UI_LEVEL', lvl);
    fit(this.playLabel, w - 236, font * 2, 60);
    // Hard and super-hard levels: a small tag of their colour on the key's upper right corner
    this.tag?.destroy();
    this.tag = null;
    const kind = levelKind(lvl);
    if (kind !== 'normal') {
      const t = (this.tag = kindTag(this.play, kind, 44, 'tag'));
      at(t, w / 2 - 30 - (t.getComponent(UITransform) as UITransform).width / 2, h / 2 - 6);
    }
    this.drawChapter();
    for (const k of this.keys) {
      const st = sideState(k.def.id);
      k.key.setOpen(st.open, tr('H_ENTRY_LOCKED', st.at));
      k.key.dot.active = st.dot;
    }
    this.layoutKeys();
  }

  private drawChapter(): void {
    const c = chapterOf(App.save.data.level);
    const { name, count, progress, room } = this.bar;
    if (!c) return;
    const all = c.to - c.from + 1;
    const done = chapterDone(c);
    count.string = `${done}/${all}`;
    name.string = chapterName(c);
    fit(name, room - 100, 60, 40);
    progress.set(done / all);
  }

  /** Both columns on the same rows (homeLayout); names stay on the screen */
  private layoutKeys(): void {
    const l = this.layout();
    const edge: [number, number] = [Screen.left + 6, Screen.right - 6];
    this.keys.forEach((k, i) => k.key.place(l.left[i].x, l.left[i].y, edge));
    this.pageKeys.forEach((k, i) => k.key.place(l.right[i].x, l.right[i].y, edge));
  }
}
