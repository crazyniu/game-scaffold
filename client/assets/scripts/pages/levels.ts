// Level select, part one: the chapter list (docs/09 §7, spec docs/ux/img/levels-chapters.jpg; owner 2026-12-18, from
// Travel Goods Sort and Tile Cove, replaced Animal Out's pasture path). One card per chapter of 50 levels: the chapter's
// picture in a thin rim, a dark navy band across its bottom third with the name, the level range and the progress.
// A card opens the chapter page (pages/chapter.ts). No coin pill here, so the title sits centred (owner 2026-12-18).
import { Mask, Node, Sprite } from 'cc';
import { App } from '../services/app';
import { buzz, sfx } from '../services/audio';
import { ChapterView, chapterBg, chapterDone, chapterList, chapterName, chapterOf, chapterState } from '../ui/chapters';
import * as fx from '../ui/fx';
import { pageBg } from '../ui/glass';
import { tr } from '../ui/i18n';
import { at, box, fit, hex, img, lazyImg, onTap, progressBar, slice, text, tint } from '../ui/kit';
import { Screen } from '../ui/screen';
import { Scroller } from '../ui/scroll';
import { PAGE_BOTTOM, Page, enterStagger, headBottom, pageHead, pageScroller, ui } from '../ui/shell';

/** Card width and height, the rim (the current chapter's is gold and thicker), the band's share of the card, the gap */
const CARD_W = 702;
const CARD_H = 260;
const RIM = 6;
const RIM_NOW = 9;
const BAND = 0.4;
const GAP = 22;
/** The pictures are portrait (bg/chapter_<n>, 1024 x 1536): a card shows a strip across their middle */
const PIC_RATIO = 1.5;
export const BAND_INK = hex('#14233A', 205);
export const RIM_INK = hex('#FFFFFF');
export const RIM_NOW_INK = hex('#F6B62A');
export const MIST = hex('#9FD0FF');
export const DONE_INK = hex('#7BE36B');
/** A locked chapter's picture is darkened towards navy (not greyed: the spec keeps its colour) */
const LOCKED_PIC = hex('#66789A');

/** The chapter's picture cropped to w x h inside a rim, the navy band across its bottom; returns the band's centre y */
export function chapterPicture(parent: Node, c: ChapterView, w: number, h: number, rim: number, rimInk: ReturnType<typeof hex>, dim: boolean): number {
  const frame = slice(parent, 'skin/f_inset', w + rim * 2, h + rim * 2, 'rim');
  (frame.getComponentInChildren(Sprite) as Sprite).color = rimInk;
  const clip = box('clip', parent, w, h);
  clip.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
  const pic = lazyImg(clip, chapterBg(c), w, Math.round(w * PIC_RATIO));
  if (dim) {
    const s = pic.getComponent(Sprite);
    if (s) s.color = LOCKED_PIC;
  }
  const band = Math.round(h * BAND);
  const y = -h / 2 + band / 2;
  at(tint(clip, w, band, BAND_INK, 'band'), 0, y);
  return y;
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

  build(root: Node): void {
    this.root = root;
    pageBg(root);
    const head = box('head', root);
    pageHead(head, tr('H_FEAT_LEVELS'), { plate: false });
    this.list = pageScroller(root, Screen.innerW, [head], headBottom() - 6).list;
  }

  override show(): void {
    this.draw(true);
  }

  override hide(): void {
    this.list.stop();
  }

  /** Save changed (cloud save swapped in, test mode): redraw, keep the scroll position */
  override refresh(): void {
    if (this.root?.isValid) this.draw(false);
  }

  /** No ad entries here */
  override adsChanged(): void {}

  private draw(enter: boolean): void {
    const keep = this.list.offsetNow;
    const content = this.list.content;
    content.destroyAllChildren();
    const chapters = chapterList();
    const cardH = CARD_H + RIM_NOW * 2;
    const step = cardH + GAP;
    const cards = chapters.map((c, i) => at(this.card(content, c), 0, -GAP - cardH / 2 - i * step));
    this.list.setContentHeight(GAP + chapters.length * step + Screen.safeBottom + PAGE_BOTTOM);
    if (enter) {
      // the current chapter's card just under the title
      const now = chapterOf(App.save.data.level);
      const at = Math.max(0, chapters.findIndex((c) => c.index === now?.index));
      this.list.scrollTo(at * step);
      enterStagger(cards, 0.05);
    } else {
      this.list.scrollTo(keep);
    }
  }

  private card(parent: Node, c: ChapterView): Node {
    const state = chapterState(c);
    const now = state === 'current';
    const card = box('chapter' + c.id, parent, CARD_W, CARD_H);
    const w = CARD_W - RIM_NOW * 2;
    const h = CARD_H;
    const bandY = chapterPicture(card, c, w, h, now ? RIM_NOW : RIM, now ? RIM_NOW_INK : RIM_INK, state === 'locked');
    const left = -w / 2 + 28;
    const right = w / 2 - 28;
    const name = text(card, chapterName(c), 40, { align: 'left', outline: null, shadow: false });
    fit(name, 400, 40, 26);
    at(name.node, left, bandY + 20);
    const range = text(card, tr('LV_RANGE', c.from, c.to), 28, { align: 'left', color: MIST, outline: null, shadow: false });
    at(range.node, left, bandY - 24);
    const all = c.to - c.from + 1;
    if (state === 'done') {
      const n = text(card, `${all}/${all}`, 36, { align: 'right', color: DONE_INK, outline: null, shadow: false });
      at(n.node, right - 52, bandY);
      const check = img(card, 'kit/ic_check', 40, 40, 'done');
      (check.getComponent(Sprite) as Sprite).color = DONE_INK;
      at(check, right - 20, bandY);
    } else if (state === 'locked') {
      at(img(card, 'kit/ic_lock', 44, 44, 'lock'), right - 110, bandY + 22);
      const when = text(card, tr('LV_UNLOCK_AT', c.from), 26, { align: 'right', outline: null, shadow: false });
      fit(when, 260, 26, 18);
      at(when.node, right, bandY - 22);
    } else {
      const n = chapterDone(c);
      const count = text(card, `${n}/${all}`, 34, { align: 'right', outline: null, shadow: false });
      at(count.node, right, bandY + 18);
      const bar = progressBar(card, 180, 18, 'yellow');
      bar.set(n / all);
      at(bar.node, right - 90, bandY - 22);
    }
    onTap(
      card,
      () => {
        if (state === 'locked') {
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
