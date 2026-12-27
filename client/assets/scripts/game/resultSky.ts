// The look of the result page (owner 2026-12-12: the scaffold's result page and its logic are Animal Out's); the rules are in result.ts.
// Full-screen warm sky (winTitle.ts), "GREAT!" dropping letter by letter, the level's coins ("+N", combo coins as a
// "COMBO +N" pill beside it), over the title the level's stars in games that have them (economy.json `stars`), the cheering heroes, the bar to the next progress chest (economy.json `milestones`); at the
// bottom Next and "watch an ad, get xN" in one row (game/resultKeys.ts).
import { Node, Sprite, Vec3, tween } from 'cc';
import * as Milestones from '../core/meta/milestones';
import { App } from '../services/app';
import { buzz, sfx } from '../services/audio';
import * as fx from '../ui/fx';
import { textPill } from '../ui/parts';
import { coinPill } from '../ui/keys';
import { tr } from '../ui/i18n';
import { at, box, Capsule, COLOR, fit, fmtCoins, hex, img, opacity, progressBar, setImg, sizeOf, text, textWidth } from '../ui/kit';
import { Screen } from '../ui/screen';
import { drawResultKeys, type ResultCtx } from './resultKeys';
import { winSky, winTitle, winTitleH } from './winTitle';

/** Width of "GREAT!" (winTitle.ts) */
const TITLE_W = 640;
/** The middle group (title, coins, heroes, bar) in design units, scaled down as a whole on short screens */
const GROUP_TOP = 210;
const GROUP_BOTTOM = -790;
/** When what comes in and how long it takes, seconds after the page opens: the coins roll up, the bar fills to the chest (keys: resultKeys.ts) */
const SHOW = { coins: 0.4, roll: 0.45, bar: 0.6, fill: 0.45 };
/** Room over the title for the stars, only in games with stars */
const STAR_ROW = 150;
/** The heroes (game_ui.json `heroes`, the game's mascot and friends): main size, side size, hop height */
const HERO = 300;
const HERO_SIDE = 170;
const HOP = 36;

export function drawResult(o: Node, c: ResultCtx): void {
  const r = c.d.result;
  winSky(o, c.again ? 0 : 0.25);

  // coin bar top left (as on home): the ad's extra coins fly here
  const purse = coinPill(o, fmtCoins(c.coins));

  const earned = c.adState === 'claimed' ? r.coins * c.times : r.coins;
  const buttonsTop = c.keys.next.y + c.keys.next.h / 2;

  // title, coins, heroes, bar: one group centred between the top bar and the buttons, scaled down on short screens
  const g = box('win', o);
  const roomTop = Screen.top - 104 + Screen.lift;
  const roomBottom = buttonsTop + 24;
  const top = GROUP_TOP + (r.stars ? STAR_ROW : 0);
  const k = Math.min(1, (roomTop - roomBottom) / (top - GROUP_BOTTOM));
  at(g, 0, (roomTop + roomBottom) / 2 - ((top + GROUP_BOTTOM) / 2) * k);
  g.setScale(k, k, 1);
  if (!c.again) fx.confetti(o, 0, g.position.y + 20 * k, 60);

  // rays behind the heroes
  const rays = fx.rays(g, 820);
  at(rays, 0, -400);
  opacity(rays).opacity = 90;
  heroes(g, c.again);

  const head = winTitle(g, TITLE_W);
  at(head, 0, -winTitleH(TITLE_W) / 2);

  if (r.stars) starRow(g, r.stars, c.again);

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
    if (!c.again) fx.popIn(tag, SHOW.coins + SHOW.roll, 0.3);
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
  if (!c.again) {
    fx.popIn(line, SHOW.coins, 0.28);
    if (r.rewarded && r.coins > 0) {
      fx.countUp(plus, 0, r.coins, SHOW.roll, (v) => `+${v}`, SHOW.coins + 0.1);
      fx.delay(line, SHOW.coins + 0.1, () => {
        sfx('coins');
        buzz('light');
      });
    }
  }

  chestBar(g, c, -680, c.again);

  drawResultKeys(o, c, (extra) => {
    fx.countUp(plus, r.coins, r.coins + extra, 0.6, (v) => `+${v}`);
    fx.delay(o, 0.65, lineUp);
    flyToPurse(o, g, line, coin, purse, fmtCoins(c.coins + extra));
  });
}

