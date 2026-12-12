// Progress pictures (scaffold #28, meta loop #31; rules core/meta/pictures.ts, config home.json `pictures`, docs/01 §4.15):
// - home: a small strip under the coin bar (picture thumbnail with its covered pieces, progress bar "n/20"), tap opens the gallery;
// - on the way home after cleared levels: a popup shows the current picture and the new pieces pop open one by one; a finished
//   picture shows "Picture complete!", its reward and a green Claim (coins x2 by ad in the reward popup);
// - gallery page: "Finished x / N" with a bar, then the pictures two per row: finished ones in colour with a check, the current one
//   with its covered pieces and "n%", later ones grey with a lock.
// Pictures are Codex-drawn (art/briefs/pictures.md), 4:5, `ui/picture/<id>.jpg`. Each game swaps in its own.
import { Color, Node, Sprite, tween, Vec3 } from 'cc';
import * as Pictures from '../core/meta/pictures';
import { Rng } from '../core/rng/rng';
import { App } from '../services/app';
import { sfx } from '../services/audio';
import { now } from '../services/clock';
import * as fx from '../ui/fx';
import { bottomPad, glassPanel, pageBg } from '../ui/glass';
import { tr } from '../ui/i18n';
import { at, box, button, Capsule, COLOR, fit, fmtCoins, img, lazyImg, onTap, opacity, progressBar, redDot, text, tint } from '../ui/kit';
import { openPopup } from '../ui/popup';
import { prizeCoins, prizeItems, rewardPopup } from '../ui/popups';
import { Screen } from '../ui/screen';
import type { Scroller } from '../ui/scroll';
import { enterStagger, headBottom, Page, pageHead, pageScroller, ui } from '../ui/shell';
import { hideTabs, isTab, refreshTabs, showTabs, tabPad } from './tabs';

/** Covered piece: dark, nearly opaque; a thin gap between pieces shows the grid */
const COVER = new Color(28, 36, 58, 238);
const GAP = 2;
/** Picture aspect (height / width) */
const ASPECT = 1.25;

const cfg = (): Pictures.PicturesConfig => App.config.home.pictures;

/**
 * Draw picture `id` w wide (4:5) with `pieces` revealed; the covers of the rest are returned by cell (row-major, null = open)
 * so the caller can animate them away. grey: the whole picture greyed and dimmed (not reached yet)
 */
export function pictureView(parent: Node, id: string, w: number, pieces: number, grey = false): { node: Node; covers: (Node | null)[] } {
  const c = cfg();
  const h = Math.round(w * ASPECT);
  const node = box(`pic_${id}`, parent, w, h);
  const pic = lazyImg(node, `picture/${id}`, w, h);
  const covers: (Node | null)[] = [];
  if (grey) {
    (pic.getComponent(Sprite) as Sprite).grayscale = true;
    opacity(pic).opacity = 110;
    return { node, covers };
  }
  const rank = Pictures.revealOrder(c, id);
  const cw = w / c.cols;
  const ch = h / c.rows;
  for (let r = 0; r < c.rows; r++) {
    for (let k = 0; k < c.cols; k++) {
      const cell = r * c.cols + k;
      if (rank[cell] < pieces) {
        covers.push(null);
        continue;
      }
      const t = tint(node, cw - GAP, ch - GAP, COVER, `cover${cell}`);
      at(t, -w / 2 + cw * (k + 0.5), h / 2 - ch * (r + 0.5));
      covers.push(t);
    }
  }
  return { node, covers };
}

// ---------------------------------------------------------------- home strip

const STRIP_THUMB = 72;
const STRIP_BAR = 300;

/** The strip under the coin bar on home (replaced the milestone bar); returns its node and a refresh function */
export function homeStrip(parent: Node): { node: Node; refresh: () => void } {
  const node = box('pictures', parent, STRIP_THUMB + 16 + STRIP_BAR, STRIP_THUMB * ASPECT);
  onTap(node, () => ui.go('pictures'), { press: 0.95 });
  let inner: Node | null = null;
  const refresh = (): void => {
    inner?.destroy();
    inner = box('inner', node);
    const s = App.save.data;
    Pictures.init(s, cfg());
    // home shows what was already revealed; the popup opens the new pieces
    const shown = Pictures.at(cfg(), s.home.pictures.seen);
    const per = Pictures.per(cfg());
    const x0 = -(STRIP_THUMB + 16 + STRIP_BAR) / 2;
    const thumb = pictureView(inner, shown.id, STRIP_THUMB, shown.pieces);
    at(thumb.node, x0 + STRIP_THUMB / 2, 0);
    const bar = progressBar(inner, STRIP_BAR, 40, 'green');
    at(bar.node, x0 + STRIP_THUMB + 16 + STRIP_BAR / 2, 0);
    bar.set(shown.pieces / per);
    at(text(bar.node, `${shown.pieces}/${per}`, 28).node, 0, 1);
    if (Pictures.unclaimed(s, cfg()) > 0) redDot(inner, x0 + STRIP_THUMB - 6, STRIP_THUMB * ASPECT * 0.5 - 6, 26);
  };
  refresh();
  return { node, refresh };
}

