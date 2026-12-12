// Result layout "board" (owner 2026-12-12, in the look of the popups): the page background, a popup board with the
// "Level Clear!" title on its top edge holding the heroes, the level's coins and the bar to the next progress chest; under
// the board the big "watch an ad, get xN" button, then Home and Next. Frame, title and buttons follow the UI theme.
import { Node } from 'cc';
import * as fx from '../ui/fx';
import { coinBar, pageBg, textPill } from '../ui/glass';
import { tr } from '../ui/i18n';
import { at, box, Btn, button, COLOR, fmtCoins, img, sizeOf, text, textWidth } from '../ui/kit';
import { boardFrame } from '../ui/popup';
import { Screen } from '../ui/screen';
import { chestBar, flyToPurse, heroes } from './resultSky';
import type { ResultCtx, ResultStyle } from './resultStyles';

/** Board size; gap between the board and the buttons */
const BOARD_W = 640;
const BOARD_H = 700;
const BOARD_GAP = 40;
/** Bottom button row half height; the ad button's half height and its gap above the row */
const ROW_HALF = 50;
const AD_HALF = 60;
const AD_GAP = 22;

export const BOARD_RESULT: ResultStyle = { id: 'board', name: '面板（弹窗样式）', draw };

function draw(o: Node, c: ResultCtx): void {
  const r = c.d.result;
  const got = r.coins;
  pageBg(o);

  const purse = coinBar(o, fmtCoins(c.coins));
  at(purse.node, Screen.left + 24 + sizeOf(purse.node).w / 2, Screen.top - 64 + Screen.lift);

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

  heroes(b, c.again, 120, 0.72);

  // the level's coins, combo coins as a pill beside them
  const line = box('coins', b);
  at(line, 0, -110);
  const coinW = 96;
  const coin = img(line, 'icon/coin', coinW, coinW, 'coin');
  const plus = text(line, r.rewarded ? `+${got}` : tr('UI_REPLAY_NO_REWARD'), r.rewarded ? 72 : 36, { sharp: 2 });
  const bonus = r.coins_combo + r.coins_best;
  const tag = bonus > 0 ? textPill(line, 'skin/f_hud', `${tr('WIN_COMBO')} +${bonus}`, 24, 46, 280, 0, { color: COLOR.yellow }) : null;
  const lineUp = (): void => {
    const pw = textWidth(plus);
    const tw = tag ? sizeOf(tag).w : 0;
    let x = -(coinW + 12 + pw + (tag ? 16 + tw : 0)) / 2;
    at(coin, x + coinW / 2, -2);
    x += coinW + 12;
    at(plus.node, x + pw / 2, 2);
    x += pw + 16;
    if (tag) at(tag, x + tw / 2, -2);
  };
  lineUp();

  chestBar(b, c, -230, c.again, 440);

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
  const extra = got * (c.times - 1);
  at(shell, 0, rowA);
  fx.breathe(shell, 0.04, 1.2);
  const ad: Btn = button(shell, {
    color: 'yellow',
    w: 470,
    h: AD_HALF * 2,
    icon: 'kit/ic_video',
    label: tr('WIN_TIMES', c.times),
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
      flyToPurse(o, b, line, coin, purse, fmtCoins(c.coins + extra));
    },
  });
}
