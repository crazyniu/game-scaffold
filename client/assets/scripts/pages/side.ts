// What the pages behind home's shortcuts share (docs/01 §4.6, docs/09 §7): is an entry open, its red dot, where a tap goes, how
// rewards are drawn, and the frame of a page with one column that is drawn anew for every day. The pages: gifts.ts, market.ts; the
// daily gift popup: dailyGift.ts.
import { Node, Sprite, tween } from 'cc';
import type { GateId, HomeConfig, SideId } from '../core/config';
import * as FreeGifts from '../core/meta/freeGifts';
import * as Market from '../core/meta/market';
import type { Got, Reward } from '../core/meta/reward';
import { App } from '../services/app';
import { today } from '../services/clock';
import { tr } from '../ui/i18n';
import { at, box, Capsule, fit, fmt, fmtCoins, img, opacity, text } from '../ui/kit';
import { bottomPad, pageBg } from '../ui/parts';
import type { PrizeItem } from '../ui/popups';
import { Screen } from '../ui/screen';
import { enterStagger, headBottom, Page, pageHead, pageHeight, pageScroller, ui } from '../ui/shell';

/** Name of a booster: H_SKILL_<ID> */
export const propName = (id: string): string => `H_SKILL_${id.toUpperCase()}`;
/** Its picture, the one on the booster key in a level */
export const propIcon = (id: string): string => `icon/skill_${id}`;

/** A reward as picture and amount, one entry per kind */
export function rewardParts(r: Reward): { icon: string; amount: string }[] {
  const out = Object.entries(r.tools ?? {}).map(([id, n]) => ({ icon: propIcon(id), amount: `×${n}` }));
  if (r.coins) out.push({ icon: 'icon/coin', amount: fmt(r.coins) });
  return out;
}

/** A reward side by side: picture (s at most, centred on y) with its amount below; w = room */
export function drawReward(parent: Node, r: Reward, w: number, s: number, y: number, font = 28): void {
  const list = rewardParts(r);
  const cw = Math.min(w / Math.max(1, list.length), s + 44);
  const is = Math.min(s, cw - 12);
  list.forEach((it, i) => {
    const x = (i - (list.length - 1) / 2) * cw;
    at(img(parent, it.icon, is, is, 'icon'), x, y);
    const l = text(parent, it.amount, font);
    fit(l, cw - 8, font, 18);
    at(l.node, x, y - is / 2 - font * 0.78);
  });
}

/** What was given, for the "You got" popup */
export function gotItems(got: Got): PrizeItem[] {
  const out: PrizeItem[] = Object.entries(got.tools).map(([id, n]) => ({ icon: propIcon(id), amount: `×${n}`, name: tr(propName(id)) }));
  if (got.coins) out.push({ icon: 'icon/coin', amount: fmt(got.coins), name: tr('PRIZE_COINS') });
  return out;
}

/** Greys out a picture (opened, sold, locked); a = opacity */
export function grayOut(n: Node, a = 255): void {
  for (const sp of n.getComponentsInChildren(Sprite)) sp.grayscale = true;
  if (a < 255) opacity(n).opacity = a;
}

// ---------------------------------------------------------------- entries

/** Open at this level (home.json `open`); test builds with "everything open" and the web playtest: always */
export function gateOpen(id: GateId): boolean {
  return App.openAll || App.save.data.level >= App.config.home.open[id];
}

/** A shortcut in home's left column: open, red dot, the level it opens at */
export function sideState(id: SideId): { open: boolean; dot: boolean; at: number } {
  const c = App.config.home;
  const s = App.save.data;
  const open = gateOpen(id);
  const dot = open && (id === 'gift' ? FreeGifts.left(s, c, today()) > 0 : !Market.seen(s, today()));
  return { open, dot, at: c.open[id] };
}

/** "N more levels": the level number alone is not understood (owner 2026-12-08) */
export function sayLocked(level: number): void {
  const left = Math.max(1, level - App.save.data.level);
  ui.toast(left === 1 ? tr('H_LOCK_LEFT_1') : tr('H_LOCK_LEFT', left));
}

/** Tapped a shortcut: to its page, or how many levels are left */
export function openSide(id: SideId): void {
  const st = sideState(id);
  if (!st.open) sayLocked(st.at);
  else if (ui.currentName === 'home') ui.go(id);
}

// ---------------------------------------------------------------- page frame

/**
 * Background, head with coins, and one column drawn from its top down, drawn anew when the day changes. A column too long for the
 * screen scrolls; it is never made smaller, so all pages keep the same width (owner 2026-12-13)
 */
export abstract class SidePage extends Page {
  protected abstract readonly titleKey: string;
  private root!: Node;
  protected coins!: Capsule;
  /** The day that is on screen */
  protected day = -1;
  private on = false;
  private view: Node | null = null;
  /** An ad is playing for this page: a second tap does nothing */
  protected busy = false;

  build(root: Node): void {
    this.root = root;
    pageBg(root);
    this.coins = pageHead(root, tr(this.titleKey), { coins: true, plate: false }) as Capsule;
    tween(root)
      .repeatForever(
        tween(root)
          .delay(1)
          .call(() => this.tick()),
      )
      .start();
  }

  override show(): void {
    this.on = true;
    this.redraw(true);
  }

  override hide(): void {
    this.on = false;
  }

  override refresh(): void {
    this.coins.set(fmtCoins(App.save.data.coins));
    if (this.on) this.redraw(false);
  }

  /** Once a second while the day stays the same (countdown) */
  protected everySecond(): void {}

  private tick(): void {
    if (!this.on || this.busy) return;
    if (today() !== this.day) this.redraw(false);
    else this.everySecond();
  }

  private redraw(enter: boolean): void {
    this.view?.destroy();
    const v = box('view', this.root, Screen.W, Screen.H);
    this.view = v;
    this.day = today();
    this.coins.set(fmtCoins(App.save.data.coins));
    const top = headBottom() - 12;
    const avail = top - Screen.foot - 8;
    const col = box('col', v);
    const used = this.draw(col, App.config.home);
    if (used <= avail) {
      // Shorter than the screen: 35 % of the free room above, the rest below
      at(col, 0, top - (avail - used) * 0.35);
    } else {
      // The list runs to the bottom edge of the screen and stops above the safe area; coins and Back stay on top of it
      const keep = [this.coins.node, this.root.getChildByName('back')].filter((n): n is Node => !!n);
      const { list, page } = pageScroller(v, Screen.W, keep, top);
      col.parent = page;
      at(col, 0, top);
      list.setContentHeight(pageHeight(top - used, bottomPad(), top));
    }
    if (enter) enterStagger(col.children.slice());
  }

  /** Draws from y = 0 down (y negative) and returns the height used */
  protected abstract draw(col: Node, c: HomeConfig): number;

  /** The day and the save on screen still count (asked after an ad: not across midnight, not on a save replaced by the cloud's) */
  protected still(day: number, save: unknown): boolean {
    return this.on && this.day === day && today() === day && App.save.data === save;
  }
}
