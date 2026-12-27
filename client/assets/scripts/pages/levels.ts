// Level select, part one: the chapter list (docs/09 section 7, layout of Ship Jam, Car Jam and Animal Out, owner 2026-12-22). One cream card
// per chapter: its picture on top, under it the name, the levels and how far the player is; the current chapter in a coloured frame,
// chapters not reached yet dark. A card opens the chapter's page (pages/chapter.ts). Opened by the chapter bar on home. No coin pill
// here, so the title sits centred (owner 2026-12-18). Only the cards near the screen exist: each holds a picture.
// Sizes: config/ui_layout.json `levels`.
import { Mask, Node, Sprite } from 'cc';
import { App } from '../services/app';
import { buzz, sfx } from '../services/audio';
import { ChapterView, chapterBg, chapterDone, chapterList, chapterName, chapterOf, chapterState } from '../ui/chapters';
import * as fx from '../ui/fx';
import { BOARD, boardPanel, contentW, pageBg, roundTopPic } from '../ui/parts';
import { tr } from '../ui/i18n';
import { at, box, fit, hex, img, INK, lazyImg, onTap, progressBar, text } from '../ui/kit';
import { Screen } from '../ui/screen';
import type { Scroller } from '../ui/scroll';
import { PAGE_BOTTOM, Page, enterStagger, headBottom, pageHead, pageScroller, ui } from '../ui/shell';

/** The pictures are portrait (bg/chapter_<n>, 1024 x 1536, the level's background): a card shows a strip across their middle */
const PIC_RATIO = 1.5;
/** A locked chapter's picture is darkened, not grey */
const DARK_PIC = hex('#66789A');
const PAD_TOP = 10;
/** How many cards beyond the screen's edges are kept */
const SPARE = 1;

/** The strip of a chapter's picture on a board, its upper corners round */
export function chapterPicture(parent: Node, c: ChapterView, w: number, h: number, dark = false): Node {
  return roundTopPic(parent, w, h, dark ? BOARD.dark : BOARD.cream, (n) => {
    const clip = box('clip', n, w, h);
    clip.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
    const pic = lazyImg(clip, chapterBg(c), w, Math.round(w * PIC_RATIO));
    if (dark) (pic.getComponent(Sprite) as Sprite).color = DARK_PIC;
  });
}

/** The one-line toast for a chapter or level not reached yet: how many levels are left */
export function lockedToast(from: number): void {
  sfx('blocked');
  buzz('light');
  ui.toast(tr('LV_UNLOCK_IN', Math.max(1, from - App.save.data.level)));
}

export class LevelsPage extends Page {
  private root!: Node;
  private list!: Scroller;
  private on = false;
  private chapters: ChapterView[] = [];
  private cards = new Map<number, Node>();

  build(root: Node): void {
    this.root = root;
    pageBg(root);
    const head = box('head', root);
    pageHead(head, tr('H_FEAT_LEVELS'), { plate: false });
    this.list = pageScroller(root, Screen.W, [head], headBottom() - 6).list;
  }

  override show(): void {
    this.on = true;
    this.draw(true);
  }

  override hide(): void {
    this.on = false;
    this.list.stop();
  }

  override gone(): void {
    this.clear();
  }

  /** Save changed (cloud save swapped in, test mode), more levels online: redraw, keep the scroll position */
  override refresh(): void {
    if (this.on && this.root?.isValid) this.draw(false);
  }

  /** No ad entries here */
  override adsChanged(): void {}

  private clear(): void {
    this.list.onMove = null;
    this.cards.forEach((n) => n.destroy());
    this.cards.clear();
  }

  private get step(): number {
    const c = App.config.layout.levels;
    return c.card + c.gap;
  }

