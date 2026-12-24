// Market page (docs/01 §4.6, docs/09 §7; rules in core/meta/market.ts). Top to bottom: "New stock in hh:mm:ss" right under the title, a
// strip for watch-ad coins, the goods in three columns (one row per booster, packs left to right), "Restock" (ad). The pack on sale
// has a red tag, sold ones are grey, a booster that is not open yet is grey with its level.
import { Node, UITransform } from 'cc';
import type { HomeConfig } from '../core/config';
import * as Market from '../core/meta/market';
import { freeCoinLeft, takeFreeCoin } from '../core/meta/meta';
import * as Skills from '../core/meta/skills';
import { App } from '../services/app';
import { sfx } from '../services/audio';
import { today } from '../services/clock';
import * as fx from '../ui/fx';
import { tr } from '../ui/i18n';
import { at, button, capsule, Capsule, fmt, img, onTap, slice, text } from '../ui/kit';
import { boardPanel, contentW } from '../ui/parts';
import { coinsFly, needCoins, offerAd, watchAd } from '../ui/popups';
import { ui } from '../ui/shell';
import { grayOut, propIcon, propName, sayLocked, SidePage } from './side';

const GAP = 18;
const COLS = 3;
const CARD_H = 262;
const FREE_H = 136;

/** hh:mm:ss until the next local day */
function untilMidnight(): string {
  const d = new Date();
  const left = 86400 - (d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds());
  return [Math.floor(left / 3600), Math.floor(left / 60) % 60, left % 60].map((n) => String(n).padStart(2, '0')).join(':');
}

export class MarketPage extends SidePage {
  protected readonly titleKey = 'MARKET_TITLE';
  private clock: Capsule | null = null;

  protected override everySecond(): void {
    if (this.clock?.node.isValid) this.clock.set(tr('MARKET_NEW', untilMidnight()));
  }

  protected draw(col: Node, c: HomeConfig): number {
    const s = App.save.data;
    const eco = App.config.eco;
    const day = this.day;
    // Looking at today's stock puts the red dot on home out
    const seen = Market.seen(s, day);
    const slots = Market.slots(s, c, eco, day);
    if (!seen) App.save.write();
    const pw = contentW();
    // As wide as its widest text, so it doesn't jitter as the digits change; close to the title (owner 2026-12-10)
    this.clock = capsule(col, 0, 56, 'kit/ic_timer', tr('MARKET_NEW', untilMidnight()), 28, 'skin/f_hud', tr('MARKET_NEW', '00:00:00'));
    at(this.clock.node, 0, -24);
    let y = -70;
    if (offerAd('rv_free_coin')) {
      this.freeCoins(col, pw, y, day);
      y -= FREE_H + GAP;
    }
    const cw = (pw - GAP * (COLS - 1)) / COLS;
    slots.forEach((sl, i) => this.card(col, sl, i, ((i % COLS) - (COLS - 1) / 2) * (cw + GAP), y - CARD_H / 2 - Math.floor(i / COLS) * (CARD_H + GAP), cw, c, day));
    y -= Math.ceil(slots.length / COLS) * (CARD_H + GAP);
    if (!offerAd('rv_market_refresh')) return -y;
    const left = Market.rerollsLeft(s, c, eco, day);
    const again = button(col, {
      color: 'yellow',
      enabled: left > 0,
      w: 340,
      h: 104,
      icon: left > 0 ? 'kit/ic_video' : undefined,
      label: tr('MARKET_REROLL'),
      fontSize: 38,
      onTap: async () => {
        if (!(await this.watch('rv_market_refresh', day)) || !Market.reroll(s, c, eco, today())) return this.refresh();
        App.save.write();
        sfx('shuffle');
        this.refresh();
      },
    });
    again.node.name = 'restock';
    at(again.node, 0, y - 20 - 52);
    return -y + 20 + 104 + 12;
  }

  /** Watches an ad for what is on screen; false: not watched, or the day or the save changed meanwhile */
  private async watch(placement: string, day: number): Promise<boolean> {
    const s = App.save.data;
    if (this.busy) return false;
    this.busy = true;
    const ok = await watchAd(placement);
    this.busy = false;
    return ok && this.still(day, s);
  }

