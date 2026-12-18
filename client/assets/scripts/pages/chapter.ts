// Level select, part two: one chapter's levels (docs/09 §7, spec docs/ux/img/levels-chapters.jpg). Under the title a banner
// (the chapter's picture, the level range, the progress) and a dark frosted panel of round level keys in 5 columns scroll
// together. Cleared: green with a check; the next level gold, one size up, breathing; not reached: the dark frosted disc
// with a small lock. A chest on progress-chest levels until cleared; the booster unlocked at a level as a small badge.
// No coin pill here, so the title sits centred (owner 2026-12-18).
import { Node, Tween } from 'cc';
import * as Milestones from '../core/meta/milestones';
import { App } from '../services/app';
import { buzz, sfx } from '../services/audio';
import * as Flow from '../game/flow';
import { ChapterView, chapterDone, chapterList, chapterName } from '../ui/chapters';
import * as fx from '../ui/fx';
import { glassPanel, pageBg } from '../ui/glass';
import { tr } from '../ui/i18n';
import { at, box, fit, hex, img, onTap, opacity, progressBar, text } from '../ui/kit';
import { Screen } from '../ui/screen';
import { Scroller } from '../ui/scroll';
import { PAGE_BOTTOM, Page, enterStagger, headBottom, pageHead, ui } from '../ui/shell';
import { RIM_INK, chapterPicture } from './levels';

const COLS = 5;
const PANEL_W = 702;
/** A key's cell, a key, the current level's key (a size larger), the panel's padding around the keys */
const CELL = 134;
const KEY = 108;
const KEY_NOW = 124;
const PAD = 20;
/** How much of a key's width its number may take: three digits stay inside the disc */
const LABEL_FILL = 0.6;
/** The banner over the grid: picture height, rim, gap to the panel */
const BANNER_H = 190;
const RIM = 6;
const GAP = 20;
const LOCKED_INK = hex('#C9DBF2');
/** Where the current level's row sits when the page opens (share of the list's height from its top) */
const NOW_AT = 0.62;
/** Chest and booster badges on a key's rim */
const BADGE = 46;
const BADGE_AT = 44;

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
    pageHead(v, chapterName(c), { plate: false });
    // everything under the title scrolls: the banner, then the keys
    const top = headBottom() - 6;
    const h = top + Screen.H / 2;
    const list = (this.list = new Scroller(v, Screen.innerW, h));
    at(list.node, 0, top - h / 2);
    const col = list.content;
    const count = c.to - c.from + 1;
    const level = App.save.data.level;
    this.banner(col, c, count);
    const rows = Math.ceil(count / COLS);
    const gridTop = -GAP - BANNER_H - RIM * 2 - GAP;
    const gridH = rows * CELL + PAD * 2;
    const grid = glassPanel(col, PANEL_W, gridH, 'grid');
    at(grid, 0, gridTop - gridH / 2);
    const keys: Node[] = [];
    for (let i = 0; i < count; i++) {
      const n = c.from + i;
      const x = ((i % COLS) - (COLS - 1) / 2) * CELL;
      const y = gridH / 2 - PAD - CELL / 2 - Math.floor(i / COLS) * CELL;
      keys.push(at(this.key(grid, n), x, y));
    }
    list.setContentHeight(-gridTop + gridH + Screen.safeBottom + PAGE_BOTTOM);
    if (enter) {
      // the current level's row a little below the middle (the first rows keep the banner in view);
      // a chapter already won or not begun opens at its top
      const row = level >= c.from && level <= c.to ? Math.floor((level - c.from) / COLS) : 0;
      list.scrollTo(Math.max(0, -gridTop + PAD + row * CELL + CELL / 2 - h * NOW_AT));
      enterStagger(keys, 0.012);
    } else {
      list.scrollTo(keep);
    }
  }

  /** The chapter's picture with its level range and how far the player is */
  private banner(parent: Node, c: ChapterView, count: number): void {
    const w = PANEL_W - RIM * 2;
    const card = at(box('banner', parent, PANEL_W, BANNER_H + RIM * 2), 0, -GAP - BANNER_H / 2 - RIM);
    const bandY = chapterPicture(card, c, w, BANNER_H, RIM, RIM_INK, false);
    const range = text(card, tr('LV_RANGE', c.from, c.to), 34, { align: 'left', outline: null, shadow: false });
    fit(range, 380, 34, 22);
    at(range.node, -w / 2 + 26, bandY);
    const done = chapterDone(c);
    const right = w / 2 - 26 - 90;
    at(text(card, `${done}/${count}`, 30, { color: hex('#FFD44A'), outline: null, shadow: false }).node, right, bandY + 16);
    const bar = progressBar(card, 180, 16, 'yellow');
    bar.set(done / count);
    at(bar.node, right, bandY - 18);
  }

  private key(parent: Node, n: number): Node {
    const level = App.save.data.level;
    // test mode opens unplayed levels too (App.reach): drawn green like cleared ones, without the check
    const state = n === level ? 'current' : n < level ? 'done' : n <= App.reach() ? 'open' : 'locked';
    const now = state === 'current';
    const d = now ? KEY_NOW : KEY;
    const holder = box('lv' + n, parent, CELL - 4, CELL - 4);
    if (now) opacity(img(holder, 'kit/fx_glow', d * 1.7, d * 1.7, 'glow')).opacity = 140;
    const face = now ? 'clay/stop_gold' : state === 'locked' ? 'clay/prop_disc' : 'clay/stop_green';
    const ball = img(holder, face, d, d, 'ball');
    const size = now ? 54 : state === 'locked' ? 38 : 46;
    const label = text(ball, String(n), size, state === 'locked' ? { color: LOCKED_INK, outline: hex('#0E2236') } : {});
    // three digits stay inside the disc
    fit(label, Math.round(d * LABEL_FILL), size, 22);
    at(label.node, 0, state === 'done' || state === 'locked' ? 12 : 3);
    if (state === 'done') at(img(ball, 'kit/ic_check', 30, 30, 'check'), 0, -27);
    if (state === 'locked') at(img(ball, 'kit/ic_lock', 26, 26, 'lock'), 0, -24);
    if (now) fx.breathe(ball, 0.04, 1.3);
    const booster = boosterAt(n);
    if (booster) at(img(holder, `icon/skill_${booster}`, BADGE, BADGE, 'booster'), BADGE_AT, BADGE_AT);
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
