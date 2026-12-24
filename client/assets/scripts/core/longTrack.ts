// One long sound (background music, sea) on one player that is created once, gets its clip once and is never stopped.
//
// On Android the engine hands an mp3 over 160 KB (bgm.mp3, surf.mp3) to a system player. `stop()`, another clip, or `play()` on a playing
// source destroys that player; destroyed while the system still prepares it (moments after play), two system threads wait for each other and
// the game thread never returns: frozen game, ANR at the next pause (docs/12 §8). Pausing never destroys. So the player only
// gets play() from paused and pause(), and two such calls stay HOLD_MS apart: `want` is what should be, `playing` what the engine was last told.

/** What it needs from the engine; services/audio.ts passes the AudioSource */
export interface LongPlayer {
  readonly playing: boolean;
  play(): void;
  pause(): void;
}

export interface LongClock {
  /** ms, only forward */
  now(): number;
  later(ms: number, fn: () => void): void;
}

/** Two play / pause calls are at least this far apart (ms) */
export const HOLD_MS = 300;
/** Told to play this long ago and still silent (a browser waiting for the first touch): ask again (ms) */
export const REPLAY_MS = 2000;

export class LongTrack {
  private player: LongPlayer | null = null;
  private want = false;
  private playing = false;
  private toldAt = Number.NEGATIVE_INFINITY;
  private bounce = false;
  private bouncedAt = Number.NEGATIVE_INFINITY;
  private waiting = false;

  constructor(private readonly clock: LongClock) {}

  /** The clip is loaded. Before that the engine queues the calls and replays them at once: play, pause, play becomes a stop */
  ready(player: LongPlayer): void {
    this.player = player;
    this.sync();
  }

  set(on: boolean): void {
    this.want = on;
    if (!on) this.bounce = false;
    this.sync();
  }

  /**
   * It should sound but the system may have taken the audio away while the player still says "playing": pause, then play on the same player.
   * A second call within HOLD_MS is dropped (the end of an ad and the return to the front come moments apart)
   */
  restart(): void {
    if (!this.player || !this.want || !this.playing) {
      this.sync();
      return;
    }
    const now = this.clock.now();
    if (now - this.bouncedAt < HOLD_MS) return;
    this.bouncedAt = now;
    this.bounce = true;
    this.sync();
  }

  private sync(): void {
    const p = this.player;
    if (!p) return;
    const now = this.clock.now();
    const target = this.want && !this.bounce;
    if (target === this.playing) {
      if (target && !p.playing && now - this.toldAt >= REPLAY_MS) {
        this.toldAt = now;
        p.play();
      }
      return;
    }
    const left = this.toldAt + HOLD_MS - now;
    if (left > 0) {
      this.later(left);
      return;
    }
    this.playing = target;
    this.toldAt = now;
    if (target) {
      // The engine resumes an interrupted player itself on the way back to the front: play() on it would destroy it
      if (!p.playing) p.play();
      return;
    }
    p.pause();
    if (this.bounce) {
      this.bounce = false;
      this.later(HOLD_MS);
    }
  }

  private later(ms: number): void {
    if (this.waiting) return;
    this.waiting = true;
    this.clock.later(ms, () => {
      this.waiting = false;
      this.sync();
    });
  }
}
