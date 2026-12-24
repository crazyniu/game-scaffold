// Robot play (scaffold devtools, docs/10 §9.1; test mode only: settings -> Level Lab -> "robot play from this level").
// From that level on the robot taps each level's reference route like a person (random pauses, game/gameView.ts), with no
// text and no button on screen (recordings and streams). After a win the result page plays out and the robot taps "Next"
// through Flow.afterResult like a person, so gift popups and interstitials show by the real rules (the mock interstitial
// closes itself after 1.5 s); a loss replays the level without the recovery offer; after the last level it goes home.
// Stop: pause -> home. Launch parameters ?autoplay=1&level=N&autoTo=M (./run.sh auto N M) take the same path.
// Debug-only: labels are written in place, not in the localization table.
import { clampLevel, keypadValue, typeKey } from '../core/labNav';
import { App } from '../services/app';
import { COLOR, at, button, text } from '../ui/kit';
import { closeAllPopups, openPopup } from '../ui/popup';
import { ui } from '../ui/shell';

/** Robot play from `level` (the lab's "robot play from this level") */
export function start(level: number): void {
  const s = App.save.data;
  const id = clampLevel(level, App.config.levelCount);
  // On real progress the level may not be unlocked yet: like the ?level= launch parameter, move progress there (test mode only)
  if (id > s.level) {
    s.level = id;
    App.save.write();
  }
  App.flags.autoplay = true;
  App.flags.autoTo = 0;
  closeAllPopups();
  ui.go('game', { level: id });
}

/** The keypad's keys, left to right and top to bottom (删 delete, 去 go: core/labNav.ts typeKey) */
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '删', '0', '去'] as const;

/**
 * Numeric keypad (debug, drawn here rather than the system input box: Cocos's EditBox puts the digits outside the box on the
 * web). "去" calls back with a number in 1..max
 */
export function keypad(max: number, done: (v: number) => void): void {
  let typed = '';
  const p = openPopup({ w: 560, h: 640, title: '第几关' });
  const shown = text(p.body, '', 52, { color: COLOR.navy });
  at(shown.node, 0, 230);
  const show = () => (shown.string = typed || `（1–${max}）`);
  show();
  KEYS.forEach((k, i) => {
    const b = button(p.body, {
      color: k === '去' ? 'green' : 'blue',
      w: 150,
      h: 96,
      label: k,
      fontSize: 40,
      onTap: () => {
        if (k === '去') {
          const v = keypadValue(typed, max);
          p.close();
          if (v !== null) done(v);
          return;
        }
        typed = typeKey(typed, k);
        show();
      },
    });
    at(b.node, ((i % 3) - 1) * 165, 110 - Math.floor(i / 3) * 110);
  });
}
