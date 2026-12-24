// Daily gift popup (docs/01 §4.6, docs/09 §7; rules in core/meta/dailyGift.ts): opens by itself on home, at most once per app launch.
import { Node, tween } from 'cc';
import * as DailyGift from '../core/meta/dailyGift';
import type { Reward } from '../core/meta/reward';
import * as Honors from '../game/honors';
import { App } from '../services/app';
import { today } from '../services/clock';
import * as fx from '../ui/fx';
import { tr } from '../ui/i18n';
import { at, box, button, COLOR, fit, img, opacity, slice, text } from '../ui/kit';
import { halo } from '../ui/parts';
import { openPopup, popupCount } from '../ui/popup';
import { AdOffer, adsOn, rewardPopup, watchAd } from '../ui/popups';
import { ui } from '../ui/shell';
import { gotItems, rewardParts } from './side';

/** Popup, and the card with the gift in it (owner 2026-12-10: 680 x 820 nearly filled the screen) */
const W = 560;
const H = 640;
const CARD_W = 480;
const CARD_H = 200;

/** Claimed in this launch (every-launch mode: claimable again after the next restart) */
let claimedThisLaunch = false;
/** Has popped by itself in this launch */
let shownThisLaunch = false;

const everyLaunch = (): boolean => DailyGift.everyLaunch(App.config.home, adsOn());

/**
 * Arrived on home: pops the gift if it can be claimed. Not during robot play, over another popup, or once home was left again: then a
 * later arrival of the same launch does it
 */
export async function arriveHome(changed: () => void): Promise<void> {
  changed();
  // The cloud may still answer with another save, and a gift taken now would be lost with this one
  while (App.save.cloudWaiting && ui.currentName === 'home') await new Promise((done) => setTimeout(done, 500));
  if (App.flags.autoplay || ui.currentName !== 'home' || popupCount() > 0) return;
  if (!DailyGift.shouldPop(App.save.data, App.config.home, today(), everyLaunch(), claimedThisLaunch, shownThisLaunch)) return;
  shownThisLaunch = true;
  dailyGiftPopup(changed);
}

/** What is in it: big picture, amount below, side by side */
function bigReward(parent: Node, r: Reward, w: number, y: number): void {
  const list = rewardParts(r);
  const cw = Math.min(w / Math.max(1, list.length), 200);
  const is = Math.min(110, cw - 30);
  list.forEach((it, i) => {
    const x = (i - (list.length - 1) / 2) * cw;
    fx.popIn(at(img(parent, it.icon, is, is, 'icon'), x, y + 14), 0.12 + i * 0.08, 0.3);
    const l = text(parent, it.amount, 40, { color: COLOR.white });
    fit(l, cw - 10, 40, 24);
    at(l.node, x, y - is / 2 - 16);
  });
}

/**
 * Top to bottom: a gift box with a glow, a gold card with what the next claim gives, "once a day" only in once-a-day mode, and one
 * button: the yellow video "Claim" in builds with ads, else a green one. Claimed elsewhere meanwhile: grey "Claimed".
 * Drawn anew when the day changes; closed when the save is replaced by the cloud's
 */
export function dailyGiftPopup(changed: () => void): void {
  const c = App.config.home;
  const eco = App.config.eco;
  const s = App.save.data;
  const offer = new AdOffer('rv_daily_gift');
  let open = true;
  let busy = false;
  let day = -1;
  const p = openPopup({
    w: W,
    h: H,
    title: tr('DAILY_GIFT_TITLE'),
    onClose: () => {
      open = false;
      offer.end();
    },
  });
  const body = box('content', p.body);

  const draw = (): void => {
    day = today();
    body.destroyAllChildren();
    const repeat = everyLaunch();
    const can = DailyGift.canClaim(s, day, repeat);
    const n = DailyGift.claims(s, day);

    const gy = H / 2 - 150;
    at(halo(body, 180, true), 0, gy);
    const gift = at(img(body, 'icon/gift', 120, 120, 'gift'), 0, gy);
    if (can) fx.breathe(gift, 0.05, 1.3);

    const cy = gy - 60 - 20 - CARD_H / 2;
    const card = at(slice(body, can ? 'kit/cell_gold' : 'kit/row', CARD_W, CARD_H, 'card'), 0, cy);
    if (can) at(halo(card, 260, true), 0, -6);
    const holder = box('reward', card);
    bigReward(holder, DailyGift.combo(c, eco, day, n), CARD_W - 60, 12);
    if (!can) opacity(holder).opacity = 150;

    const ny = cy - CARD_H / 2 - 35;
    if (!repeat) {
      const note = text(body, tr('DAILY_GIFT_ONCE'), 30, { color: COLOR.gray });
      fit(note, CARD_W, 30, 20);
      at(note.node, 0, ny);
    }

    const by = ny - 80;
    if (!can) {
      at(button(body, { color: 'green', w: 360, h: 92, label: tr('UI_CLAIMED'), enabled: false }).node, 0, by);
      return;
    }
    const hasAds = offer.on();
    const shown = day;
    const take = button(body, {
      color: hasAds ? 'yellow' : 'green',
      w: 400,
      h: 96,
      icon: hasAds ? 'kit/ic_video' : undefined,
      label: tr('UI_CLAIM'),
      onTap: async () => {
        if (busy || !open) return;
        busy = true;
        const ok = !hasAds || (await watchAd('rv_daily_gift'));
        busy = false;
        if (!ok || !open) return;
        // Another save, another day or another claim than the one on screen: nothing is given
        if (App.save.data !== s) return p.close();
        const got = DailyGift.claim(s, c, eco, today(), repeat, n, shown);
        if (!got) return draw();
        claimedThisLaunch = true;
        // Days with a claim count for an achievement (docs/01 §4.14)
        Honors.check();
        App.save.write();
        p.close();
        changed();
        rewardPopup(gotItems(got), { onClose: changed, fly: got.coins > 0 });
      },
    });
    at(take.node, 0, by);
    fx.breathe(take.node, 0.04, 1.2);
  };
  draw();
  tween(p.body)
    .repeatForever(
      tween(p.body)
        .delay(1)
        .call(() => {
          if (!open || busy) return;
          if (App.save.data !== s) {
            p.close();
            changed();
          } else if (today() !== day) {
            draw();
            changed();
          }
        }),
    )
    .start();
}
