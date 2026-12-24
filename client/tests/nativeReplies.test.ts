import { strict as assert } from 'node:assert';
import { describe, it, mock } from 'node:test';
import { NativeReplies } from '../assets/scripts/platform/nativeReplies';

describe('native replies (ads, share)', () => {
  it('a reply that arrives after its request timed out is not handed to the next request', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    try {
      const sent: number[] = [];
      const replies = new NativeReplies((_ev, payload) => sent.push((JSON.parse(payload) as { req: number }).req));
      const first = replies.ask('game.share', {}, 60);
      mock.timers.tick(60_000);
      assert.deepEqual(await first, { timeout: true });
      const second = replies.ask('game.share', {}, 60);
      replies.receive('game.share', { req: sent[0], ok: true });
      mock.timers.tick(60_000);
      assert.deepEqual(await second, { timeout: true });
    } finally {
      mock.timers.reset();
    }
  });
});
