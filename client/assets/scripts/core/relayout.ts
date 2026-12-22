// May the screen be laid out again right now? Asked every second after the window changed size (foldable, split screen, a desktop
// window; Boot.watchScreen). A level under an open popup stands still, so it follows the window at once: waiting for the popup to close
// left the level behind the pause and the lose popup at the old size (Car Jam, 2026-12-22).

export interface ShellNow {
  popups: number;
  /** A shade over everything: an ad, a level being read */
  busy: boolean;
  /** The open page: can it be laid out now, and also with popups over it */
  page: { ready: boolean; underPopups: boolean } | null;
}

export function mayRelayout(s: ShellNow): boolean {
  if (s.busy) return false;
  if (!s.page) return s.popups === 0;
  return s.page.ready && (s.popups === 0 || s.page.underPopups);
}

export interface LevelNow {
  status: 'playing' | 'won' | 'lost';
  /** A popup stands over the level: pause, revive, lose, buy a booster */
  covered: boolean;
  /** Pieces still fly or vanish */
  moving: boolean;
  ended: boolean;
  paused: boolean;
  /** The lesson of a new booster or the banner of a hard level is on */
  showing: boolean;
}

export function levelMayRelayout(l: LevelNow): boolean {
  // Won: the celebration runs, the result page comes by itself
  if (l.moving || l.status === 'won') return false;
  return l.covered || (l.status === 'playing' && !l.ended && !l.paused && !l.showing);
}
