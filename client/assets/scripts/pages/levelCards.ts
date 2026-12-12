// Level select as location cards (candy theme; owner 2026-12-12: "the level select is a template too, copy it"). A vertical chain
// of cards joined by a road, the first chapter at the bottom; one card per progress picture (core/meta/pictures.ts, `per` levels
// each): the picture, its name and "Levels a–b". Cleared chapters show the whole picture and a check, the current one its covered
// pieces, a green play key and a flag with the next level number where the road comes in; later ones greyed with a lock.
// Numbers are the peer game's MapWindow / LocationView data (Unity, 720-wide canvas; R converts to our 750), not its pictures.
// Theme 1 keeps the pasture path (pages/levels.ts); Boot picks the page by theme.
import { Color, Graphics, Node } from 'cc';
import * as Pictures from '../core/meta/pictures';
import { App } from '../services/app';
import { sfx } from '../services/audio';
import * as Flow from '../game/flow';
import * as fx from '../ui/fx';
import { coinBar, coinBarTopLeft } from '../ui/glass';
import { tr } from '../ui/i18n';
import { at, box, Capsule, fit, fmtCoins, img, onTap, slice, text, tint } from '../ui/kit';
import { storeOpen } from '../ui/popups';
import { Screen } from '../ui/screen';
import { Scroller } from '../ui/scroll';
import { Page, ui, watchCoins } from '../ui/shell';
import { pictureView } from './pictures';
import { barTop, hideTabs, refreshTabs, showTabs } from './tabs';

const R = 750 / 720;
/** Text size: their font's cap height is 0.743 of the size, ours 0.671 */
const FONT = R * (0.743 / 0.671);

/** LocationView cell 300 x 700, VerticalLayoutGroup spacing 470, padding top 490 / bottom 160 */
const BIG = 700 * R;
const PITCH = (700 + 470) * R;
const PAD_TOP = 490 * R;
const PAD_BOTTOM = 160 * R;
/** Frame ("Ramka") 300 x 470 at scale 1.5 */
const CARD_W = 450 * R;
const CARD_H = 705 * R;
/** Picture 256 wide at +40 in the frame (x 1.5); ours is 4:5, top edge kept where theirs is */
const PIC_W = 384 * R;
const PIC_TOP = (40 + 170) * 1.5 * R;
const PIC_Y = PIC_TOP - (PIC_W * 1.25) / 2;
/** Lock 100 x 120 in the frame (x 1.5), white haze alpha 50 over the picture */
const LOCK = 170 * R;
const HAZE = new Color(255, 255, 255, 50);
/** Title 380 x 50 at -230, colour (72,115,171), size 37.1; range 350 x 70 at -280, (132,73,73), size 36 */
const TITLE_Y = -230 * R;
const TITLE_W = 380 * R;
const TITLE_FONT = Math.round(37.1 * FONT);
const TITLE_INK = new Color(72, 115, 171, 255);
const RANGE_Y = -280 * R;
const RANGE_W = 350 * R;
const RANGE_FONT = Math.round(36 * FONT);
const RANGE_INK = new Color(132, 73, 73, 255);
/** Play / done key 100 at (-258.9, +240) from the cell centre */
const KEY = 100 * R;
const KEY_X = -258.9 * R;
const KEY_Y = 240 * R;
/** Road: 80 wide (56 inner) from +338 to +838 above the cell centre, under the next card */
const ROAD = 80 * R;
const ROAD_IN = 56 * R;
const ROAD_Y0 = 338 * R;
const ROAD_Y1 = 838 * R;
const ROAD_EDGE = new Color(238, 232, 214, 255);
const ROAD_DARK = new Color(78, 84, 98, 255);
const ROAD_DONE = new Color(255, 200, 60, 255);
const DASH = 26 * R;
/**
 * Marker ("car", 112 x 168 at scale 0.7; badge 156 x 104 at +120 with the level, size 59.3, (7,7,7)). The prefab parks it on the
 * cell's bottom edge, the game moves it at run time onto the current card's top edge (where its road leaves); ours sits there
 */
const MARK_H = 168 * 0.7 * R;
const MARK_Y = CARD_H / 2;
const BADGE_W = 156 * 0.7 * R;
const BADGE_H = 104 * 0.7 * R;
const BADGE_X = 120 * 0.7 * R;
const BADGE_FONT = Math.round(59.3 * 0.7 * FONT);
const BADGE_TEXT_W = 100 * 0.7 * R;
const BADGE_INK = new Color(7, 7, 7, 255);
/** Page colour behind the chain */
const SKY = new Color(84, 160, 226, 255);

const cfg = (): Pictures.PicturesConfig => App.config.home.pictures;

/** Name of picture `id`: PIC_<ID>, or "Gallery n" when the game has no name for it */
function pictureName(id: string, n: number): string {
  const key = `PIC_${id.toUpperCase()}`;
  const s = tr(key);
  return s === key ? `${tr('PIC_TITLE')} ${n}` : s;
}

export class LevelCardsPage extends Page {
  private root!: Node;
  private scroller: Scroller | null = null;
  private coins: Capsule | null = null;
  private on = false;

  build(root: Node): void {
    this.root = root;
  }

  override show(): void {
    this.on = true;
    showTabs('levels');
    this.render(true);
  }

  override hide(): void {
    this.on = false;
    hideTabs('levels');
  }

  override refresh(): void {
    refreshTabs();
    if (this.on) this.render(false);
    else this.coins?.set(fmtCoins(App.save.data.coins));
  }

  override adsChanged(): void {}

  /** Room under the first card: their bottom padding plus the tab bar */
  private get padBottom(): number {
    return PAD_BOTTOM + barTop() + Screen.H / 2;
  }