// ---------------------------------------------------------------- reveal on the way home

/**
 * Home arrival: if levels were cleared since the last visit, show the popup that opens the new pieces (and the reward of a
 * finished picture). Returns false when there is nothing to show (the caller goes on at once); otherwise `next` runs when it closes
 */
export function revealOnHome(next: () => void, changed: () => void): boolean {
  const s = App.save.data;
  const c = cfg();
  const p = Pictures.pending(s, c);
  const owed = Pictures.unclaimed(s, c);
  if (!p && owed === 0) return false;
  const per = Pictures.per(c);
  const from = Pictures.at(c, p ? p.from : Pictures.cleared(s));
  const to = Pictures.at(c, p ? p.to : Pictures.cleared(s));
  // a finished picture: show that one filling up to full; otherwise the current one
  const finished = owed > 0;
  const showIndex = finished ? to.done - 1 : to.index;
  const list = c.list.length ? c.list : ['p1'];
  const id = list[showIndex % list.length];
  const start = from.index === showIndex ? from.pieces : finished ? 0 : to.pieces;
  const end = finished ? per : to.pieces;
  Pictures.markSeen(s);
  App.save.write();

  const W = 600;
  const PW = 440;
  const PH = Math.round(PW * ASPECT);
  const H = PH + 380;
  const pop = openPopup({
    w: W,
    h: H,
    title: tr('PIC_TITLE'),
    onClose: () => {
      changed();
      next();
    },
  });
  const top = H / 2;
  const view = pictureView(pop.body, id, PW, start);
  at(view.node, 0, top - 110 - PH / 2);
  const bar = progressBar(pop.body, PW, 40, 'green');
  at(bar.node, 0, top - 110 - PH - 50);
  bar.set(start / per);
  const count = text(bar.node, `${start}/${per}`, 28);
  at(count.node, 0, 1);
  const by = -H / 2 + 90;

  // pieces start..end-1 open one by one (reveal order), each with a puff of stars
  const rank = Pictures.revealOrder(c, id);
  const cells = rank.map((r, cell) => ({ r, cell })).filter((x) => x.r >= start && x.r < end).sort((a, b) => a.r - b.r);
  const step = Math.min(0.28, 2.4 / Math.max(1, cells.length));
  cells.forEach(({ r, cell }, i) => {
    fx.delay(pop.body, 0.45 + i * step, () => {
      const t = view.covers[cell];
      if (!t || !t.isValid) return;
      const pos = t.position.clone();
      tween(t)
        .to(0.22, { scale: new Vec3(0, 0, 1) }, { easing: 'backIn' })
        .call(() => t.destroy())
        .start();
      fx.sparkle(view.node, pos.x, pos.y, 6, 50);
      sfx('star');
      bar.set((r + 1) / per);
      count.string = `${r + 1}/${per}`;
    });
  });
  const after = 0.45 + cells.length * step + 0.3;

  if (!finished) {
    const b = button(pop.body, { color: 'green', w: 360, h: 100, label: tr('TAP_CONTINUE'), onTap: () => pop.close() });
    at(b.node, 0, by);
    return true;
  }
  // finished: banner, reward, Claim
  fx.delay(pop.body, after, () => {
    if (!pop.body.isValid) return;
    sfx('win');
    fx.sparkle(view.node, 0, 0, 16, PW * 0.5);
    const done = text(view.node, tr('PIC_COMPLETE'), 52, { color: COLOR.yellow, outline: new Color(80, 40, 0, 255) });
    fit(done, PW - 20, 52, 30);
    fx.popIn(done.node, 0, 0.35);
  });
  const claim = (): void => {
    const prizes = Pictures.claim(s, c, now(), App.config.eco, new Rng(Date.now() >>> 0));
    pop.close();
    if (!prizes) return;
    App.save.write();
    sfx('coins');
    App.platform.track('picture_done', { n: Pictures.current(s, c).done });
    rewardPopup(prizeItems(prizes), { title: tr('PIC_COMPLETE'), coins: prizeCoins(prizes), onClose: () => ui.refresh() });
  };
  const b = button(pop.body, { color: 'green', w: 360, h: 100, label: tr('UI_CLAIM'), onTap: claim });
  at(b.node, 0, by);
  fx.breathe(b.node, 0.05, 1.2);
  return true;
}

