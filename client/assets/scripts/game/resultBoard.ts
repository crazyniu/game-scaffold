// Result layout "board" (owner 2026-12-12, in the look of the popups): the page background, a popup board with the
// "Level Clear!" title on its top edge holding the main hero, the level's coins and the next progress chest (one inset each); under
// the board the big "watch an ad, get xN" button, then Home and Next. Frame, title and buttons follow the UI theme.
import { Node } from 'cc';
import * as fx from '../ui/fx';
import { coinBar, coinBarLead, pageBg } from '../ui/glass';
import { tr } from '../ui/i18n';
import * as Milestones from '../core/meta/milestones';
import { App } from '../services/app';
import { at, box, Btn, button, fit, fmtCoins, img, inkOf, progressBar, sizeOf, slice, text, textWidth } from '../ui/kit';
import { boardFrame } from '../ui/popup';
import { Screen } from '../ui/screen';
import { flyToPurse, heroes } from './resultSky';
import type { ResultCtx, ResultStyle } from './resultStyles';

/** Board size; gap between the board and the buttons */
const BOARD_W = 640;
const BOARD_H = 700;
const BOARD_GAP = 40;
/** Inside the board (y from its centre): the main hero, then the coins inset and the next-chest inset */
const HERO_Y = 198;
const HERO_SCALE = 0.55;
const INSET_W = 540;
const INSET_H = 138;
const COINS_Y = -55;
const CHEST_Y = -220;
const CHEST = 112;
const BAR_W = 330;
const BAR_H = 44;
/** Bottom button row half height; the ad button's half height and its gap above the row */
const ROW_HALF = 50;
const AD_HALF = 60;
const AD_GAP = 22;

export const BOARD_RESULT: ResultStyle = { id: 'board', name: '面板（弹窗样式）', draw };