  private render(jump: boolean): void {
    const c = cfg();
    const per = Pictures.per(c);
    const cur = Pictures.current(App.save.data, c);
    const chapters = Math.ceil(Math.max(1, App.config.levelCount) / per);
    const n = Math.max(chapters, cur.index + 1);
    const keep = jump || !this.scroller ? -1 : this.scroller.offsetNow;
    this.scroller?.stop();
    this.root.destroyAllChildren();

    tint(this.root, Screen.W + 4, Screen.H + 4, SKY, 'sky');
    const sc = new Scroller(this.root, Screen.W, Screen.H);
    this.scroller = sc;
    const total = PAD_TOP + n * BIG + (n - 1) * (PITCH - BIG) + this.padBottom;
    sc.setContentHeight(total);
    const roads = box('roads', sc.content);
    const cards = box('cards', sc.content);
    // card i's centre in the content (origin at the top, downwards negative); card 0 at the bottom
    const yOf = (i: number): number => -(total - this.padBottom - BIG / 2 - i * PITCH);
    for (let i = 0; i < n; i++) {
      const y = yOf(i);
      if (i < n - 1) this.road(roads, y, i < cur.index);
      this.card(cards, i, y, cur);
    }
    // the current card a little above the middle (the tab bar covers the bottom)
    const mid = yOf(cur.index) - (barTop() + Screen.H / 2) / 2;
    sc.scrollTo(keep >= 0 ? keep : -mid - Screen.H / 2);

    this.coins = coinBar(this.root, fmtCoins(App.save.data.coins), storeOpen() ? () => ui.go('store') : undefined);
    coinBarTopLeft(this.coins);
    watchCoins(this.coins);
  }

  /** Road from card i up to the next one: light edges, dark middle with a dashed line; gold once the chapter is cleared */
  private road(parent: Node, y: number, done: boolean): void {
    const g = box('road', parent).addComponent(Graphics);
    const y0 = y + ROAD_Y0;
    const len = ROAD_Y1 - ROAD_Y0;
    g.fillColor = ROAD_EDGE;
    g.rect(-ROAD / 2, y0, ROAD, len);
    g.fill();
    g.fillColor = done ? ROAD_DONE : ROAD_DARK;
    g.rect(-ROAD_IN / 2, y0, ROAD_IN, len);
    g.fill();
    if (done) return;
    g.fillColor = ROAD_EDGE;
    for (let v = y0 + DASH / 2; v + DASH < y0 + len; v += DASH * 2) {
      g.rect(-3, v, 6, DASH);
      g.fill();
    }
  }

  private card(parent: Node, i: number, y: number, cur: Pictures.PictureState): void {
    const c = cfg();
    const per = Pictures.per(c);
    const list = c.list.length ? c.list : ['p1'];
    const id = list[i % list.length];
    const state = i < cur.index ? 'done' : i === cur.index ? 'now' : 'locked';
    const cell = box(`card${i}`, parent, CARD_W, BIG);
    at(cell, 0, y);
    const frame = slice(cell, 'skin/c_card', CARD_W, CARD_H, 'frame');
    onTap(frame, () => this.open(state, cell), { press: 0.97 });

    const pic = pictureView(cell, id, PIC_W, state === 'done' ? per : state === 'now' ? cur.pieces : 0, state === 'locked');
    at(pic.node, 0, PIC_Y);
    if (state === 'locked') {
      tint(pic.node, PIC_W, PIC_W * 1.25, HAZE, 'haze');
      img(pic.node, 'icon/lock', LOCK, LOCK, 'lock');
    }

    const title = text(cell, pictureName(id, i + 1), TITLE_FONT, { color: TITLE_INK, outline: null, shadow: false, sharp: 2 });
    fit(title, TITLE_W, TITLE_FONT * 2, 40);
    at(title.node, 0, TITLE_Y);
    const range = text(cell, tr('MAP_RANGE', i * per + 1, (i + 1) * per), RANGE_FONT, { color: RANGE_INK, outline: null, shadow: false, sharp: 2 });
    fit(range, RANGE_W, RANGE_FONT * 2, 40);
    at(range.node, 0, RANGE_Y);

    if (state === 'done') at(img(cell, 'skin/c_check', KEY, KEY, 'done'), KEY_X, KEY_Y);
    if (state !== 'now') return;
    const key = img(cell, 'skin/c_round_green', KEY, KEY, 'play');
    at(key, KEY_X, KEY_Y);
    const g = box('glyph', key).addComponent(Graphics);
    const s = KEY * 0.2;
    g.fillColor = Color.WHITE;
    g.moveTo(-s * 0.7, s);
    g.lineTo(s, 0);
    g.lineTo(-s * 0.7, -s);
    g.close();
    g.fill();
    onTap(key, () => this.open('now', cell), { press: 0.9 });
    fx.breathe(key);

    const mark = box('mark', cell);
    at(mark, 0, MARK_Y);
    img(mark, 'skin/j_flag', (MARK_H * 251) / 270, MARK_H, 'flag');
    const badge = slice(mark, 'skin/c_pill', BADGE_W, BADGE_H, 'badge');
    at(badge, BADGE_X, 0);
    const lv = text(badge, String(App.save.data.level), BADGE_FONT, { color: BADGE_INK, outline: null, shadow: false, sharp: 2 });
    fit(lv, BADGE_TEXT_W, BADGE_FONT * 2, 30);
  }

  private open(state: 'done' | 'now' | 'locked', cell: Node): void {
    if (state === 'locked') {
      fx.shake(cell, 8);
      sfx('blocked');
      ui.toast(tr('LV_LOCKED'));
      return;
    }
    sfx('tap');
    if (state === 'done') {
      ui.go('pictures');
      return;
    }
    this.scroller?.stop();
    Flow.startLevel(App.save.data.level);
  }
}

