// 存档（services/save.ts）：写失败后的重试和测试模式的临时存档（sandbox）互不吞掉；云存档挑哪份、什么时候换。
// 平台存储、云端用替身（存储能设成写失败），计时器用 node:test 的假时钟。
import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import { HOLD_KEY, OTHER_KEY, Save, type CloudAccounts, type CloudStore, type SaveStore } from '../assets/scripts/services/save';
import type { SaveData } from '../assets/scripts/core/meta/save';
import { eco } from './helpers';

class FakeStore implements SaveStore {
  disk = '';
  /** The small notes beside the save: launch marker, compared with the cloud or not */
  notes = new Map<string, string>();
  /** 另存的坏云档原文（HOLD_KEY） */
  hold = '';
  /** 换账号时另存的上一个账号的本机存档（OTHER_KEY） */
  other = '';
  broken = false;
  /** 只有本机主存档写不进去（另存的照样能写） */
  diskBroken = false;
  loadData(key: string): string {
    if (key.endsWith('_opened') || key === 'cloud') return this.notes.get(key) ?? '';
    if (key === HOLD_KEY) return this.hold;
    if (key === OTHER_KEY) return this.other;
    return this.disk;
  }
  saveData(key: string, value: string): void {
    if (this.broken) throw new Error('存储写不进去');
    if (this.diskBroken && key !== HOLD_KEY && key !== OTHER_KEY) throw new Error('主存档写不进去');
    if (key.endsWith('_opened') || key === 'cloud') this.notes.set(key, value);
    else if (key === HOLD_KEY) this.hold = value;
    else if (key === OTHER_KEY) this.other = value;
    else this.disk = value;
  }
}

const ECO = eco();
const onDisk = (store: FakeStore) => JSON.parse(store.disk) as SaveData;