function draw(o: Node, c: ResultCtx): void {
  const r = c.d.result;
  const got = r.coins;
  const extra = got * (c.times - 1);
  const claimed = c.adState === 'claimed';
  const earned = claimed ? got + extra : got;
  pageBg(o);

  const purse = coinBar(o, fmtCoins(c.coins));
  at(purse.node, Screen.left + 24 + coinBarLead() + sizeOf(purse.node).w / 2, Screen.top - 64 + Screen.lift);

  const rowB = c.rowB;
  const rowA = c.double ? rowB + ROW_HALF + AD_GAP + AD_HALF : rowB;
  const buttonsTop = rowA + (c.double ? AD_HALF : ROW_HALF);

  // the board between the coin bar and the buttons, scaled down as a whole on short screens
  const roomTop = Screen.top - 150 + Screen.lift;
  const roomBottom = buttonsTop + BOARD_GAP;
  const k = Math.min(1, (roomTop - roomBottom) / (BOARD_H + 80));
  const b = box('board', o, BOARD_W, BOARD_H);
  at(b, 0, (roomTop + roomBottom) / 2 - 30 * k);
  b.setScale(k, k, 1);
  boardFrame(b, BOARD_W, BOARD_H, tr('WIN_TITLE'));
  if (!c.again) {
    fx.popIn(b, 0.05, 0.3);
    fx.confetti(o, 0, b.position.y + BOARD_H * 0.4 * k, 50);
  }

  // the main hero only (the side ones crowd the board), then two dark insets of the same size: coins, next chest
  heroes(b, c.again, HERO_Y, HERO_SCALE, 1);

  const coinsBox = slice(b, 'skin/f_inset', INSET_W, INSET_H, 'coinsInset');
  at(coinsBox, 0, COINS_Y);
  const line = box('coins', coinsBox);
  const bonus = r.coins_combo + r.coins_best;
  at(line, 0, bonus > 0 ? 14 : 0);
  const coinW = 84;
  const coin = img(line, 'icon/coin', coinW, coinW, 'coin');
  const plus = text(line, r.rewarded ? `+${earned}` : tr('UI_REPLAY_NO_REWARD'), r.rewarded ? 66 : 34, { sharp: 2 });
  const lineUp = (): void => {
    const pw = textWidth(plus);
    let x = -(coinW + 14 + pw) / 2;
    at(coin, x + coinW / 2, -2);
    x += coinW + 14;
    at(plus.node, x + pw / 2, 2);
  };
  lineUp();
  if (bonus > 0) {
    const combo = text(coinsBox, `${tr('WIN_COMBO')} +${bonus}`, 28, { color: inkOf(coinsBox).accent, sharp: 2 });
    at(combo.node, 0, -INSET_H / 2 + 26);
  }

  chestRow(b, c);
  const next = box('next', o);
  at(next, 66, rowB);
  button(next, { color: 'green', w: 330, h: ROW_HALF * 2, label: tr('WIN_NEXT'), fontSize: 42, onTap: () => c.next() });
  const home = button(o, { color: 'blue', w: 120, h: ROW_HALF * 2, icon: 'clay/ic_home', iconSize: 54, onTap: () => c.home() });
  at(home.node, -175, rowB);
  if (!c.double) {
    fx.breathe(next, 0.035, 1.2);
    return;
  }
  const shell = box('double', o);
  at(shell, 0, rowA);
  if (!c.adState) fx.breathe(shell, 0.04, 1.2);
  const ad: Btn = button(shell, {
    color: 'yellow',
    w: 470,
    h: AD_HALF * 2,
    icon: claimed ? undefined : 'kit/ic_video',
    label: claimed ? `+${extra}` : tr('WIN_TIMES', c.times),
    fontSize: 48,
    onTap: async () => {
      if (!ad.enabled || !(await c.watch()) || !ad.enabled) return;
      ad.setEnabled(false);
      fx.stop(shell);
      shell.setScale(1, 1, 1);
      if (ad.icon) ad.icon.active = false;
      ad.setLabel(`+${extra}`);
      fx.countUp(plus, got, got + extra, 0.6, (v) => `+${v}`);
      fx.delay(o, 0.65, lineUp);
      flyToPurse(o, b, line, coin, purse, fmtCoins(c.coins + extra), coinsBox);
    },
  });
  if (c.adState) ad.setEnabled(false);
}

/**
 * Next progress chest in its inset (economy.json `milestones`): the chest on the left, the "Reward in N levels" line over
 * a bar on the right. A first clear counts this level; a replay shows where the save is
 */
function chestRow(b: Node, c: ResultCtx): void {
  const r = c.d.result;
  const prog = Milestones.progress(App.config.eco, r.level_up ? c.d.level : App.save.data.level - 1);
  if (!r.level_up) prog.got = false;
  if (prog.need <= 0) return;
  const box2 = slice(b, 'skin/f_inset', INSET_W, INSET_H, 'chestInset');
  at(box2, 0, CHEST_Y);
  const chest = img(box2, prog.got ? 'icon/chest_open' : 'icon/chest', CHEST, CHEST, 'chest');
  at(chest, -INSET_W / 2 + 24 + CHEST / 2, 4);
  if (prog.got && !c.again) fx.punch(chest, 1.3, 0.3);
  const x = -INSET_W / 2 + 24 + CHEST + 20 + BAR_W / 2;
  const left = prog.need - prog.have;
  const tip = prog.got ? `+${r.milestone}` : left === 1 ? tr('WIN_CHEST_IN_1') : tr('WIN_CHEST_IN', left);
  const tl = text(box2, tip, 32);
  fit(tl, BAR_W, 32, 22);
  at(tl.node, x, 28);
  const bar = progressBar(box2, BAR_W, BAR_H, 'green');
  bar.set(prog.have / prog.need);
  at(bar.node, x, -26);
  at(text(bar.node, `${prog.have}/${prog.need}`, 28, { sharp: 2 }).node, 0, 2);
}
