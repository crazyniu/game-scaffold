// The moment before an interstitial (core/leadIn.ts): one ad for the player who stays, none for the player who leaves, and nothing goes on in the background.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { leadIn, type LeadHost } from '../assets/scripts/core/leadIn';

/** An app whose clock and background / foreground are moved by hand */
class FakeApp implements LeadHost {
  timers = new Set<() => void>();
  hide = new Set<() => void>();
  show = new Set<() => void>();
  seconds = 0;

  timer(seconds: number, fn: () => void): () => void {
    this.seconds = seconds;
    return this.add(this.timers, fn);
  }
  onHide(fn: () => void): () => void {
    return this.add(this.hide, fn);
  }
  onShow(fn: () => void): () => void {
    return this.add(this.show, fn);
  }
  /** Runs what is waiting in one of the sets, then lets the promises move on */
  async fire(set: Set<() => void>): Promise<void> {
    for (const fn of [...set]) fn();
    await new Promise((r) => setImmediate(r));
  }
  get left(): number {
    return this.timers.size + this.hide.size + this.show.size;
  }
  private add(set: Set<() => void>, fn: () => void): () => void {
    set.add(fn);
    return () => void set.delete(fn);
  }
}

/** What playInterstitial and afterResult do with the answer: the ad, then the next level with its music */
function play(app: FakeApp): string[] {
  const did: string[] = [];
  void leadIn(0.6, app).then((ok) => {
    if (ok) did.push('ad');
    did.push('music');
  });
  return did;
}

describe('the moment before an interstitial', () => {
  it('the player stays: the ad comes when the time is over, not before', async () => {
    const app = new FakeApp();
    const did = play(app);
    assert.equal(app.seconds, 0.6);
    await app.fire(app.show);
    assert.deepEqual(did, []);
    await app.fire(app.timers);
    assert.deepEqual(did, ['ad', 'music']);
  });

  it('the player leaves: no ad, and no music before the player is back', async () => {
    const app = new FakeApp();
    const did = play(app);
    await app.fire(app.hide);
    assert.equal(app.timers.size, 0, 'the timer is off, no ad can come later');
    assert.deepEqual(did, [], 'nothing goes on in the background');
    await app.fire(app.show);
    assert.deepEqual(did, ['music']);
  });

  it('leaves nothing behind', async () => {
    const stayed = new FakeApp();
    play(stayed);
    await stayed.fire(stayed.timers);
    // a real timer is gone once it has run
    stayed.timers.clear();
    assert.equal(stayed.left, 0);
    const gone = new FakeApp();
    play(gone);
    await gone.fire(gone.hide);
    await gone.fire(gone.show);
    assert.equal(gone.left, 0);
  });
});
