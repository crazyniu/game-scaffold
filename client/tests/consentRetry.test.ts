// Asking for the ad consent again after it failed (core/consentRetry.ts): never forgotten, never two at once, no storm without a network,
// and nothing comes up in the middle of a level.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ConsentRetry, PAUSE_FIRST, PAUSE_LONGEST, WAKE_GAP, type ConsentHost, type ConsentReport } from '../assets/scripts/core/consentRetry';

/** The app and its native side: the clock, the network and the page are moved by hand; answers come when the test gives them */
class FakeApp implements ConsentHost {
  now = 0;
  net = true;
  quiet = false;
  gone = false;
  did: string[] = [];
  reports: ConsentReport[] = [];
  readonly retry = new ConsentRetry(this);

  ask(): void { this.did.push(`ask ${this.now}`); }
  show(): void { this.did.push(`show ${this.now}`); }
  missing(): boolean { return this.gone; }
  reload(): void { this.did.push(`reload ${this.now}`); }
  calm(): boolean { return this.quiet; }
  online(): boolean { return this.net; }
  report(r: ConsentReport): void { this.reports.push(r); }

  /** Lets the seconds pass; every question on the way gets this answer at once */
  pass(seconds: number, answer?: () => void): void {
    for (let i = 0; i < seconds; i++) {
      this.now++;
      const n = this.did.length;
      this.retry.tick(this.now);
      if (answer && this.did.slice(n).some((d) => d.startsWith('ask'))) answer();
    }
  }
  fail = (ads = false): void => this.retry.failed(this.now, ads);
}

const noConsent = (app: FakeApp) => () => app.fail(false);

describe('asking for the consent again', () => {
  it('fails, then succeeds: asked after the first pause, told as late, then quiet', () => {
    const app = new FakeApp();
    app.fail();
    app.pass(PAUSE_FIRST - 1);
    assert.deepEqual(app.did, []);
    app.pass(1);
    assert.deepEqual(app.did, [`ask ${PAUSE_FIRST}`]);
    app.now += 2;
    app.retry.settled(app.now);
    assert.deepEqual(app.reports, [{ result: 'late', ads: false, online: true, seconds: PAUSE_FIRST + 2 }]);
    app.pass(2000);
    app.retry.wake(app.now);
    app.retry.leave(app.now);
    assert.equal(app.did.length, 1);
    assert.equal(app.reports.length, 1);
  });

  it('answered at the first try: asks nothing, tells nothing', () => {
    const app = new FakeApp();
    app.retry.settled(1);
    app.retry.wake(2);
    app.pass(1000);
    app.retry.leave(app.now);
    assert.deepEqual(app.did, []);
    assert.deepEqual(app.reports, []);
  });

  it('fails with consent from before: still asked again, and the report says that ads were allowed', () => {
    const app = new FakeApp();
    app.fail(true);
    app.pass(PAUSE_FIRST);
    assert.deepEqual(app.did, [`ask ${PAUSE_FIRST}`]);
    app.retry.settled(app.now);
    assert.equal(app.reports[0].ads, true);
  });

  it('fails for good without a network: growing pauses, at most one try in five minutes, told once', () => {
    const app = new FakeApp();
    app.net = false;
    app.fail();
    app.pass(3600, noConsent(app));
    const at = app.did.map((d) => Number(d.split(' ')[1]));
    assert.deepEqual(at.slice(0, 6), [15, 45, 105, 225, 465, 765]);
    assert.ok(at.slice(5).every((t, i) => t - at[i + 4] === PAUSE_LONGEST));
    app.retry.leave(app.now);
    app.retry.leave(app.now + 60);
    assert.deepEqual(app.reports, [{ result: 'none', ads: false, online: false, seconds: 3600 }]);
  });

  it('told as open when the player leaves, and still as late when it succeeds afterwards', () => {
    const app = new FakeApp();
    app.fail();
    app.retry.leave(10);
    app.pass(PAUSE_FIRST);
    app.retry.settled(app.now);
    assert.deepEqual(app.reports.map((r) => r.result), ['none', 'late']);
  });

  it('the network comes back: asked within a second, whatever the pause was', () => {
    const app = new FakeApp();
    app.net = false;
    app.fail();
    app.pass(800, noConsent(app));
    const tries = app.did.length;
    app.net = true;
    app.pass(1);
    assert.equal(app.did.length, tries + 1);
  });

  it('two triggers at once: one question', () => {
    const app = new FakeApp();
    app.net = false;
    app.fail();
    app.pass(20, noConsent(app));
    app.did = [];
    app.net = true;
    app.retry.wake(app.now); // in front again
    app.pass(1); // and the network back
    app.retry.wake(app.now);
    app.pass(60);
    assert.equal(app.did.length, 1, 'nothing more while the answer is out');
  });

  it('woken while the question is out: if it fails, the next one comes soon', () => {
    const app = new FakeApp();
    app.retry.wake(1);
    app.now = 2;
    app.fail();
    app.pass(WAKE_GAP);
    assert.deepEqual(app.did, [`ask ${2 + WAKE_GAP}`]);
    app.fail();
    app.pass(PAUSE_FIRST - 1);
    assert.equal(app.did.length, 1, 'after that the usual pauses');
  });

  it('a network that comes and goes: never two questions within the gap', () => {
    const app = new FakeApp();
    app.fail();
    for (let i = 0; i < 120; i++) {
      app.net = !app.net;
      app.pass(1, noConsent(app));
    }
    const at = app.did.map((d) => Number(d.split(' ')[1]));
    assert.ok(at.length > 5);
    assert.ok(at.every((t, i) => i === 0 || t - at[i - 1] >= WAKE_GAP), at.join(' '));
  });

  it('a form waits for the end of the level and is shown once', () => {
    const app = new FakeApp();
    app.fail();
    app.pass(PAUSE_FIRST);
    app.retry.waiting();
    app.pass(300);
    app.retry.wake(app.now);
    app.retry.leave(app.now);
    assert.deepEqual(app.did, [`ask ${PAUSE_FIRST}`], 'nothing comes up in the level');
    assert.equal(app.reports[0].result, 'waiting');
    app.quiet = true;
    app.pass(60);
    assert.deepEqual(app.did.slice(1), [`show ${PAUSE_FIRST + 301}`]);
    app.retry.settled(app.now);
    assert.equal(app.reports[1].result, 'late');
  });

  it('a form that fails is asked for again as well', () => {
    const app = new FakeApp();
    app.quiet = true;
    app.fail();
    app.pass(PAUSE_FIRST);
    app.retry.waiting();
    app.pass(1);
    app.fail();
    app.pass(PAUSE_LONGEST);
    assert.equal(app.did.filter((d) => d.startsWith('ask')).length, 2);
  });

  it('missing ads are requested when the network or the player is back, not more often than the gap', () => {
    const app = new FakeApp();
    app.retry.settled(0);
    app.gone = true;
    app.net = false;
    app.pass(30);
    assert.deepEqual(app.did, [], 'nothing without a network');
    app.net = true;
    app.pass(1);
    app.retry.wake(app.now + 1);
    assert.deepEqual(app.did, ['reload 31']);
    app.gone = false;
    app.retry.wake(app.now + 60);
    assert.equal(app.did.length, 1, 'nothing is missing');
  });
});
