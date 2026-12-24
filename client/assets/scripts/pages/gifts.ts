// Free gifts page (docs/01 §4.6, docs/09 §7; rules in core/meta/freeGifts.ts): equal wide boards one below the other, each with the gift
// box left, what is inside in the middle, the state right: "Open" (yellow with the ad) or a green check. They can be opened in any
// order; the first unopened one glows, bobs and breathes. Below them "Refresh" (ad) draws a new set.
import { Node } from 'cc';
import type { HomeConfig } from '../core/config';
import * as FreeGifts from '../core/meta/freeGifts';
import { App } from '../services/app';
import { sfx } from '../services/audio';
import { today } from '../services/clock';
import * as fx from '../ui/fx';
import { tr } from '../ui/i18n';
import { at, button, img, onTap, opacity } from '../ui/kit';
import { boardCell, boardPanel, contentW, halo } from '../ui/parts';
import { offerAd, rewardPopup, watchAd } from '../ui/popups';
import { ui } from '../ui/shell';
import { drawReward, gotItems, grayOut, SidePage } from './side';

const ROW_H = 156;
const GAP = 16;
/** Widths of the box and of the state */
const BOX_W = 176;
const STATE_W = 236;

export class GiftPage extends SidePage {
  protected readonly titleKey = 'FREE_GIFT_TITLE';

  protected draw(col: Node, c: HomeConfig): number {
    const s = App.save.data;
    const eco = App.config.eco;
    const day = this.day;
    // One ad per gift; a build without ads gives them for a tap and has no Refresh
    const hasAds = offerAd('rv_gift');
    const { round, opened } = FreeGifts.state(s, day);
    const cards = FreeGifts.cards(c, eco, day, round);
    const next = cards.findIndex((_, i) => !opened.includes(i));
    const open = async (i: number): Promise<void> => {
      if (this.busy || !this.still(day, s) || opened.includes(i)) return;
      this.busy = true;
      const ok = !hasAds || (await watchAd('rv_gift'));
      this.busy = false;
      if (!ok) return;
      const got = this.still(day, s) ? FreeGifts.open(s, c, eco, today(), i, day, round) : null;
      if (!got) return this.refresh();
      App.save.write();
      sfx('coins');
      this.refresh();
      // Coins can be doubled with another ad, like every coin reward
      rewardPopup(gotItems(got), { coins: got.coins, onClose: () => ui.refresh() });
    };
    const pw = contentW();
    const iw = pw - BOX_W - STATE_W;
    cards.forEach((r, i) => {
      const row = boardPanel(col, pw, ROW_H, `gift${i}`);
      at(row, 0, -ROW_H / 2 - i * (ROW_H + GAP));
      const gx = -pw / 2 + BOX_W / 2 + 6;
      if (i === next) at(halo(row, 140, true), gx, 0);
      const gift = at(img(row, 'clay/ic_gift', 124, 124, 'box'), gx, 0);
      const inset = at(boardCell(row, iw, ROW_H - 30, 'inset'), -pw / 2 + BOX_W + iw / 2, 0);
      drawReward(inset, r, iw - 20, 68, 18, 30);
      const sx = pw / 2 - STATE_W / 2;
      if (opened.includes(i)) {
        grayOut(gift, 200);
        opacity(inset).opacity = 140;
        at(img(row, 'kit/ic_check', 72, 72, 'check'), sx, 0);
        return;
      }
      onTap(gift, () => void open(i), { press: 0.94 });
      const b = button(row, {
        color: hasAds ? 'yellow' : 'green',
        w: STATE_W - 40,
        h: 96,
        icon: hasAds ? 'kit/ic_video' : undefined,
        label: tr(hasAds ? 'FREE_GIFT_OPEN' : 'UI_CLAIM'),
        fontSize: 34,
        onTap: () => void open(i),
      });
      at(b.node, sx, 0);
      if (i !== next) return;
      fx.bob(gift, 5, 1.6);
      fx.breathe(b.node, 0.04, 1.2);
    });
    let y = -cards.length * (ROW_H + GAP) + GAP;
    if (!offerAd('rv_gift_refresh')) return -y;
    const again = button(col, {
      color: 'yellow',
      w: 360,
      h: 100,
      icon: 'kit/ic_video',
      label: tr('FREE_GIFT_REFRESH'),
      fontSize: 38,
      onTap: async () => {
        if (this.busy || !this.still(day, s)) return;
        this.busy = true;
        const ok = await watchAd('rv_gift_refresh');
        this.busy = false;
        if (!ok) return;
        if (this.still(day, s) && FreeGifts.refresh(s, today(), day, round)) {
          App.save.write();
          sfx('shuffle');
        }
        this.refresh();
      },
    });
    again.node.name = 'again';
    y -= 24;
    at(again.node, 0, y - 50);
    // The key that matters now breathes: this one once every gift is open
    if (next < 0) fx.breathe(again.node, 0.04, 1.2);
    return -y + 100 + 12;
  }
}
