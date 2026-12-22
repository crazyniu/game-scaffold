// Level select, part two: one chapter's levels (docs/09 section 7, layout of Ship Jam, Car Jam and Animal Out, owner 2026-12-22). Under the
// title a card (the chapter's picture, its levels, the progress) and a cream board of round level keys, 5 in a row, scroll together.
// Cleared: green with a tick; the next level: orange, a size larger, breathing; not reached: pale with a padlock. A flame on hard
// levels, a chest on progress-chest levels until cleared, the booster a level opens as a small badge. Any level reached can be played
// again. No coin pill here, so the title sits centred (owner 2026-12-18). Sizes: config/ui_layout.json `levels`.
import { Node, Sprite, Tween } from 'cc';
import * as Milestones from '../core/meta/milestones';
import { App } from '../services/app';
import { buzz, sfx } from '../services/audio';
import * as Flow from '../game/flow';
import { levelKind } from '../game/levelKind';
import { ChapterView, chapterDone, chapterList, chapterName } from '../ui/chapters';
import * as fx from '../ui/fx';
import { boardPanel, contentW, pageBg } from '../ui/parts';
import { tr } from '../ui/i18n';
import { at, box, fit, img, INK, onTap, progressBar, text } from '../ui/kit';
import { Screen } from '../ui/screen';
import type { Scroller } from '../ui/scroll';
import { PAGE_BOTTOM, Page, enterStagger, headBottom, pageHead, pageScroller, ui } from '../ui/shell';
import { chapterPicture } from './levels';

const PAD_TOP = 10;
const GAP = 18;
/** Room for the number inside a key (share of the key): four digits stay off the rim */
const LABEL_W = 0.72;
/**
 * The page opens at its top while the next level's row is above this share of the list's height; further down, the row stands there
 */
const NOW_AT = 0.75;
/** Flame, chest and booster on a key's rim */
const BADGE = 44;
const BADGE_AT = 42;

/** Booster unlocked at level n (economy.json `features`, `skill_<id>`), or null */
function boosterAt(n: number): string | null {
  for (const [f, lv] of Object.entries(App.config.eco.features)) if (lv === n && f.startsWith('skill_')) return f.slice(6);
  return null;
}

export class ChapterPage extends Page {
  private root!: Node;
  private view: Node | null = null;
  private list: Scroller | null = null;
  private chapter = 0;

  build(root: Node): void {
    this.root = root;
    pageBg(root);
  }

  override show(arg?: unknown): void {
    if (typeof arg === 'number') this.chapter = arg;
    this.draw(true);
  }

  override hide(): void {
    this.list?.stop();
  }

  override refresh(): void {
    if (this.root?.isValid) this.draw(false);
  }

  /** No ad entries here */
  override adsChanged(): void {}

  private draw(enter: boolean): void {
    const all = chapterList();
    const c = all.find((v) => v.index === this.chapter) ?? all[0];
    if (!c) return;
    const keep = this.list?.offsetNow ?? 0;
    this.list?.stop();
    this.view?.destroy();
    const v = (this.view = box('view', this.root, Screen.W, Screen.H));
    const head = box('head', v);
    pageHead(head, chapterName(c), { plate: false });
    const list = (this.list = pageScroller(v, Screen.W, [head], headBottom() - 6).list);
    const col = list.content;
    const k = App.config.layout.levels;
    const count = c.to - c.from + 1;
    const level = App.save.data.level;
    this.banner(col, c, count);
    const w = contentW();
    const top = -PAD_TOP - k.banner - GAP;
    const h = Math.ceil(count / k.cols) * k.row + k.pad * 2;
    const grid = at(boardPanel(col, w, h, 'grid'), 0, top - h / 2);
    const cell = (w - 36) / k.cols;
    const keys: Node[] = [];
    for (let i = 0; i < count; i++) {
      const x = ((i % k.cols) - (k.cols - 1) / 2) * cell;
      const y = h / 2 - k.pad - k.row / 2 - Math.floor(i / k.cols) * k.row;
      keys.push(at(this.key(grid, c.from + i), x, y));
    }
    list.setContentHeight(-top + h + Screen.safeBottom + PAGE_BOTTOM);
    if (!enter) {
      list.scrollTo(keep);
      return;
    }
    // A chapter already won or not begun opens at its top; so do the first rows, with the banner in view
    const row = level >= c.from && level <= c.to ? Math.floor((level - c.from) / k.cols) : 0;
    list.scrollTo(Math.max(0, -top + k.pad + (row + 0.5) * k.row - list.h * NOW_AT));
    enterStagger(keys, 0.012);
  }

