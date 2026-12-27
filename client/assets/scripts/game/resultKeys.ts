// The keys of the result page, one row in every game (docs/09 section 8, owner 2026-12-22): Next on the left and "watch an ad, get xN" on
// the right, the same size; without the offer Next alone in the middle. No Home key here: home is one tap away in the next level's
// Settings. Where they stand: core/meta/uiLayout.ts resultKeys. A result page draws them with this function and no other
// way (checked by client/tools/ui/rules.ts).
import { Node } from 'cc';
import type { ResultKeys } from '../core/meta/uiLayout';
import { App } from '../services/app';
import * as fx from '../ui/fx';
import { tr } from '../ui/i18n';
import { at, box, Btn, button, img } from '../ui/kit';
import type { WinData } from './flow';

/** What the drawing needs; the page (game/result.ts) owns the rules: the coins, the ad, the banner, leaving, where the keys stand */
export interface ResultCtx {
  d: WinData;
  /** Coins in the save before the ad (the purse shows them) */
  coins: number;
  /** Redrawn after a window change: no entry animations, sounds or confetti */
  again: boolean;
  /** Kept by the page: the drawing may be thrown away and made again while the ad plays */
  adState?: 'watching' | 'claimed';
  /** N of "get xN" (economy.json winAdTimes) */
  times: number;
  /** Where Next and the ad key stand, in one row above the banner when one shows (screen coordinates) */
  keys: ResultKeys;
  next(): void;
  /** Plays the ad and pays the extra coins (got x (times - 1)); false when it was not watched */
  watch(): Promise<boolean>;
}

/** The keys come in after so many seconds: a last tap on the board falls on none of them */
const KEYS_AT = 0.5;

/** A key comes in, then it breathes for as long as it can be tapped */
function comeIn(shell: Node, again: boolean, amp: number, live: () => boolean = () => true): void {
  if (!again) fx.popIn(shell, KEYS_AT, 0.28);
  if (amp) fx.delay(shell, again ? 0 : KEYS_AT + 0.4, () => live() && fx.breathe(shell, amp, 1.2));
}

/** `paid(extra)`: the ad was watched and the coins are in the save; the page counts its number up and lets the coins fly */
export function drawResultKeys(o: Node, c: ResultCtx, paid: (extra: number) => void): void {
  const { next, ad } = c.keys;
  const font = App.config.layout.result.font;
  const nextShell = at(box('next', o), next.x, next.y);
  // One main key a screen: beside the ad key Next steps back to blue
  button(nextShell, { color: ad ? 'blue' : 'green', w: next.w, h: next.h, label: tr('WIN_NEXT'), fontSize: font, onTap: () => c.next() });
  comeIn(nextShell, c.again, ad ? 0 : 0.035);
  if (!ad) return;
  const extra = c.d.result.coins * (c.times - 1);
  const claimed = c.adState === 'claimed';
  const shell = at(box('double', o), ad.x, ad.y);
  const key: Btn = button(shell, {
    color: 'yellow',
    w: ad.w,
    h: ad.h,
    label: claimed ? `+${extra}` : tr('WIN_TIMES', c.times),
    fontSize: font,
    onTap: async () => {
      if (!key.enabled || !(await c.watch()) || !key.enabled) return;
      // Watched: the key greys out and says how much more
      key.setEnabled(false);
      fx.stop(shell);
      shell.setScale(1, 1, 1);
      badge.active = false;
      key.setLabel(`+${extra}`);
      paid(extra);
    },
  });
  // The video sign on the key's upper left corner, so that the word keeps the whole width
  const badge = at(box('badge', shell), -ad.w / 2 + 10, ad.h / 2 - 6);
  const face = img(badge, 'kit/round_green', 74, 74, 'face');
  at(img(face, 'kit/ic_video', 44, 44, 'glyph'), 0, 3);
  badge.angle = 12;
  comeIn(shell, c.again, c.adState ? 0 : 0.04, () => key.enabled);
  if (!c.adState) return;
  badge.active = !claimed;
  key.setEnabled(false);
}
