// The long sounds (core/longTrack.ts) never make the engine destroy a player: no play() on a playing one, no two calls close together.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { HOLD_MS, LongTrack, REPLAY_MS } from '../assets/scripts/core/longTrack';

class Fake {
  t = 0;
  playing = false;
  /** a browser before the first touch: play() does nothing */
  mute = false;
  calls: [string, number][] = [];
  private timers: [number, () => void][] = [];
  play(): void {
    assert.equal(this.playing, false, 'play() on a playing player destroys it');
    this.calls.push(['play', this.t]);
    this.playing = !this.mute;
  }
  pause(): void {
    this.calls.push(['pause', this.t]);
    this.playing = false;
  }
  now = (): number => this.t;
  later = (ms: number, fn: () => void): void => void this.timers.push([this.t + ms, fn]);
  run(ms: number): void {
    const end = this.t + ms;
    for (;;) {
      const due = this.timers.filter((x) => x[0] <= end).sort((a, b) => a[0] - b[0])[0];
      if (!due) break;
      this.timers.splice(this.timers.indexOf(due), 1);
      this.t = Math.max(this.t, due[0]);
      due[1]();
    }
    this.t = end;
  }
  names(): string[] {
    return this.calls.map((c) => c[0]);
  }
  spaced(): void {
    this.calls.slice(1).forEach((c, i) => assert.ok(c[1] - this.calls[i][1] >= HOLD_MS, `${c[0]} ${c[1] - this.calls[i][1]} ms after ${this.calls[i][0]}`));
  }
}

const start = (): [Fake, LongTrack] => {
  const f = new Fake();
  const track = new LongTrack(f);
  track.set(true);
  assert.deepEqual(f.calls, [], 'nothing before the clip is there');
  track.ready(f);
  return [f, track];
};

describe('long sounds', () => {
  it('plays once the clip is there, and a second "on" does nothing', () => {
    const [f, track] = start();
    track.set(true);
    f.run(1000);
    assert.deepEqual(f.names(), ['play']);
  });

  it('two restarts 50 ms apart (ad closed, back in front): one pause, one play', () => {
    const [f, track] = start();
    f.run(5000);
    track.restart();
    f.run(50);
    track.restart();
    f.run(2000);
    assert.deepEqual(f.names(), ['play', 'pause', 'play']);
    f.spaced();
    assert.equal(f.playing, true);
  });

  it('restart right after the start waits for the hold', () => {
    const [f, track] = start();
    f.run(20);
    track.restart();
    f.run(2000);
    assert.deepEqual(f.names(), ['play', 'pause', 'play']);
    f.spaced();
  });

  it('the settings switch tapped quickly ends in the last state', () => {
    const [f, track] = start();
    for (const on of [false, true, false, true, false]) {
      f.run(40);
      track.set(on);
    }
    f.run(2000);
    assert.equal(f.playing, false);
    f.spaced();
    track.set(true);
    f.run(10);
    assert.equal(f.playing, true);
  });

  it('switched off during a restart it stays off', () => {
    const [f, track] = start();
    f.run(1000);
    track.restart();
    f.run(100);
    track.set(false);
    f.run(3000);
    assert.equal(f.playing, false);
  });

  it('silent until the first touch (browser): asked again, but not at once', () => {
    const f = new Fake();
    f.mute = true;
    const track = new LongTrack(f);
    track.set(true);
    track.ready(f);
    f.run(100);
    track.set(true);
    assert.deepEqual(f.names(), ['play']);
    f.mute = false;
    f.run(REPLAY_MS);
    track.set(true);
    assert.deepEqual(f.names(), ['play', 'play']);
    assert.equal(f.playing, true);
  });
});
