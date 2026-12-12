// Result page after a win (docs/09 "Result"), Animal Out's win screen (owner 2026-12-12: the scaffold's result page and its logic
// are Animal Out's; it replaced the white card with stars, chest and cards). Full-screen warm sky (winTitle.ts), "GREAT!" dropping
// letter by letter, the level's coins ("+N", combo coins as a "COMBO +N" pill beside it), the cheering heroes, the bar to the
// next progress chest (economy.json `milestones`); buttons at the bottom: a big yellow "watch an ad, get xN" (rv_double_coin,
// `winAdTimes`) on top, under it a blue Home key (icon only) and a green "Next". A banner (bn_result) below when one fits.
// Leaving by "Next" may show an interstitial (Flow.afterResult; never on Home). The flash and confetti cannons play in the level
// (gameView.celebrate) before this page; here only a little confetti behind the title.
import { Node, Vec3 } from 'cc';
import * as Milestones from '../core/meta/milestones';
import { App } from '../services/app';
import { sfx } from '../services/audio';
import { BANNER_GAP, bannerTop, hideBanner, showBanner } from '../ui/banner';
import * as fx from '../ui/fx';
import { coinBar, textPill } from '../ui/glass';
import { tr } from '../ui/i18n';
import { at, box, Btn, button, Capsule, COLOR, fit, fmtCoins, hex, img, opacity, progressBar, sizeOf, text, textWidth } from '../ui/kit';
import { AdOffer, watchAd } from '../ui/popups';
import { Screen } from '../ui/screen';
import { Page } from '../ui/shell';
import * as Flow from './flow';
import { winSky, winTitle, winTitleH } from './winTitle';

/** Width of "GREAT!" (winTitle.ts); delay before the won cards are revealed (letters landed) */
const TITLE_W = 640;
const PRIZE_DELAY = 1.0;
/** The middle group (title, coins, heroes, bar) in design units, scaled down as a whole on short screens */
const GROUP_TOP = 210;
const GROUP_BOTTOM = -790;
/** Bottom button row: centre above the screen bottom when there is no banner, half height */
const ROW_UP = 150;
const ROW_HALF = 46;
/** The heroes (game_ui.json homeDeco.hero, the game's mascot and friends): main size, side size, hop height */
const HERO = 300;
const HERO_SIDE = 170;
const HOP = 36;

export class ResultPage extends Page {
  private d!: Flow.WinData;
  /** "Watch an ad" exposure: one per visit */
  private offer = new AdOffer('rv_double_coin');
  private winAds = new WeakMap<Flow.WinData, 'watching' | 'claimed'>();
  private visible = false;
  private drawId = 0;

  build(): void {}

  override back(): boolean {
    void Flow.afterResult(this.d, false);
    return false;
  }

  override hide(): void {
    this.visible = false;
    hideBanner();
    this.offer.end();
  }

  /** The ad button stays lit whether or not an ad is loaded (a tap waits with a spinner) */
  override adsChanged(): void {}

  override show(arg?: unknown): void {
    this.offer.end();
    this.d = arg as Flow.WinData;
    this.visible = true;
    this.draw();
  }

  /** Window changed: draw again without the reveal of cards */
  override relayout(): boolean {
    this.draw(true);
    return true;
  }

