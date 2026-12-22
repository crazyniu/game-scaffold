// The moment before an interstitial (ads.json `leadSeconds`), spent on the change of page with the screen locked: it keeps the ad from coming up
// under a finger that is still tapping "Next".

/** What it needs from the app; each call returns the function that takes it back. game/flow.ts passes the engine's timer and events */
export interface LeadHost {
  /** Runs fn once after so many seconds, never at once */
  timer(seconds: number, fn: () => void): () => void;
  /** Runs fn every time the app goes to the background */
  onHide(fn: () => void): () => void;
  /** Runs fn every time the app is back in front */
  onShow(fn: () => void): () => void;
}

/**
 * true = the time is over, show the ad. false = the player left meanwhile: no ad. That answer comes only when the player is back,
 * because the caller goes on with it, and a level started in the background plays its music there.
 */
export function leadIn(seconds: number, host: LeadHost): Promise<boolean> {
  return new Promise((resolve) => {
    const stopTimer = host.timer(seconds, () => {
      offHide();
      resolve(true);
    });
    const offHide = host.onHide(() => {
      stopTimer();
      offHide();
      const offShow = host.onShow(() => {
        offShow();
        resolve(false);
      });
    });
  });
}
