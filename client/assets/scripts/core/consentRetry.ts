// Asking for the ad consent again after it failed (docs/10 §5). The app asks once at the start; without an answer from Google no ad may be
// requested, so a failed question must not wait for the next start. Asking is silent. What the player would see (the consent form, iOS's
// tracking question) waits until no level is on the screen. The native side only does what it is told here: one question at a time.

/** Pause before the next try in seconds: the first one, doubled after each failure up to the longest */
export const PAUSE_FIRST = 15;
export const PAUSE_LONGEST = 300;
/** Network back and app in front often come together, and a weak network comes and goes: so many seconds between two tries they cause */
export const WAKE_GAP = 5;

/** What became of a question that failed: answered later in the same launch, still open, or only its form still waits for a calm moment */
export interface ConsentReport {
  result: 'late' | 'none' | 'waiting';
  /** Consent from an earlier session let ads load all the same */
  ads: boolean;
  /** The phone had a network when the last try failed: then something else keeps Google out of reach (ad blocker, DNS) */
  online: boolean;
  /** Since the first failure */
  seconds: number;
}

/** What it needs from the app; platform/platformNative.ts passes the native bridge */
export interface ConsentHost {
  /** Asks again, showing nothing. The end comes back as `failed`, `waiting` or `settled` */
  ask(): void;
  /** Shows what waits. The end comes back the same way */
  show(): void;
  /** An ad that may be requested is not there */
  missing(): boolean;
  /** Requests the missing ads now instead of after the pause of their last failure */
  reload(): void;
  /** No level on the screen, no popup, no ad */
  calm(): boolean;
  online(): boolean;
  report(r: ConsentReport): void;
}

/** All times in seconds of one clock that only goes forward */
export class ConsentRetry {
  /** The native side asks by itself at the start */
  private state: 'asking' | 'failed' | 'waiting' | 'settled' = 'asking';
  private pause = 0;
  private next = 0;
  private askedAt = -WAKE_GAP;
  private reloadedAt = -WAKE_GAP;
  /** Woken while a question was out: if that one fails, the next comes soon */
  private again = false;
  /** The network at the last look; null = not looked lately */
  private net: boolean | null = null;
  private tries = 0;
  private failedAt = 0;
  private ads = false;
  private online = false;
  private told = false;

  constructor(private readonly host: ConsentHost) {}

  /** The question or its form ended with an error. ads: consent from an earlier session allows ads */
  failed(now: number, ads: boolean): void {
    if (this.tries === 0) this.failedAt = now;
    this.tries++;
    this.ads = ads;
    this.online = this.host.online();
    this.state = 'failed';
    if (this.again) {
      this.pause = 0;
      this.next = now + WAKE_GAP;
    } else {
      this.pause = this.pause === 0 ? PAUSE_FIRST : Math.min(PAUSE_LONGEST, this.pause * 2);
      this.next = now + this.pause;
    }
    this.again = false;
  }

  /** Answered, but there is something to show first: it is loaded and waits */
  waiting(): void {
    this.state = 'waiting';
    this.again = false;
  }

  settled(now: number): void {
    this.state = 'settled';
    this.again = false;
    this.pause = 0;
    if (this.tries > 0) this.tell('late', now);
    this.tries = 0;
  }

  /** The network is back or the app is in front again. Asks with the next tick, so that several of these at once ask once */
  wake(now: number): void {
    if (this.state === 'asking') this.again = true;
    if (this.state === 'failed') {
      this.pause = 0;
      this.next = Math.min(this.next, Math.max(now, this.askedAt + WAKE_GAP));
    }
    if (now - this.reloadedAt < WAKE_GAP || !this.host.missing()) return;
    this.reloadedAt = now;
    this.host.reload();
  }

  /** About once a second while the app is in front */
  tick(now: number): void {
    if (this.state === 'failed' || this.host.missing()) {
      const up = this.host.online();
      const back = this.net === false && up;
      this.net = up;
      if (back) this.wake(now);
    } else this.net = null;
    if (this.state === 'waiting' && this.host.calm()) {
      this.state = 'asking';
      this.host.show();
    } else if (this.state === 'failed' && now >= this.next) {
      this.state = 'asking';
      this.askedAt = now;
      this.host.ask();
    }
  }

  /** The app goes to the background, perhaps for good: what is still open is told, once a launch */
  leave(now: number): void {
    if (this.tries === 0 || this.told) return;
    this.told = true;
    this.tell(this.state === 'waiting' ? 'waiting' : 'none', now);
  }

  /** One line for the ad test page */
  status(now: number): string {
    if (this.state !== 'failed') return this.state;
    return `failed ${this.tries}x, again in ${Math.max(0, Math.ceil(this.next - now))} s, ${this.online ? 'online' : 'offline'}`;
  }

  private tell(result: ConsentReport['result'], now: number): void {
    this.host.report({ result, ads: this.ads, online: this.online, seconds: Math.round(now - this.failedAt) });
  }
}
