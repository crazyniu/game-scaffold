// The back key of Android (and Escape in a web debug build): one press, one step. Which step is decided here; ui/shell.ts does it.
//
// - Something is running that must not be left halfway: nothing. That is the loading page, a purchase or an ad on its way, a change of level
//   (ui.busy). A full-screen ad has the key to itself, the game does not hear it.
// - A popup is open: the top one closes, as with its X. One without an X stays: it wants an answer.
// - Home, the first page: the app goes to the background, as the system does it; nothing is asked.
// - Any other page: its Back key. On the level page that opens Pause.

export interface BackState {
  /** The loading page still lies over everything, or nothing is open yet */
  loading: boolean;
  /** Taps are locked: purchase, ad, change of page (ui.busy) */
  busy: boolean;
  /** The top popup: 'none' open, closes with an 'x', or 'must' be answered */
  popup: 'none' | 'x' | 'must';
  /** The open page is home */
  home: boolean;
}

export type BackStep = 'nothing' | 'close-popup' | 'leave-app' | 'page-back';

export function backStep(s: BackState): BackStep {
  if (s.loading || s.busy || s.popup === 'must') return 'nothing';
  if (s.popup === 'x') return 'close-popup';
  return s.home ? 'leave-app' : 'page-back';
}
