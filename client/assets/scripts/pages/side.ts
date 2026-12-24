// Home extras (docs/01 §3.1, docs/09): the daily gift popup (dailyGiftPopup here, pops on home while today's gift is unclaimed)
// and the left-column keys free gift and market (full pages in pages/sidePages.ts). Rules in core/meta/home.ts.
// Also shared by home and a few pages: is a key open, red dots, where a tap goes, how rewards are drawn.
import { Node, tween } from 'cc';
import * as Home from '../core/meta/home';
import * as Honors from '../game/honors';
import { halo } from '../ui/parts';
import { App } from '../services/app';
import { today } from '../services/clock';
import * as fx from '../ui/fx';
import { tr } from '../ui/i18n';
import { at, box, button, COLOR, fit, fmt, img, opacity, slice, text } from '../ui/kit';
import { openPopup, popupCount } from '../ui/popup';
import { AdOffer, adsOn, PrizeItem, rewardPopup, watchAd } from '../ui/popups';
import { ui } from '../ui/shell';

export type SideId = Home.SideId;

/** 道具（技能）的名字：H_SKILL_<id 大写>（底座的撤销、提示、洗牌） */
export const propName = (id: string): string => `H_SKILL_${id.toUpperCase()}`;
/** 道具的图：和局内技能键上的是同一张（ui/icon/skill_*）；玩法换了道具图就改这里 */
export const propIcon = (id: string): string => `icon/skill_${id}`;

/** 一份奖励拆成几样：图、数量（格子里一样样排开画） */
export function rewardParts(r: Home.Reward): { icon: string; amount: string }[] {
  const out: { icon: string; amount: string }[] = [];
  for (const [id, n] of Object.entries(r.tools ?? {})) out.push({ icon: propIcon(id), amount: `×${n}` });
  if (r.coins) out.push({ icon: 'icon/coin', amount: fmt(r.coins) });
  return out;
}

/** 在 parent 里横着排一份奖励：每样一个图、下面写数量。w 是能用的宽，s 图多大，y 图的中线 */
export function drawReward(parent: Node, r: Home.Reward, w: number, s: number, y: number, x0 = 0): void {
  const list = rewardParts(r);
  const cw = Math.min(w / Math.max(1, list.length), s + 44);
  const is = Math.min(s, cw - 12);
  list.forEach((it, i) => {
    const x = x0 + (i - (list.length - 1) / 2) * cw;
    at(img(parent, it.icon, is, is, 'icon'), x, y);
    const l = text(parent, it.amount, 28);
    fit(l, cw - 8, 28, 18);
    at(l.node, x, y - is / 2 - 22);
  });
}

/** 发到手的东西 → 奖励弹窗的格子 */
export function gotItems(got: Home.Got): PrizeItem[] {
  const out: PrizeItem[] = [];
  for (const [id, n] of Object.entries(got.tools)) out.push({ icon: propIcon(id), amount: `×${n}`, name: tr(propName(id)) });
  if (got.coins) out.push({ icon: 'icon/coin', amount: fmt(got.coins), name: tr('PRIZE_COINS') });
  return out;
}

/** 入口开没开（home.json 的 open）；测试包开了「全部开放」、网页试玩时一律开着（App.openAll） */
export function gateOpen(id: Home.GateId): boolean {
  return App.openAll || Home.isOpen(App.config.home, App.save.data, id);
}

/** 入口开没开、红点亮不亮 */
export function sideState(id: SideId): { open: boolean; dot: boolean; at: number } {
  const c = App.config.home;
  const s = App.save.data;
  const open = gateOpen(id);
  const day = today();
  let dot = false;
  if (open) {
    if (id === 'gift') dot = Home.giftOpened(s, day) < c.gift.length;
    else dot = !Home.marketSeen(s, day);
  }
  return { open, dot, at: c.open[id] };
}