  /** The chapter's picture with its levels and how far the player is */
  private banner(parent: Node, c: ChapterView, count: number): void {
    const k = App.config.layout.levels;
    const w = contentW();
    const card = at(boardPanel(parent, w, k.banner, 'banner'), 0, -PAD_TOP - k.banner / 2);
    at(chapterPicture(card, c, w - k.inset * 2, k.bannerPic), 0, k.banner / 2 - k.inset - k.bannerPic / 2);
    const y = -k.banner / 2 + (k.banner - k.inset - k.bannerPic) / 2 + 3;
    const right = w / 2 - k.side;
    const done = chapterDone(c);
    at(text(card, `${done}/${count}`, k.count, { align: 'right', sharp: 2 }).node, right, y + 22);
    const range = text(card, tr('LV_RANGE', c.from, c.to), k.count, { align: 'left', sharp: 2 });
    fit(range, w - k.side * 2 - 140, k.count * 2, 44);
    at(range.node, -right, y + 22);
    const bar = progressBar(card, right * 2, 26, 'yellow');
    bar.set(done / count);
    at(bar.node, 0, y - 22);
  }

  private key(parent: Node, n: number): Node {
    const k = App.config.layout.levels;
    const level = App.save.data.level;
    // test mode opens unplayed levels too (App.reach): green like cleared ones, without the tick
    const state = n === level ? 'current' : n < level ? 'done' : n <= App.reach() ? 'open' : 'locked';
    const now = state === 'current';
    const locked = state === 'locked';
    const d = now ? k.keyNow : k.key;
    const holder = box('lv' + n, parent, k.key + 10, k.row - 4);
    const ball = img(holder, now ? 'skin/f_node_orange' : locked ? 'skin/f_node_pale' : 'skin/f_node_green', d, d, 'ball');
    const size = now ? 50 : 44;
    const label = text(ball, String(n), size, { sharp: 2 });
    fit(label, d * LABEL_W, size * 2, 44);
    const mark = state === 'done' || locked;
    at(label.node, 0, mark ? 17 : 5);
    if (mark) {
      const sign = at(img(ball, locked ? 'kit/ic_padlock' : 'kit/ic_tick', 32, 32, 'mark'), 0, -22);
      if (locked) (sign.getComponent(Sprite) as Sprite).color = INK.ink;
    }
    if (now) fx.breathe(ball, 0.04, 1.3);
    const kind = levelKind(n);
    const booster = boosterAt(n);
    if (booster) at(img(holder, `icon/skill_${booster}`, BADGE, BADGE, 'booster'), BADGE_AT, BADGE_AT);
    else if (kind !== 'normal') at(img(holder, `icon/kind_${kind}`, BADGE, BADGE, 'kind'), BADGE_AT, BADGE_AT);
    if (Milestones.isMilestone(App.config.eco, n) && state !== 'done') at(img(holder, 'icon/chest', BADGE, BADGE, 'chest'), BADGE_AT, -BADGE_AT);
    onTap(holder, () => this.open(n, ball), { sound: null });
    return holder;
  }

  private open(n: number, ball: Node): void {
    if (n > App.reach()) {
      fx.shake(ball, 8);
      sfx('blocked');
      buzz('light');
      ui.toast(tr('LV_LOCKED'));
      return;
    }
    sfx('tap');
    Tween.stopAllByTarget(ball);
    this.list?.stop();
    Flow.startLevel(n);
  }
}
