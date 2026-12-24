// Asking for the cloud save's sign-in (services/cloudAsk.ts, docs/04 §6): once in a player's life, after a won level.
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { askCloudSignIn, type CloudAskHost, type CloudAskReply } from '../assets/scripts/services/cloudAsk';

class FakeHost implements CloudAskHost {
  disk = new Map<string, string>();
  /** What the platform answers */
  reply: CloudAskReply = { asked: true, ok: false };
  calls = 0;
  loadData(key: string): string {
    return this.disk.get(key) ?? '';
  }
  saveData(key: string, value: string): void {
    this.disk.set(key, value);
  }
  async cloudSignIn(): Promise<CloudAskReply> {
    this.calls++;
    return this.reply;
  }
}

it('not before its level; asked once (the player did not sign in) it never comes again, also after a restart', async () => {
  const host = new FakeHost();
  assert.equal(await askCloudSignIn(host, 1, 3), null);
  assert.equal(await askCloudSignIn(host, 5, 0), null);
  assert.equal(host.calls, 0);
  assert.equal(await askCloudSignIn(host, 3, 3), 'no');
  assert.equal(await askCloudSignIn(host, 4, 3), null);
  const again = new FakeHost();
  again.disk = host.disk;
  assert.equal(await askCloudSignIn(again, 9, 3), null);
  assert.equal(host.calls + again.calls, 1);
});

it('no screen came up (no net, automatic sign-in still running): asked at the next win; signed in: not asked again in this run', async () => {
  const host = new FakeHost();
  host.reply = { asked: false, ok: false };
  assert.equal(await askCloudSignIn(host, 1, 1), null);
  host.reply = { asked: true, ok: true };
  assert.equal(await askCloudSignIn(host, 2, 1), 'ok');
  assert.equal(host.calls, 2);
  const signedIn = new FakeHost();
  signedIn.reply = { asked: false, ok: true };
  assert.equal(await askCloudSignIn(signedIn, 1, 1), null);
  assert.equal(await askCloudSignIn(signedIn, 2, 1), null);
  assert.equal(signedIn.calls, 1);
});

it('a player native code has asked earlier: no screen, not counted as asked now, and never again', async () => {
  const host = new FakeHost();
  host.reply = { asked: false, ok: false, before: true };
  assert.equal(await askCloudSignIn(host, 1, 1), null);
  assert.equal(await askCloudSignIn(host, 2, 1), null);
  // Restart: the note is on the device
  const again = new FakeHost();
  again.disk = host.disk;
  assert.equal(await askCloudSignIn(again, 3, 1), null);
  assert.equal(host.calls + again.calls, 1);
});