/** Tapped a left-column key: open ones go to their page; closed ones say how many levels to go */
export async function openSide(id: SideId): Promise<void> {
  const st = sideState(id);
  if (!st.open) {
    // 说还差几关，不说「第几关」（用户 2026-12-08：只写等级几看不懂）
    const left = Math.max(1, st.at - App.save.data.level);
    ui.toast(left === 1 ? tr('H_LOCK_LEFT_1') : tr('H_LOCK_LEFT', left));
    return;
  }
  if (ui.currentName !== 'home') return;
  ui.go(id);
}

/** The daily gift was claimed in this launch (every-launch mode: claimable again after the next app restart) */
let claimedThisLaunch = false;
/** Set once home popped the daily gift in this launch (it pops by itself once per launch) */
let shownThisLaunch = false;

/** Every-launch mode for this build (`dailyGiftEveryLaunch` in home.json, builds with ads only; core/meta/home.ts) */
function everyLaunch(): boolean {
  return Home.dailyGiftEveryLaunch(App.config.home, adsOn());
}

/**
 * Arrived on home: pop the daily gift at most once per app launch, if claimable (in this launch, or today in once-a-day mode).
 * Owner 2026-12-10 evening: closed without the ad, it comes back only after a real app restart, not on later home arrivals or
 * coming back from background. Not during robot play, over another popup, or once we already left home (then a later arrival
 * of the same launch pops it)
 */
export async function arriveHome(changed: () => void): Promise<void> {
  changed();
  // The cloud may still answer with another save, and a gift taken now would be lost with this one
  while (App.save.cloudWaiting && ui.currentName === 'home') await new Promise((done) => setTimeout(done, 500));
  const c = App.config.home;
  const s = App.save.data;
  if (App.flags.autoplay || ui.currentName !== 'home' || popupCount() > 0) return;
  if (!Home.dailyGiftAsk(s, c, today(), everyLaunch(), claimedThisLaunch, shownThisLaunch)) return;
  shownThisLaunch = true;
  dailyGiftPopup(changed);
}

// ---------------------------------------------------------------- Daily gift popup

/** 每次重画都绑定当时的日期。旧按钮、迟到的广告和已关的弹窗不能领新一天的奖励 */
interface DailyPanel {
  body: Node;
  day: number;
  current(): boolean;
  close(): void;
  refresh(): void;
}

/** 底座的弹窗（ui/popup.ts）；每秒看一次：过了零点重画，存档整个换了（云存档拉下来）就关掉 */
function dailyPanel(w: number, h: number, title: string, changed: () => void, draw: (panel: DailyPanel) => void, onClose?: () => void): void {
  const save = App.save.data;
  let open = true;
  const p = openPopup({
    w,
    h,
    title,
    onClose: () => {
      open = false;
      onClose?.();
    },
  });
  const body = box('content', p.body);
  let drawnDay = -1;
  const checkDate = (): void => {
    if (!open) return;
    if (App.save.data !== save) {
      p.close();
      changed();
      return;
    }
    if (today() !== drawnDay) {
      refresh();
      changed();
    }
  };
  const refresh = (): void => {
    const day = today();
    drawnDay = day;
    body.destroyAllChildren();
    const current = (): boolean => {
      if (!open) return false;
      checkDate();
      return open && drawnDay === day;
    };
    draw({ body, day, current, close: p.close, refresh });
  };
  refresh();
  tween(p.body).repeatForever(tween(p.body).delay(1).call(checkDate)).start();
}

/** Popup height, reward card size */
/** Popup size (owner 2026-12-10: 680×820 nearly filled the screen) and the combo card in it */
const DG_W = 560;
const DG_H = 640;
const DG_CARD_W = 480;
const DG_CARD_H = 200;

/** Rewards on the card: big icon, big amount below, side by side */
function bigReward(parent: Node, r: Home.Reward, w: number, y: number): void {
  const list = rewardParts(r);
  const cw = Math.min(w / Math.max(1, list.length), 200);
  const is = Math.min(110, cw - 30);
  list.forEach((it, i) => {
    const x = (i - (list.length - 1) / 2) * cw;
    const icon = img(parent, it.icon, is, is, 'icon');
    at(icon, x, y + 14);
    fx.popIn(icon, 0.12 + i * 0.08, 0.3);
    const l = text(parent, it.amount, 40, { color: COLOR.white });
    fit(l, cw - 10, 40, 24);
    at(l.node, x, y - is / 2 - 16);
  });
}