  private draw(again = false): void {
    const drawId = ++this.drawId;
    const d = this.d;
    const r = d.result;
    const s = App.save.data;
    const eco = App.config.eco;
    this.node.destroyAllChildren();
    const o = box('content', this.node, Screen.W, Screen.H);
    if (!again) sfx('win');
    winSky(o, again ? 0 : 0.25);

    // coin bar top left (as on home): the ad's extra coins fly here
    const purse = coinBar(o, fmtCoins(s.coins));
    at(purse.node, Screen.left + 24 + sizeOf(purse.node).w / 2, Screen.top - 64 + Screen.lift);

    // buttons: the big ad button above, Home + Next below (Animal Out owner 2026-12-07: the ad button prominent on top)
    const got = r.coins;
    const times = Math.max(2, Math.round(eco.winAdTimes ?? eco.adCoinMultiplier));
    const adState = this.winAds.get(d);
    const extra = got * (times - 1);
    const earned = adState === 'claimed' ? got + extra : got;
    const double = got > 0 && !App.flags.autoplay && this.offer.on();
    const bn = bannerTop(d.level);
    const rowB = Math.max(Screen.bottom + ROW_UP, bn === null ? -Infinity : bn + BANNER_GAP + ROW_HALF);
    if (bn !== null) showBanner('bn_result');
    else hideBanner();
    const rowA = double ? rowB + ROW_HALF + 18 + 58 : rowB;
    const buttonsTop = rowA + (double ? 58 : ROW_HALF);

    // title, coins, heroes, bar: one group centred between the top bar and the buttons, scaled down on short screens
    const g = box('win', o);
    const roomTop = Screen.top - 104 + Screen.lift;
    const roomBottom = buttonsTop + 24;
    const k = Math.min(1, (roomTop - roomBottom) / (GROUP_TOP - GROUP_BOTTOM));
    at(g, 0, (roomTop + roomBottom) / 2 - ((GROUP_TOP + GROUP_BOTTOM) / 2) * k);
    g.setScale(k, k, 1);
    if (!again) fx.confetti(o, 0, g.position.y + 20 * k, 60);

    // rays behind the heroes
    const rays = fx.rays(g, 820);
    at(rays, 0, -400);
    opacity(rays).opacity = 90;
    this.heroes(g, again);

    const head = winTitle(g, TITLE_W);
    at(head, 0, -winTitleH(TITLE_W) / 2);

    // the level's coins: coin + "+N"; combo coins also as a small "COMBO +N" pill on the right
    const line = box('coins', g);
    at(line, 0, -184);
    const coinW = 112;
    const coin = img(line, 'icon/coin', coinW, coinW, 'coin');
    const plus = text(line, r.rewarded ? `+${earned}` : tr('UI_REPLAY_NO_REWARD'), r.rewarded ? 84 : 40, { outline: hex('#5A2C08'), sharp: 2 });
    const bonus = r.coins_combo + r.coins_best;
    let tag: Node | null = null;
    if (bonus > 0) {
      tag = textPill(line, 'skin/f_hud', `${tr('WIN_COMBO')} +${bonus}`, 26, 50, 320, 0, { color: COLOR.yellow });
      if (!again) fx.popIn(tag, 0.55, 0.3);
    }
    const lineUp = (): void => {
      const pw = textWidth(plus);
      const tw = tag ? sizeOf(tag).w : 0;
      const total = coinW + 12 + pw + (tag ? 18 + tw : 0);
      let x = -total / 2;
      at(coin, x + coinW / 2, -2);
      x += coinW + 12;
      at(plus.node, x + pw / 2, 2);
      x += pw + 18;
      if (tag) at(tag, x + tw / 2, -2);
    };
    lineUp();

    // bar to the next progress chest: a first clear counts this level; a replay shows where the save is (no chest)
    const prog = Milestones.progress(eco, r.level_up ? d.level : s.level - 1);
    if (!r.level_up) prog.got = false;
    if (prog.need > 0) {
      const y = -680;
      const bar = progressBar(g, 520, 56, 'green');
      bar.set(prog.have / prog.need);
      at(bar.node, -40, y);
      at(text(bar.node, `${prog.have}/${prog.need}`, 34).node, 0, 2);
      const chest = img(g, prog.got ? 'icon/chest_open' : 'icon/chest', 150, 150, 'chest');
      at(chest, 262, y + 12);
      const left = prog.need - prog.have;
      const tip = prog.got ? `+${r.milestone}` : left === 1 ? tr('WIN_CHEST_IN_1') : tr('WIN_CHEST_IN', left);
      const tl = text(g, tip, 36, { outline: COLOR.navy });
      fit(tl, 560, 36, 22);
      at(tl.node, 0, y - 74);
      if (prog.got && !again) fx.punch(chest, 1.3, 0.3);
    }

    // buttons (the scaffold's flat buttons). The breathing one sits in a shell: the button scales itself when pressed
    const next = box('next', o);
    at(next, 63, rowB);
    button(next, { color: 'green', w: 314, h: 92, label: tr('WIN_NEXT'), fontSize: 40, onTap: () => void Flow.afterResult(d, true) });
    const home = button(o, { color: 'blue', w: 112, h: 92, icon: 'clay/ic_home', iconSize: 50, onTap: () => void Flow.afterResult(d, false) });
    at(home.node, -164, rowB);

    // cards won (combo cards, chest cards when a game turns those on) flip after the title has landed; the bot then taps Next
    const reveal = (): void => Flow.revealPending(d.cards.splice(0), () => Flow.autoNext(d));
    if (!again) fx.delay(o, PRIZE_DELAY, reveal);

    if (!double) {
      fx.breathe(next, 0.035, 1.2);
      return;
    }
    const shell = box('double', o);
    at(shell, 0, rowA);
    fx.breathe(shell, 0.04, 1.2);
    const ad: Btn = button(shell, {
      color: 'yellow',
      w: 440,
      h: 116,
      icon: 'kit/ic_video',
      label: tr('WIN_TIMES', times),
      fontSize: 48,
      onTap: async () => {
        if (!ad.enabled || this.winAds.has(d)) return;
        this.winAds.set(d, 'watching');
        ad.setEnabled(false);
        let watched = false;
        try {
          watched = await watchAd('rv_double_coin');
        } finally {
          const grant = watched && App.save.data === s;
          if (grant) {
            this.winAds.set(d, 'claimed');
            s.coins += extra;
            App.save.write();
          } else {
            this.winAds.delete(d);
          }
          if (this.visible && this.d === d) {
            if (drawId !== this.drawId) {
              this.draw(true);
            } else if (!grant) {
              ad.setEnabled(true);
            } else {
              showClaimed();
              fx.countUp(plus, got, got + extra, 0.6, (v) => `+${v}`);
              fx.delay(o, 0.65, lineUp);
              this.flyToPurse(o, g, line, coin, purse, fmtCoins(s.coins));
            }
          }
        }
      },
    });
    const showClaimed = (): void => {
      ad.setEnabled(false);
      fx.stop(shell);
      shell.setScale(1, 1, 1);
      if (ad.icon) ad.icon.active = false;
      ad.setLabel(`+${extra}`);
    };
    if (adState === 'claimed') showClaimed();
    else if (adState === 'watching') ad.setEnabled(false);
  }

