// 多久没动静就当卡住（services/stall.ts，docs/04 第 3、7 节）：只算在前台跑着的时间，有进展就重新计时。
import assert from 'node:assert/strict';
import { afterEach, beforeEach, it, mock } from 'node:test';
import { isStall, stallAlive, stallWatch, withStall } from '../assets/scripts/services/stall';

beforeEach(() => mock.timers.enable({ apis: ['setInterval', 'Date'], now: 1_000_000 }));
afterEach(() => mock.timers.reset());

/** 游戏照常跑了几秒（定时器一秒一秒地走） */
function run(seconds: number): void {
  for (let i = 0; i < seconds; i++) mock.timers.tick(1000);
}

it('20 秒没动静算卡住，只报一次；有进展就重新计时；停了表就不报', () => {
  let stalls = 0;
  const w = stallWatch(20, () => stalls++);
  run(19);
  assert.equal(stalls, 0);
  w.alive();
  run(19);
  assert.equal(stalls, 0);
  run(1);
  assert.equal(stalls, 1);
  run(60);
  assert.equal(stalls, 1);
  const stopped = stallWatch(20, () => stalls++);
  run(10);
  stopped.stop();
  run(60);
  assert.equal(stalls, 1);
});

it('切到后台的那一段不算：回来时不会把人不在的时间当成卡住', () => {
  let stalls = 0;
  stallWatch(20, () => stalls++);
  run(5);
  // 切到后台一分钟：定时器不走，钟照走；回来后的头一拍隔了一分钟，不算数
  mock.timers.setTime(Date.now() + 60_000);
  run(1);
  assert.equal(stalls, 0);
  run(14);
  assert.equal(stalls, 0);
  run(1);
  assert.equal(stalls, 1);
});

it('别处有进展（读完一张图）：正开着的表都重新计时', () => {
  let stalls = 0;
  const w = stallWatch(20, () => stalls++);
  run(15);
  stallAlive();
  run(15);
  assert.equal(stalls, 0);
  run(5);
  assert.equal(stalls, 1);
  w.stop();
});

it('withStall：做完了给结果、不再报卡住；没动静就抛卡住的错；做的时候报的错原样抛', async () => {
  let done: (v: string) => void = () => undefined;
  const ok = withStall(20, () => new Promise<string>((r) => (done = r)));
  run(10);
  done('好了');
  assert.equal(await ok, '好了');
  run(60);

  const stuck = withStall(20, (alive) => {
    alive();
    return new Promise<void>(() => undefined);
  });
  run(20);
  await assert.rejects(stuck, (e) => isStall(e));

  const broken = withStall(20, () => Promise.reject(new Error('读不出来')));
  await assert.rejects(broken, (e) => !isStall(e) && e instanceof Error && e.message === '读不出来');
});
