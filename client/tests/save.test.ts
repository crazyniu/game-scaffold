// 存档（services/save.ts）：写失败后的重试和测试模式的临时存档（sandbox）互不吞掉；云存档挑哪份、什么时候换。
// 平台存储、云端用替身（存储能设成写失败），计时器用 node:test 的假时钟。
import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import { HOLD_KEY, Save, type CloudStore, type SaveStore } from '../assets/scripts/services/save';
import { eco } from './helpers';

class FakeStore implements SaveStore {
  disk = '';
  /** 另存的坏云档原文（HOLD_KEY） */
  hold = '';
  broken = false;
  loadData(key: string): string {
    if (key === HOLD_KEY) return this.hold;
    return this.disk;
  }
  saveData(key: string, value: string): void {
    if (this.broken) throw new Error('存储写不进去');
    if (key === HOLD_KEY) this.hold = value;
    else this.disk = value;
  }
}

const ECO = eco();
const onDisk = (store: FakeStore) => JSON.parse(store.disk) as { level: number; coins: number };

function setup(): { store: FakeStore; save: Save } {
  const store = new FakeStore();
  const save = new Save(store);
  save.load(ECO, { boost: false, level: 0 });
  save.data.level = 12;
  save.data.coins = 100;
  assert.ok(save.write());
  return { store, save };
}

describe('存档写入：重试和临时存档', () => {
  it('真存档等着重试时进了临时存档：重试照样写真存档，临时存档的改动不进本机', () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    try {
      const { store, save } = setup();
      save.data.coins = 140;
      store.broken = true;
      assert.equal(save.write(), false);
      save.sandbox();
      save.data.level = 100;
      save.data.coins = 99999;
      save.write();
      store.broken = false;
      mock.timers.tick(5000);
      assert.deepEqual([onDisk(store).level, onDisk(store).coins], [12, 140], '重试写的是真存档');
      save.leaveSandbox();
      assert.equal(save.data.coins, 140);
      // 重开游戏：读到的是真存档
      const again = new Save(store);
      again.load(ECO, { boost: false, level: 0 });
      assert.equal(again.data.level, 12);
      assert.equal(again.data.coins, 140);
    } finally {
      mock.timers.reset();
    }
  });

  it('重试的时候存储还坏着、到回主页才好：回主页时补写', () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    try {
      const { store, save } = setup();
      save.data.coins = 140;
      store.broken = true;
      save.write();
      save.sandbox();
      save.data.coins = 99999;
      mock.timers.tick(5000);
      assert.equal(onDisk(store).coins, 100, '还坏着，没写成');
      store.broken = false;
      save.leaveSandbox();
      assert.equal(onDisk(store).coins, 140, '回主页补写了真存档');
    } finally {
      mock.timers.reset();
    }
  });

  it('真存档没欠着：临时存档里怎么写都不碰本机', () => {
    const { store, save } = setup();
    save.sandbox();
    save.data.level = 100;
    assert.ok(save.write());
    save.leaveSandbox();
    assert.deepEqual([onDisk(store).level, save.data.level], [12, 12]);
  });
});

/** 云端替身：pushed 记下推上去的每一份；send 模拟平台交来云端那份 */
class FakeCloud implements CloudStore {
  pushed: { level: number; coins: number }[] = [];
  /** 每次推上去带的 replace */
  replaced: (string | undefined)[] = [];
  private onData: ((text: string) => void) | null = null;
  cloudWatch(onData: (text: string) => void): void {
    this.onData = onData;
  }
  cloudSave(text: string, progress: number, replace?: string): void {
    const d = JSON.parse(text) as { level: number; coins: number };
    assert.equal(progress, d.level, '进度就是关卡');
    this.pushed.push(d);
    this.replaced.push(replace);
  }
  /** 字符串原样交（坏的正文），别的转成 JSON */
  send(d: unknown): void {
    this.onData?.(typeof d === 'string' ? d : JSON.stringify(d));
  }
}

/** 另一台设备上的一份存档 */
function otherDevice(level: number, coins: number, savedAt: number): unknown {
  const store = new FakeStore();
  const save = new Save(store);
  save.load(ECO, { boost: false, level: 0 });
  save.data.level = level;
  save.data.coins = coins;
  save.data.savedAt = savedAt;
  return save.data;
}