function setup(): { store: FakeStore; save: Save } {
  const store = new FakeStore();
  const save = new Save(store);
  save.load(ECO, { boost: false, level: 0 });
  save.data.level = 12;
  save.data.coins = 100;
  assert.ok(save.write());
  // A device that has compared with the cloud before; a new install is made by hand where a test needs one
  store.notes.set('cloud', JSON.stringify({ at: save.data.savedAt }));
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
  /** 调过几次 cloudClaim（本机存档归新账号了） */
  claims = 0;
  private onData: ((text: string, switched?: boolean, accounts?: CloudAccounts) => void) | null = null;
  cloudWatch(onData: (text: string, switched?: boolean, accounts?: CloudAccounts) => void): void {
    this.onData = onData;
  }
  cloudClaim(): void {
    this.claims += 1;
  }
  /** 原生说换了账号：d 是新账号云端那份（null = 没有）；accounts 是原来、现在的账号编号（旧原生不带） */
  switchTo(d: unknown, accounts?: CloudAccounts): void {
    this.onData?.(d === null ? '' : JSON.stringify(d), true, accounts);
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

describe('Local launch marker', () => {
  it('relaunching without gameplay opens Home, with separate playtest storage', () => {
    const disk = new Map<string, string>();
    const platform = { loadData: (key: string) => disk.get(key) ?? '', saveData: (key: string, value: string) => disk.set(key, value) };
    const start = (boost = false) => {
      const save = new Save(platform);
      save.load(ECO, { boost, level: 0 });
      return save.recordLaunch();
    };
    assert.equal(start(), true);
    assert.equal(start(), false);
    assert.equal(start(true), true);
    assert.equal(start(true), false);
    assert.equal(disk.has('save'), false);
    assert.equal(disk.has('save_playtest'), false);
  });

  it('retains returning-player behavior for a save from before opens existed', () => {
    const platform = new FakeStore();
    const old = otherDevice(1, 100, 50) as Record<string, unknown>;
    delete old.opens;
    platform.disk = JSON.stringify(old);
    const save = new Save(platform);
    save.load(ECO, { boost: false, level: 0 });
    assert.equal(save.recordLaunch(), false);
    assert.equal(onDisk(platform).savedAt, 50);
  });

  it('opening alone never uploads, stamps progress, or beats a newer cloud save that comes late on the same level', () => {
    const platform = new FakeStore();
    platform.disk = JSON.stringify(otherDevice(6, 100, 100));
    const save = new Save(platform);
    save.load(ECO, { boost: false, level: 0 });
    const cloud = new FakeCloud();
    save.attachCloud(cloud);
    save.recordLaunch();
    assert.equal(save.data.savedAt, 100);
    assert.equal(onDisk(platform).savedAt, 100);
    assert.equal(cloud.pushed.length, 0);
    cloud.send(otherDevice(6, 400, 200));
    assert.equal(save.data.coins, 400);
    assert.equal(save.data.savedAt, 200);
    // Uploaded once as it came, so that nothing older stays queued in native code
    assert.deepEqual(cloud.pushed.map((d) => d.coins), [400]);
  });
});

describe('云存档：已确认空槽', () => {
  it('after a restart the save on disk goes up as it is; its time and the sandbox stay as they are', () => {
    const { store } = setup();
    const original = onDisk(store);
    const { playing: _playing, ...uploaded } = original;
    const save = new Save(store);
    save.load(ECO, { boost: false, level: 0 });
    const cloud = new FakeCloud();
    save.attachCloud(cloud);
    save.sandbox();
    save.data.level = 99;
    cloud.send('');
    assert.deepEqual(cloud.pushed, [uploaded], 'without the unfinished level');
    assert.deepEqual(onDisk(store), original);
    assert.equal(save.data.level, 99);
  });

  it('没存过的默认档、读不懂的档、独立试玩档都不拿来填空槽', () => {
    for (const disk of ['', 'malformed', JSON.stringify({ version: 999, level: 1500 })]) {
      const store = new FakeStore();
      store.disk = disk;
      const save = new Save(store);
      save.load(ECO, { boost: false, level: 0 });
      const cloud = new FakeCloud();
      save.attachCloud(cloud);
      cloud.send('');
      assert.deepEqual(cloud.pushed, []);
      assert.equal(store.hold, '');
    }
    const { store } = setup();
    const save = new Save(store);
    save.load(ECO, { boost: true, level: 50 });
    const cloud = new FakeCloud();
    save.attachCloud(cloud);
    cloud.send('');
    assert.deepEqual(cloud.pushed, []);
  });
});

describe('云存档：挑哪份（docs/04 第 6 节）', () => {
  it('after a reinstall the further cloud copy is taken and written, settings stay the device\'s', () => {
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
    assert.deepEqual(cloud.pushed.map((d) => [d.level, d.coins]), [[50, 800]]);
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

  it('a broken copy (no JSON, older version, a wrong field and not further): kept aside as text, then ours replaces it (issue #7)', () => {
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
    const typed = JSON.stringify({ ...(otherDevice(12, 0, 1) as object), coins: 'x' });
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

  it('a further cloud copy with a wrong field is taken with that field repaired, its text kept nowhere', () => {
    for (const broken of [{ coins: '60' }, { coins: null }, { coins: -5 }, { savedAt: 'x' }, { tools: { shuffle: '3' } }, { signin: { count: null, lastDay: -1, claims: 0 } }]) {
      const { store, save } = setup();
      const cloud = new FakeCloud();
      save.attachCloud(cloud);
      cloud.send({ ...(otherDevice(99, 20, Date.now() + 1000) as object), ...broken });
      assert.equal(save.data.level, 99, JSON.stringify(broken));
      assert.ok(Number.isInteger(save.data.coins) && save.data.coins >= 0, JSON.stringify(broken));
      assert.equal(store.hold, '');
    }
  });

  it('a cloud copy whose level can not be read is not taken', () => {
    const { store, save } = setup();
    const cloud = new FakeCloud();
    save.attachCloud(cloud);
    cloud.send({ ...(otherDevice(99, 20, Date.now() + 1000) as object), level: 'x' });
    assert.deepEqual([save.data.level, save.data.coins], [12, 100]);
    assert.equal((JSON.parse(store.hold) as string[]).length, 1);
  });

  it('云端那份少几个字段（旧客户端存的）：照样用，缺的补默认值', () => {
    const { save } = setup();
    const cloud = new FakeCloud();
    save.attachCloud(cloud);
    const d = otherDevice(30, 20, 1) as Record<string, unknown>;
    delete d.home;
    delete (d.daily as Record<string, unknown>).replay;
    cloud.send(d);
    assert.equal(save.data.level, 30);
    assert.equal(save.data.daily.replay, 0);
    assert.deepEqual(save.data.home.achieved, []);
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

describe('Cloud save: a device that has never compared with the cloud', () => {
  /** New install that has played a little before the cloud answers */
  function fresh(): { save: Save; cloud: FakeCloud } {
    const save = new Save(new FakeStore());
    save.load(ECO, { boost: false, level: 0 });
    const cloud = new FakeCloud();
    save.attachCloud(cloud);
    save.data.coins = 40;
    save.write();
    return { save, cloud };
  }

  it('uploads nothing until the cloud has answered', () => {
    const { save, cloud } = fresh();
    assert.equal(cloud.pushed.length, 0);
    cloud.send('');
    assert.deepEqual(cloud.pushed.map((d) => d.coins), [40]);
    save.data.coins = 50;
    save.write();
    assert.equal(cloud.pushed[cloud.pushed.length - 1].coins, 50);
  });

  it('at the same level takes the cloud copy even when it is older; from then on the later one counts', () => {
    const { save, cloud } = fresh();
    cloud.send(otherDevice(1, 300, 5));
    assert.equal(save.data.coins, 300);
    save.data.coins = 310;
    save.write();
    cloud.send(otherDevice(1, 9, 6));
    assert.equal(save.data.coins, 310);
  });
});

describe('云存档：换了 iCloud 账号（#10 复查第 1 条）', () => {
  function onA(): { store: FakeStore; save: Save; cloud: FakeCloud } {
    const { store, save } = setup();
    save.data.settings.music = false;
    assert.ok(save.write());
    const cloud = new FakeCloud();
    save.attachCloud(cloud);
    cloud.pushed = [];
    return { store, save, cloud };
  }

  it('新账号云端没有档：本机 A 的那份另存，换成新档，设置留着；认了归属才推，推的是新档、不是 A 的进度', () => {
    const { store, save, cloud } = onA();
    let restored = 0;
    save.onRestore = () => restored++;
    cloud.switchTo(null);
    assert.equal(save.data.level, 1);
    assert.equal(save.data.coins, 0);
    assert.equal(save.data.settings.music, false);
    assert.equal(onDisk(store).level, 1);
    const kept = JSON.parse(store.other) as string[];
    assert.equal(kept.length, 1);
    assert.equal((JSON.parse(kept[0]) as { level: number }).level, 12, 'A 的档另存着');
    assert.equal(cloud.claims, 1);
    assert.ok(cloud.pushed.every((d) => d.level !== 12), '没把 A 的进度推给 B');
    assert.equal(restored, 1);
    // 之后照常：过关、存档、推上去
    save.data.coins += 7;
    assert.ok(save.write());
    assert.equal(cloud.pushed[cloud.pushed.length - 1].coins, 7);
  });

  it('新账号云端有档（进度更低也一样）：换成新账号的，不并 A 的充值，不推 A 的档', () => {
    const { save, cloud } = onA();
    cloud.switchTo(otherDevice(5, 30, 1000));
    assert.equal(save.data.level, 5);
    assert.equal(save.data.coins, 30);
    assert.equal(cloud.claims, 1);
    assert.deepEqual(cloud.pushed.map((d) => [d.level, d.coins]), [[5, 30]]);
  });

  it('局内先不换；等的时候来的普通云档不算；能换了再换', () => {
    const { save, cloud } = onA();
    let can = false;
    save.canRestore = () => can;
    cloud.switchTo(otherDevice(5, 30, 1000));
    assert.equal(save.data.level, 12);
    assert.equal(cloud.claims, 0);
    cloud.send(otherDevice(40, 999, 2000));
    can = true;
    assert.ok(save.tryRestore());
    assert.equal(save.data.level, 5);
    assert.equal(cloud.claims, 1);
  });

  it('写不进本机：不换、不认归属；存储好了再换', () => {
    const { store, save, cloud } = onA();
    store.broken = true;
    cloud.switchTo(otherDevice(5, 30, 1000));
    assert.equal(save.data.level, 12);
    assert.equal(cloud.claims, 0);
    store.broken = false;
    assert.ok(save.tryRestore());
    assert.equal(save.data.level, 5);
    assert.equal(onDisk(store).level, 5);
    assert.equal(cloud.claims, 1);
  });

  it('来回换：A → B → A，每次换下来的都另存，A 的档能从云端回来', () => {
    const { store, save, cloud } = onA();
    cloud.switchTo(null);
    save.data.level = 3;
    assert.ok(save.write());
    cloud.switchTo(otherDevice(12, 100, 5000));
    assert.equal(save.data.level, 12);
    const kept = (JSON.parse(store.other) as string[]).map((t) => (JSON.parse(t) as { level: number }).level);
    assert.deepEqual(kept, [12, 3]);
    assert.equal(cloud.claims, 2);
  });

  /** 另存的列表：[账号编号, 关卡]（没编号的是 '?'） */
  const others = (store: FakeStore) =>
    (JSON.parse(store.other) as (string | { account: string; data: string })[]).map((x) =>
      typeof x === 'string' ? ['?', (JSON.parse(x) as { level: number }).level] : [x.account, (JSON.parse(x.data) as { level: number }).level],
    );

  it('A → B → A：A 没传上去的进度从本机另存那份找回来、推给 A；B 的另存留着，A 的那条并进来后删掉（#10）', () => {
    const { store, save, cloud } = onA();
    // A 云端只到 10 关（离开 A 前打到 12 关、107 金币还没传上去）
    save.data.coins = 107;
    assert.ok(save.write());
    cloud.pushed = [];
    cloud.switchTo(null, { from: 'A', to: 'B' });
    assert.equal(save.data.level, 1);
    save.data.level = 3;
    assert.ok(save.write());
    cloud.pushed = [];
    cloud.switchTo(otherDevice(10, 100, 1000), { from: 'B', to: 'A' });
    assert.deepEqual([save.data.level, save.data.coins], [12, 107]);
    assert.equal(save.data.settings.music, false, '设置留本机的');
    assert.equal(onDisk(store).level, 12);
    assert.deepEqual(cloud.pushed.map((d) => d.level), [12], '找回的推给 A');
    assert.deepEqual(others(store), [['B', 3]], 'B 的留着，A 的并进来了');
    assert.equal(cloud.claims, 2);
  });

  it('A → B → A：A 云端那份更好（别的设备接着打了）就用云端的，本机另存那份里的去广告带过来', () => {
    const { save, cloud } = onA();
    save.data.noAds = true;
    assert.ok(save.write());
    cloud.switchTo(null, { from: 'A', to: 'B' });
    assert.equal(save.data.noAds, false, 'A 的去广告不带给 B');
    cloud.pushed = [];
    cloud.switchTo(otherDevice(20, 300, 9000), { from: 'B', to: 'A' });
    assert.deepEqual([save.data.level, save.data.coins, save.data.noAds], [20, 300, true]);
    assert.equal(cloud.pushed[cloud.pushed.length - 1]?.level, 20, '并了充值的推回 A');
  });

  it('换到没用过的账号 C：A、B 另存的都不碰，开新档', () => {
    const { store, save, cloud } = onA();
    cloud.switchTo(null, { from: 'A', to: 'B' });
    save.data.level = 3;
    assert.ok(save.write());
    cloud.switchTo(null, { from: 'B', to: 'C' });
    assert.equal(save.data.level, 1);
    assert.deepEqual(others(store), [['A', 12], ['B', 3]]);
    assert.ok(!cloud.pushed.some((d, i) => i > 0 && d.level === 12), 'A 的进度没推给 B、C');
  });

  /** A 打到 12 关、107 金币没传上去，依次换到 B、C、D、E（各打到 3、4、5、6 关）：另存的正好满 4 条，A 那条最早 */
  function rotated(): { store: FakeStore; save: Save; cloud: FakeCloud } {
    const { store, save, cloud } = onA();
    save.data.coins = 107;
    assert.ok(save.write());
    const ids = ['A', 'B', 'C', 'D', 'E'];
    for (let i = 1; i < ids.length; i++) {
      cloud.switchTo(null, { from: ids[i - 1], to: ids[i] });
      save.data.level = i + 2;
      assert.ok(save.write());
    }
    assert.deepEqual(others(store), [['A', 12], ['B', 3], ['C', 4], ['D', 5]]);
    cloud.pushed = [];
    return { store, save, cloud };
  }

  it('轮换 5 个账号后从 E 直接切回 A：A 最早的那条不先被挤掉，找回 12 关、107 金币，只推给 A（#10 复查）', () => {
    const { store, save, cloud } = rotated();
    cloud.switchTo(otherDevice(10, 100, 1000), { from: 'E', to: 'A' });
    assert.deepEqual([save.data.level, save.data.coins], [12, 107]);
    assert.equal(onDisk(store).level, 12);
    assert.deepEqual(cloud.pushed.map((d) => d.level), [12]);
    assert.deepEqual(others(store), [['B', 3], ['C', 4], ['D', 5], ['E', 6]], '还是 4 条，B、C、D、E 不串');
  });

  it('切回 A 时主存档写不进去：A、E 两份都留着，存储好了再换照样找回', () => {
    const { store, save, cloud } = rotated();
    store.diskBroken = true;
    cloud.switchTo(otherDevice(10, 100, 1000), { from: 'E', to: 'A' });
    assert.equal(save.data.level, 6, '没换');
    assert.equal(cloud.claims, 4, '没认归属');
    assert.deepEqual(others(store), [['A', 12], ['B', 3], ['C', 4], ['D', 5], ['E', 6]]);
    store.diskBroken = false;
    assert.ok(save.tryRestore());
    assert.deepEqual([save.data.level, save.data.coins], [12, 107]);
    assert.deepEqual(cloud.pushed.map((d) => d.level), [12]);
    assert.deepEqual(others(store), [['B', 3], ['C', 4], ['D', 5], ['E', 6]]);
  });

  it('旧原生不带账号编号：照旧另存、不认、不找回', () => {
    const { store, save, cloud } = onA();
    cloud.switchTo(null);
    cloud.switchTo(otherDevice(10, 100, 1000), { from: '', to: 'A' });
    assert.equal(save.data.level, 10);
    assert.deepEqual(others(store), [['?', 12], ['?', 1]]);
  });
});

describe('存档没写进去的标记（恢复购买用，#10 复查）', () => {
  it('写失败时 unsaved 是 true，写成了变回 false', () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    try {
      const { store, save } = setup();
      assert.equal(save.unsaved, false);
      store.broken = true;
      save.data.noAds = true;
      assert.equal(save.commit(), false);
      assert.equal(save.unsaved, true);
      store.broken = false;
      mock.timers.tick(5000);
      assert.equal(save.unsaved, false);
    } finally {
      mock.timers.reset();
    }
  });
});