  /**
   * The cheering heroes (placeholder: the home hero cards from game_ui.json homeDeco.hero; a game puts its mascot here,
   * Animal Out has a 3D cow waving with four animals of the level): the first in the middle, the rest at its sides, all hopping
   */
  private heroes(g: Node, still: boolean): void {
    const list = App.config.ui.homeDeco.hero;
    if (list.length === 0) return;
    const crew = box('heroes', g);
    at(crew, 0, -450);
    const place: [number, number, number][] = [
      [0, 0, HERO],
      [-230, -40, HERO_SIDE],
      [230, -40, HERO_SIDE],
    ];
    // sides first, the main hero in front
    for (let i = place.length - 1; i >= 0; i--) {
      const h = list[i];
      if (!h) continue;
      const [x, y, size] = place[i];
      const n = box(`hero${i}`, crew);
      at(n, x, y);
      img(n, `card/${h[0]}`, size, size, 'art');
      fx.bob(n, HOP * (size / HERO), 0.9 + i * 0.13, i * 0.3);
    }
    if (!still) fx.popIn(crew, 0.15, 0.35);
  }

  /** The ad's extra coins fly from the big coin into the coin bar; the number follows when they land */
  private flyToPurse(o: Node, g: Node, line: Node, coin: Node, purse: Capsule, total: string): void {
    const k = g.scale.x;
    const from = new Vec3(g.position.x + (line.position.x + coin.position.x) * k, g.position.y + (line.position.y + coin.position.y) * k, 0);
    const pi = purse.icon ? purse.icon.position : Vec3.ZERO;
    const to = new Vec3(purse.node.position.x + pi.x, purse.node.position.y + pi.y, 0);
    const count = 8;
    for (let i = 0; i < count; i++) {
      const c = img(o, 'icon/coin', 48, 48, 'flycoin');
      at(c, from.x + (Math.random() - 0.5) * 70, from.y + (Math.random() - 0.5) * 50);
      fx.flyArc(c, to.x, to.y, 0.5 + i * 0.05, 90, 'quadIn', () => {
        c.destroy();
        if (purse.icon?.isValid) fx.punch(purse.icon, 1.25, 0.14);
        if (i === 0) sfx('coin');
        if (i === count - 1 && purse.node.isValid) purse.set(total);
      });
    }
  }
}