describe('云存档：挑哪份（docs/04 第 6 节）', () => {
  it('重装后本机是新档、云端进度大：换上云端的，设置留本机的，写进本机，不再推回去', () => {
    const store = new FakeStore();
    const save = new Save(store);
    save.load(ECO, { boost: false, level: 0 });
    save.data.settings.music = false;
    const cloud = new FakeCloud();
    let restored = 0;
    save.onRestore = () => restored++;
    save.attachCloud(cloud);
    cloud.send({ ...(otherDevice(50, 800, 1000) as object), settings: { sound: true, music: true, vibrate: true } });
    assert.equal(save.data.level, 50);
    assert.equal(save.data.coins, 800);
    assert.equal(save.data.settings.music, false, '设置是这台设备的');
    assert.equal(onDisk(store).level, 50);
    assert.equal(restored, 1);
    assert.equal(cloud.pushed.length, 0);
  });

  it('本机进度大：不换，把本机的推上去', () => {
    const { save } = setup();
    const cloud = new FakeCloud();
    save.attachCloud(cloud);
    cloud.send(otherDevice(5, 9999, Date.now() + 100000));
    assert.equal(save.data.level, 12);
    assert.deepEqual(cloud.pushed.map((d) => d.level), [12]);
  });

  it('关卡一样：挑后存的', () => {
    const { save } = setup();
    const cloud = new FakeCloud();
    save.attachCloud(cloud);
    cloud.send(otherDevice(12, 5, save.data.savedAt - 1));
    assert.equal(save.data.coins, 100, '云端的旧，留本机');
    assert.equal(cloud.pushed.length, 1);
    cloud.send(otherDevice(12, 5, save.data.savedAt + 1));
    assert.equal(save.data.coins, 5, '云端的新，换上');
  });

  it('手机时间往回调：新存的还是比云端那份新，不会被换回去', () => {
    const { save } = setup();
    const cloud = new FakeCloud();
    save.attachCloud(cloud);
    const future = Date.now() + 86400_000;
    save.data.savedAt = future;
    const onCloud = otherDevice(12, 100, future);
    save.data.coins = 160;
    save.write();
    assert.ok(save.data.savedAt > future);
    cloud.send(onCloud);
    assert.equal(save.data.coins, 160);
  });

  it('局内不换：等能换的时候再换；等的时候本机追上了就不换、推本机的', () => {
    const { save } = setup();
    const cloud = new FakeCloud();
    let inGame = true;
    save.canRestore = () => !inGame;
    save.attachCloud(cloud);
    cloud.send(otherDevice(13, 0, 1));
    assert.equal(save.data.level, 12, '局内不换');
    assert.equal(save.tryRestore(), false);
    inGame = false;
    assert.equal(save.tryRestore(), true);
    assert.equal(save.data.level, 13);

    inGame = true;
    cloud.send(otherDevice(14, 0, 1));
    save.data.level = 15;
    save.write();
    inGame = false;
    const before = cloud.pushed.length;
    assert.equal(save.tryRestore(), false);
    assert.equal(save.data.level, 15);
    assert.ok(cloud.pushed.length > before);
  });

  it('试玩的临时存档开着时不换，也不推临时存档', () => {
    const { save } = setup();
    const cloud = new FakeCloud();
    save.attachCloud(cloud);
    save.sandbox();
    save.data.level = 300;
    save.write();
    assert.equal(cloud.pushed.length, 0);
    cloud.send(otherDevice(20, 0, 1));
    assert.equal(save.data.level, 300, '临时存档还在');
    save.leaveSandbox();
    assert.equal(save.tryRestore(), true);
    assert.equal(save.data.level, 20);
  });

  it('坏档（解析不了、版本更旧、字段不对）：不用，原文另存进本机，再推本机这份、请原生换掉那一份（issue #7）', () => {
    const { store, save } = setup();
    const cloud = new FakeCloud();
    save.attachCloud(cloud);
    const torn = '{"version":1,"level":40,';
    cloud.send(torn);
    assert.equal(save.data.level, 12, '没换上');
    assert.deepEqual(JSON.parse(store.hold), [torn], '原文另存了');
    assert.deepEqual([cloud.pushed[cloud.pushed.length - 1].level, cloud.replaced[cloud.replaced.length - 1]], [12, torn], '推本机这份，请换掉那一份');
    assert.equal(onDisk(store).level, 12, '本机存档没被另存的盖掉');
    cloud.send(torn);
    assert.equal((JSON.parse(store.hold) as string[]).length, 1, '同一份不另存第二次');
    const old = JSON.stringify({ ...(otherDevice(30, 0, 1) as object), version: 0 });
    const typed = JSON.stringify({ ...(otherDevice(30, 0, 1) as object), coins: 'x' });
    cloud.send(old);
    cloud.send(typed);
    assert.deepEqual(JSON.parse(store.hold), [torn, old, typed], '不一样的各存一份，不互相覆盖');
    assert.equal(cloud.replaced[cloud.replaced.length - 1], typed);
    // 云端那份能用了：以后推的不再带 replace
    cloud.send(otherDevice(3, 0, 1));
    save.data.coins += 1;
    save.write();
    assert.equal(cloud.replaced[cloud.replaced.length - 1], undefined);
  });

  it('以后版本存的（哪怕关卡比本机小）：不用、不另存、不推、不请换（issue #7）', () => {
    const { store, save } = setup();
    const cloud = new FakeCloud();
    save.attachCloud(cloud);
    cloud.send({ ...(otherDevice(8, 0, 1) as object), version: 999 });
    cloud.send({ ...(otherDevice(99, 0, 1) as object), version: 999 });
    assert.deepEqual([save.data.level, store.hold, cloud.pushed.length], [12, '', 0]);
    // 有效的、进度大的照常换上
    cloud.send(otherDevice(50, 0, 1));
    assert.equal(save.data.level, 50);
  });

  it('另存不下来（写不进、另存的那份读不出、满了）就不请原生换掉，也不盖掉读不出的那份', () => {
    const mk = (n: number) => `{"version":1,"level":${40 + n},`;
    {
      const { store, save } = setup();
      const cloud = new FakeCloud();
      save.attachCloud(cloud);
      store.broken = true;
      cloud.send(mk(0));
      assert.ok(!cloud.replaced.some((r) => r !== undefined));
    }
    {
      const { store, save } = setup();
      const cloud = new FakeCloud();
      save.attachCloud(cloud);
      store.hold = '{oops';
      cloud.send(mk(0));
      assert.equal(store.hold, '{oops');
      assert.ok(!cloud.replaced.some((r) => r !== undefined));
    }
    {
      const { store, save } = setup();
      const cloud = new FakeCloud();
      save.attachCloud(cloud);
      for (let i = 0; i < 8; i++) cloud.send(mk(i));
      const n = cloud.replaced.length;
      cloud.send(mk(8));
      assert.equal((JSON.parse(store.hold) as string[]).length, 8);
      assert.equal(cloud.replaced.length, n, '满了：没再推');
    }
  });

  it('云端那份坏了或者版本不对：不用', () => {
    const { save } = setup();
    const cloud = new FakeCloud();
    save.attachCloud(cloud);
    (cloud as unknown as { onData: (t: string) => void }).onData('{坏的');
    cloud.send({ ...(otherDevice(99, 0, 1) as object), version: 999 });
    assert.equal(save.data.level, 12);
  });

  it('看广告的时候不换：放行了再换，发的奖都在换上的那份上', () => {
    const { save } = setup();
    const cloud = new FakeCloud();
    save.attachCloud(cloud);
    const release = save.hold();
    const release2 = save.hold();
    save.data.savedAt -= 1000;
    cloud.send(otherDevice(12, 20, save.data.savedAt + 1));
    assert.equal(save.data.coins, 100, '广告还在放');
    release();
    release();
    assert.equal(save.tryRestore(), false, '一处放行两次只算一次');
    release2();
    save.data.coins += 60;
    save.write();
    assert.equal(save.tryRestore(), false, '看完发了奖、写了存档：本机的比云端的新，不换');
    assert.equal(save.data.coins, 160);
    cloud.send(otherDevice(13, 20, 1));
    assert.equal(save.data.coins, 20, '没有广告在放：照常换');
  });

  it('等着换的是新的那份，后到的旧档不把它换掉', () => {
    const { store, save } = setup();
    const cloud = new FakeCloud();
    let inGame = true;
    save.canRestore = () => !inGame;
    save.attachCloud(cloud);
    const t = save.data.savedAt;
    cloud.send(otherDevice(12, 800, t + 100));
    cloud.send(otherDevice(12, 300, t + 90));
    assert.equal(cloud.pushed.length, 0, '旧的那份不如等着的，本机的也不如，不推');
    inGame = false;
    assert.equal(save.tryRestore(), true);
    assert.equal(onDisk(store).coins, 800);
    inGame = true;
    cloud.send(otherDevice(12, 900, t + 200));
    cloud.send(otherDevice(13, 50, t + 10));
    inGame = false;
    save.tryRestore();
    assert.deepEqual([save.data.level, save.data.coins], [13, 50], '后到的更好就换成它');
  });

  it('云端那份有字段类型不对：整份不用', () => {
    for (const broken of [{ coins: '60' }, { coins: null }, { coins: -5 }, { level: '99' }, { savedAt: 'x' }, { tools: { shuffle: '3' } }, { lives: { count: null, stamp: 0, lastNow: 0, unlimitedUntil: 0 } }]) {
      const { save } = setup();
      const cloud = new FakeCloud();
      save.attachCloud(cloud);
      cloud.send({ ...(otherDevice(99, 20, Date.now() + 1000) as object), ...broken });
      assert.deepEqual([save.data.level, save.data.coins], [12, 100], JSON.stringify(broken));
    }
  });

  it('云端那份少几个字段（旧客户端存的）：照样用，缺的补默认值', () => {
    const { save } = setup();
    const cloud = new FakeCloud();
    save.attachCloud(cloud);
    const d = otherDevice(30, 20, 1) as Record<string, unknown>;
    delete d.tasks;
    delete (d.daily as Record<string, unknown>).lifeAd;
    cloud.send(d);
    assert.equal(save.data.level, 30);
    assert.equal(save.data.daily.lifeAd, 0);
    assert.deepEqual(save.data.tasks.ids, []);
  });

  it('写成了就推上去', () => {
    const { save } = setup();
    const cloud = new FakeCloud();
    save.attachCloud(cloud);
    save.data.coins = 7;
    save.write();
    const last = cloud.pushed[cloud.pushed.length - 1];
    assert.equal(last.level, 12);
    assert.equal(last.coins, 7);
  });
});