/**
 * Daily gift (docs/01 §3.1; owner 2026-12-10: replaces the 7-day sign-in in every game). Scaffold popup, top to bottom:
 * a gift box with a glow, a gold card with the combo (coins + boosters, picked by date and claim number), a small grey
 * "once a day" line only in once-a-day mode,
 * and one button: with ads the yellow video "Claim" (the only one, breathing; the gift needs the ad), without ads a green "Claim".
 * Already claimed (claimed elsewhere while open) shows a grey "Claimed". Across midnight it redraws for the new day
 */
export function dailyGiftPopup(changed: () => void): void {
  const c = App.config.home;
  const s = App.save.data;
  const offer = new AdOffer('rv_daily_gift');
  dailyPanel(
    DG_W,
    DG_H,
    tr('DAILY_GIFT_TITLE'),
    changed,
    (panel) => {
      const { day, body } = panel;
      const repeat = everyLaunch();
      const can = Home.dailyGiftCanClaim(s, day, repeat);
      const n = Home.dailyGiftClaims(s, day);
      const idx = Home.dailyGiftIndex(c, day, n);
      const top = DG_H / 2;

      // ---- gift box
      const gy = top - 150;
      at(halo(body, 180, true), 0, gy);
      const box0 = img(body, 'icon/gift', 120, 120, 'gift');
      at(box0, 0, gy);
      if (can) fx.breathe(box0, 0.05, 1.3);

      // ---- today's combo
      const cy = gy - 60 - 20 - DG_CARD_H / 2;
      const card = slice(body, can ? 'kit/cell_gold' : 'kit/row', DG_CARD_W, DG_CARD_H, 'card');
      at(card, 0, cy);
      if (can) at(halo(card, 260, true), 0, -6);
      const holder = box('reward', card);
      bigReward(holder, Home.dailyGiftOf(c, day, n), DG_CARD_W - 60, 12);
      if (!can) opacity(holder).opacity = 150;

      // ---- "once a day" only in once-a-day mode (every-launch mode has no limit to state)
      const ny = cy - DG_CARD_H / 2 - 35;
      if (!repeat) {
        const note = text(body, tr('DAILY_GIFT_ONCE'), 30, { color: COLOR.gray });
        fit(note, DG_CARD_W, 30, 20);
        at(note.node, 0, ny);
      }

      // ---- button
      const by = ny - 80;
      if (!can) {
        at(button(body, { color: 'green', w: 360, h: 92, label: tr('UI_CLAIMED'), enabled: false }).node, 0, by);
        return;
      }
      let busy = false;
      const claim = (): void => {
        if (!panel.current()) return;
        const got = Home.claimDailyGift(s, c, today(), idx, day, repeat);
        if (!got) return panel.refresh();
        claimedThisLaunch = true;
        // daily gift days count for the signin_7 achievement (docs/01 §4.14)
        Honors.check();
        App.save.write();
        panel.close();
        changed();
        rewardPopup(gotItems(got), { onClose: changed, fly: got.coins > 0 });
      };
      const hasAds = offer.on();
      const take = button(body, {
        color: hasAds ? 'yellow' : 'green',
        w: 400,
        h: 96,
        icon: hasAds ? 'kit/ic_video' : undefined,
        label: tr('UI_CLAIM'),
        onTap: async () => {
          if (busy || !panel.current()) return;
          if (!hasAds) return claim();
          busy = true;
          const ok = await watchAd('rv_daily_gift');
          busy = false;
          if (ok) claim();
        },
      });
      at(take.node, 0, by);
      fx.breathe(take.node, 0.04, 1.2);
    },
    () => offer.end(),
  );
}