  /** Coins for an ad; shares its daily count with the "not enough coins" popup */
  private freeCoins(col: Node, pw: number, y: number, day: number): void {
    const s = App.save.data;
    const eco = App.config.eco;
    const row = boardPanel(col, pw, FREE_H, 'free');
    at(row, 0, y - FREE_H / 2);
    at(img(row, 'icon/coin', 92, 92, 'coin'), -pw / 2 + 80, 0);
    at(text(row, `+${fmt(eco.freeCoin.amount)}`, 48, { align: 'left' }).node, -pw / 2 + 142, 0);
    const left = freeCoinLeft(s, eco, day);
    const b = button(row, {
      color: 'yellow',
      enabled: left > 0,
      w: 260,
      h: 96,
      icon: left > 0 ? 'kit/ic_video' : undefined,
      label: tr(left > 0 ? 'UI_CLAIM' : 'SHOP_AD_DONE'),
      fontSize: left > 0 ? 36 : 28,
      onTap: async () => {
        if (!(await this.watch('rv_free_coin', day)) || !takeFreeCoin(s, eco, today())) return this.refresh();
        App.save.write();
        sfx('coins');
        ui.toast(`+${eco.freeCoin.amount}`);
        // From the key to the coins in the head; measured before the page is drawn anew
        if (b.node.isValid) {
          const from = (ui.fx.getComponent(UITransform) as UITransform).convertToNodeSpaceAR(b.node.worldPosition.clone());
          coinsFly([from.x, from.y]);
        }
        this.refresh();
      },
    });
    if (left > 0) fx.breathe(b.node, 0.04, 1.2);
    at(b.node, pw / 2 - 24 - 130, 0);
  }

  /** One pack: the booster, the amount bottom right, the price button */
  private card(col: Node, sl: Market.Slot, i: number, x: number, y: number, cw: number, c: HomeConfig, day: number): void {
    const eco = App.config.eco;
    const card = at(boardPanel(col, cw, CARD_H, `slot${i}`), x, y);
    const icon = at(img(card, propIcon(sl.tool), 120, 120, 'icon'), 0, 50);
    at(text(card, `×${sl.n}`, 34).node, 62, 6);
    const opens = Skills.unlockLevel(eco, sl.tool);
    const locked = !App.openAll && !Skills.isUnlocked(eco, sl.tool, App.save.data.level);
    if (sl.sale && !sl.sold && !locked) {
      const off = at(slice(card, 'kit/tag_red', 104, 50, 'off'), -cw / 2 + 52, CARD_H / 2 - 30);
      at(text(off, `-${Math.round((1 - c.market.sale) * 100)}%`, 26).node, 0, 2);
    }
    if (sl.sold || locked) grayOut(icon, 180);
    if (locked) {
      at(img(card, 'kit/ic_lock', 56, 56, 'lock'), -44, 14);
      onTap(card, () => sayLocked(opens), { press: 0.97 });
    }
    const b = button(card, {
      color: 'green',
      enabled: !sl.sold && !locked,
      w: cw - 34,
      h: 80,
      icon: sl.sold || locked ? undefined : 'icon/coin',
      label: locked ? tr('H_ENTRY_LOCKED', opens) : sl.sold ? tr('MARKET_SOLD') : fmt(sl.price),
      fontSize: 32,
      onTap: () => this.buy(c, day, i),
    });
    at(b.node, 0, -CARD_H / 2 + 54);
  }

  private buy(c: HomeConfig, day: number, i: number): void {
    const s = App.save.data;
    const eco = App.config.eco;
    if (this.busy || !this.still(day, s)) return;
    const sl = Market.slots(s, c, eco, day)[i];
    if (!sl || sl.sold) return;
    if (s.coins < sl.price) return needCoins(sl.price - s.coins, () => ui.refresh());
    if (!Market.buy(s, c, eco, day, i)) return;
    App.save.write();
    sfx('coin');
    this.refresh();
    ui.toast(`${tr(propName(sl.tool))} +${sl.n}`);
  }
}