// ---------------------------------------------------------------- gallery page

const M = 24;
const SUM_H = 150;
const CARD_GAP = 18;
const CARD_PAD = 14;
const LABEL_H = 56;

export class PicturesPage extends Page {
  private coins!: Capsule;
  private list!: Scroller;

  build(root: Node): void {
    pageBg(root);
    this.coins = pageHead(root, tr('PIC_TITLE'), { coins: true, plate: false, back: !isTab('pictures') }) as Capsule;
    this.list = pageScroller(root, Screen.innerW, [this.coins.node], headBottom(true, true) - 8).list;
  }

  override show(): void {
    // a tab in the default bar (owner 2026-12-10: five tabs); opened from the home strip when a game left it out of the bar
    if (isTab('pictures')) showTabs('pictures');
    this.draw();
    enterStagger(this.list.content.children.slice(0, 5));
  }

  override hide(): void {
    this.list.stop();
    hideTabs('pictures');
  }

  override adsChanged(): void {}

  override refresh(): void {
    this.draw();
    refreshTabs();
  }

  private draw(): void {
    const s = App.save.data;
    const c = cfg();
    Pictures.init(s, c);
    this.coins.set(fmtCoins(s.coins));
    const list = this.list.content;
    list.destroyAllChildren();
    const W = Screen.innerW - M * 2;
    let y = -4;
    // summary: finished x / N, bar, and Claim when a finished picture's reward waits (popup closed with X)
    const n = c.list.length;
    const fin = Pictures.finishedCount(s, c);
    const owed = Pictures.unclaimed(s, c);
    const sum = glassPanel(list, W, SUM_H, 'summary');
    at(sum, 0, y - SUM_H / 2);
    const tw = owed > 0 ? W - 72 - 220 : W - 72;
    const head = text(sum, tr('PIC_DONE_N', fin, n), 36, { align: 'left' });
    fit(head, tw, 36, 24);
    at(head.node, -W / 2 + 36, 30);
    const bar = progressBar(sum, tw, 28, 'yellow');
    at(bar.node, -W / 2 + 36 + tw / 2, -30);
    bar.set(n ? fin / n : 0);
    if (owed > 0) {
      const b = button(sum, { color: 'green', w: 200, h: 84, label: tr('UI_CLAIM'), fontSize: 32, onTap: () => this.claim() });
      at(b.node, W / 2 - 36 - 100, 0);
      fx.breathe(b.node, 0.04, 1.2);
    }
    y -= SUM_H + CARD_GAP;
    // two per row
    const cw = (W - CARD_GAP) / 2;
    const pw = cw - CARD_PAD * 2;
    const chh = CARD_PAD + pw * ASPECT + LABEL_H;
    c.list.forEach((id, i) => {
      const slot = Pictures.slot(s, c, i);
      const card = glassPanel(list, cw, chh, `card_${id}`);
      at(card, (i % 2 === 0 ? -1 : 1) * (cw + CARD_GAP) / 2, y - Math.floor(i / 2) * (chh + CARD_GAP) - chh / 2);
      const v = pictureView(card, id, pw, slot.state === 'done' ? Pictures.per(c) : slot.pieces, slot.state === 'locked');
      at(v.node, 0, chh / 2 - CARD_PAD - (pw * ASPECT) / 2);
      const ly = -chh / 2 + LABEL_H / 2 + 2;
      if (slot.state === 'done') at(img(card, 'kit/ic_check', 48, 48, 'check'), 0, ly);
      else if (slot.state === 'current') {
        const pct = text(card, `${Math.floor((slot.pieces / Pictures.per(c)) * 100)}%`, 34, { color: COLOR.yellow });
        at(pct.node, 0, ly);
      } else {
        at(img(v.node, 'kit/ic_lock', 72, 72, 'lock'), 0, 0);
        at(img(card, 'kit/ic_lock', 40, 40, 'lock_s'), 0, ly);
      }
    });
    y -= Math.ceil(c.list.length / 2) * (chh + CARD_GAP);
    this.list.setContentHeight(-y + (isTab('pictures') ? tabPad() : bottomPad()));
  }

  private claim(): void {
    const s = App.save.data;
    const prizes = Pictures.claim(s, cfg(), now(), App.config.eco, new Rng(Date.now() >>> 0));
    if (!prizes) return this.refresh();
    App.save.write();
    sfx('coins');
    this.refresh();
    rewardPopup(prizeItems(prizes), { title: tr('PIC_COMPLETE'), coins: prizeCoins(prizes), onClose: () => ui.refresh() });
  }
}