  private draw(enter: boolean): void {
    const list = this.list;
    const keep = list.offsetNow;
    list.stop();
    this.clear();
    this.chapters = chapterList();
    list.setContentHeight(PAD_TOP + this.chapters.length * this.step + Screen.safeBottom + PAGE_BOTTOM);
    list.onMove = (offset) => this.sync(offset);
    // Opens with the chapter just finished under the title and the current one below it
    const now = chapterOf(App.save.data.level);
    const i = Math.max(0, this.chapters.findIndex((c) => c.index === now?.index) - 1);
    list.scrollTo(enter ? i * this.step : keep);
    this.sync(list.offsetNow);
    if (!enter) return;
    const order: number[] = [];
    this.cards.forEach((_n, k) => order.push(k));
    enterStagger(order.sort((a, b) => a - b).map((k) => this.cards.get(k) as Node), 0.05);
  }

  /** Builds the cards that came near the screen, drops the ones that left it */
  private sync(offset: number): void {
    const step = this.step;
    const first = Math.max(0, Math.floor((offset - PAD_TOP) / step) - SPARE);
    const last = Math.min(this.chapters.length - 1, Math.floor((offset + this.list.h - PAD_TOP) / step) + SPARE);
    const gone: number[] = [];
    this.cards.forEach((n, i) => {
      if (i >= first && i <= last) return;
      n.destroy();
      gone.push(i);
    });
    for (const i of gone) this.cards.delete(i);
    for (let i = first; i <= last; i++) {
      if (!this.cards.has(i)) this.cards.set(i, at(this.card(this.chapters[i]), 0, -PAD_TOP - i * step - step / 2));
    }
  }

  private card(c: ChapterView): Node {
    const k = App.config.layout.levels;
    const state = chapterState(c);
    const locked = state === 'locked';
    const now = state === 'current';
    const w = contentW();
    const card = boardPanel(this.list.content, w, k.card, `chapter${c.id}`, now ? 'now' : locked ? 'dark' : 'plain');
    const inset = now || locked ? k.inFrame : k.inset;
    at(chapterPicture(card, c, w - inset * 2, k.pic, locked), 0, k.card / 2 - inset - k.pic / 2);
    // Middle of the strip under the picture (the card's lower edge has a lip)
    const y = -k.card / 2 + (k.card - inset - k.pic) / 2 + 6;
    const left = -w / 2 + k.side;
    const right = w / 2 - k.side;
    const room = w - k.side * 2 - k.right - 16;
    const name = text(card, chapterName(c), k.name, { align: 'left', sharp: 2 });
    fit(name, room, k.name * 2, 48);
    at(name.node, left, y + 20);
    const range = text(card, tr('LV_RANGE', c.from, c.to), k.range, { align: 'left', sharp: 2, color: locked ? hex('#9FD0FF') : INK.blue });
    fit(range, room, k.range * 2, 40);
    at(range.node, left, y - 22);
    const all = c.to - c.from + 1;
    if (state === 'done') {
      at(text(card, `${all}/${all}`, k.count, { align: 'right', sharp: 2, color: INK.blue }).node, right - 50, y);
      const tick = at(img(card, 'kit/ic_tick', 40, 40, 'done'), right - 20, y);
      (tick.getComponent(Sprite) as Sprite).color = INK.blue;
    } else if (locked) {
      at(img(card, 'kit/ic_padlock', 46, 46, 'lock'), right - k.right / 2, y + 21);
      const when = text(card, tr('LV_UNLOCK_AT', c.from), 26, { sharp: 2 });
      fit(when, k.right, 52, 36);
      at(when.node, right - k.right / 2, y - 24);
    } else {
      const n = chapterDone(c);
      at(text(card, `${n}/${all}`, k.count, { align: 'right', sharp: 2 }).node, right, y + 19);
      const bar = progressBar(card, k.right, 22, 'yellow');
      bar.set(n / all);
      at(bar.node, right - k.right / 2, y - 23);
    }
    onTap(
      card,
      () => {
        if (locked) {
          fx.shake(card, 8);
          lockedToast(c.from);
          return;
        }
        ui.go('chapter', c.index);
      },
      { press: 0.98 },
    );
    return card;
  }
}