/** Three stars over the title, the middle one larger and higher; the won ones land one after the other */
function starRow(g: Node, won: number, still: boolean): void {
  [0, 1, 2].forEach((i) => {
    const size = i === 1 ? 168 : 132;
    const place = at(box(`star${i}`, g), (i - 1) * 160, GROUP_TOP + (i === 1 ? 72 : 46));
    place.angle = (1 - i) * 12;
    const star = (parent: Node, w: number, color: string): void => {
      img(parent, 'kit/star', w, (w * 116) / 120).getComponent(Sprite)!.color = hex(color);
    };
    star(place, size, '#6B3410');
    star(place, size * 0.84, '#B9814F');
    if (i >= won) return;
    const gold = box('won', place);
    star(gold, size * 0.84, '#FFC928');
    if (still) return;
    const delay = 0.5 + i * 0.22;
    fx.popIn(gold, delay, 0.28);
    fx.delay(place, delay, () => sfx('hit', i * 2));
  });
}

/**
 * Bar to the next progress chest (economy.json `milestones`), centred at y in g: a first clear counts this level; a replay
 * shows where the save is (no chest). The bar fills by this level, then the chest opens and says what was in it
 */
function chestBar(g: Node, c: ResultCtx, y: number, still: boolean, w = 520): void {
  const r = c.d.result;
  const prog = r.level_up ? Milestones.progress(App.config.eco, c.d.level) : Milestones.progress(App.config.eco, App.save.data.level - 1, false);
  if (prog.need <= 0) return;
  const bar = progressBar(g, w, 56, 'green');
  // A first clear fills the bar by this level
  const moves = !still && r.level_up;
  bar.set((prog.have - (moves ? 1 : 0)) / prog.need);
  at(bar.node, -40, y);
  at(text(bar.node, `${prog.have}/${prog.need}`, 34).node, 0, 2);
  const chest = img(g, 'icon/chest', 150, 150, 'chest');
  at(chest, w / 2 + 2, y + 12);
  const left = prog.need - prog.have;
  // Beside a chest that is about to open nothing is said until it does
  const tip = prog.got ? '' : left === 1 ? tr('WIN_CHEST_IN_1') : tr('WIN_CHEST_IN', left);
  const tl = text(g, tip, 36, { outline: COLOR.navy });
  fit(tl, w + 40, 36, 22);
  at(tl.node, 0, y - 74);
  const opened = (): void => {
    setImg(chest, 'icon/chest_open', 150, 150);
    tl.string = `+${r.milestone}`;
  };
  if (!moves) {
    if (prog.got) opened();
    return;
  }
  const f = { t: prog.have - 1 };
  tween(f)
    .delay(SHOW.bar)
    .to(SHOW.fill, { t: prog.have }, { easing: 'quadOut', onUpdate: () => bar.node.isValid && bar.set(f.t / prog.need) })
    .call(() => {
      if (!chest.isValid || !prog.got) return;
      opened();
      fx.punch(chest, 1.3, 0.3);
      fx.sparkle(g, chest.position.x, chest.position.y, 10, 110, COLOR.yellow);
      sfx('chest');
      buzz('medium');
    })
    .start();
}

/** The cheering heroes (pictures of game_ui.json `heroes`: home's hero and two friends): the first in the middle, the rest at its sides, all hopping */
function heroes(g: Node, still: boolean, y = -450): void {
  const list = App.config.ui.heroes;
  if (list.length === 0) return;
  const crew = box('heroes', g);
  at(crew, 0, y);
  const place: [number, number, number][] = [
    [0, 0, HERO],
    [-230, -40, HERO_SIDE],
    [230, -40, HERO_SIDE],
  ];
  // sides first, the main hero in front
  for (let i = place.length - 1; i >= 0; i--) {
    const h = list[i];
    if (!h) continue;
    const [x, hy, size] = place[i];
    const n = box(`hero${i}`, crew);
    at(n, x, hy);
    img(n, h, size, undefined, 'art');
    fx.bob(n, HOP * (size / HERO), 0.9 + i * 0.13, i * 0.3);
  }
  if (!still) fx.popIn(crew, 0.15, 0.35);
}

/** The ad's extra coins fly from the big coin into the coin bar; the number follows when they land */
function flyToPurse(o: Node, g: Node, line: Node, coin: Node, purse: Capsule, total: string): void {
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
