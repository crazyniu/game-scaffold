// Cloud save flow (services/save.ts, docs/04 §6): when the save is switched, when it is uploaded, and the unfinished
// level. Storage and the platform are fakes; the native upload guards are not covered here.
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import * as Cloud from '../assets/scripts/core/meta/cloud';
import * as Iap from '../assets/scripts/core/meta/iap';
import type { SaveData } from '../assets/scripts/core/meta/save';
import * as Round from '../assets/scripts/core/play/round';
import { HOLD_KEY, OTHER_KEY, Save, type CloudStore } from '../assets/scripts/services/save';
import { eco, fresh } from './helpers';

const E = eco();
const FLAGS = { boost: false, level: 0 };
/** Seconds before a failed save write is retried (services/save.ts) */
const RETRY_MS = 5000;

class Disk {
  readonly map = new Map<string, string>();
  readonly blocked = new Set<string>();
  load(k: string): string {
    return this.map.get(k) ?? '';
  }
  save(k: string, v: string): void {
    if (this.blocked.has(k)) throw new Error(`write blocked: ${k}`);
    this.map.set(k, v);
  }
}

type Offer = (text: string, switched?: boolean, accounts?: { from: string; to: string }) => void;

function platform(disk: Disk) {
  const p = {
    offer: (() => undefined) as Offer,
    pushes: [] as { text: string; level: number; replace?: string }[],
    claims: 0,
    loadData: (k: string) => disk.load(k),
    saveData: (k: string, v: string) => disk.save(k, v),
    cloudWatch(f: Offer) {
      p.offer = f;
    },
    cloudClaim() {
      p.claims++;
    },
    cloudSave(text: string, level: number, replace?: string) {
      p.pushes.push({ text, level, replace });
    },
  };
  return p satisfies CloudStore;
}

/** Player level `level` unfinished in a save */
function unfinished(s: SaveData, level: number, attempt = 'test'): void {
  s.playing = level;
  s.round = { ...Round.begin(level, { id: level, kind: 'normal' }, attempt), moved: true };
}

function saved(level: number, at: number, patch: (s: SaveData) => void = () => undefined): SaveData {
  const s = fresh(E, level);
  s.savedAt = at;
  patch(s);
  return s;
}

/** A launch: `local` on disk (undefined = new install), `synced` = this device has compared with the cloud before */
function launch(local?: SaveData, synced = false, disk = new Disk()) {
  if (local) disk.save('save', JSON.stringify(local));
  if (local) disk.save('cloud', JSON.stringify({ at: synced ? local.savedAt : -1 }));
  const p = platform(disk);
  const save = new Save(p);
  save.load(E, FLAGS);
  const abandoned: number[] = [];
  save.attachCloud(p, { pending: Round.pending, abandon: (r) => abandoned.push(r.level) });
  return { disk, p, save, abandoned };
}

const onDisk = (disk: Disk, key = 'save') => JSON.parse(disk.load(key)) as SaveData;
const read = (text: string) => (Cloud.read(text, E) as { data: SaveData }).data;
const last = (p: ReturnType<typeof platform>) => read(p.pushes[p.pushes.length - 1].text);

it('persists local moves without advancing the cloud clock and uploads the next wallet change', () => {
  const { disk, p, save } = launch(saved(1, 123), true);
  p.offer('');
  const before = p.pushes.length;
  unfinished(save.data, 1);
  assert.ok(save.write(true));
  assert.equal(onDisk(disk).round?.attempt, 'test');
  assert.equal(onDisk(disk).savedAt, 123);
  assert.equal(p.pushes.length, before);
  save.data.coins += 5;
  assert.ok(save.write());
  assert.equal(p.pushes.length, before + 1);
  assert.equal(last(p).coins, save.data.coins);
  assert.equal(last(p).round, undefined);
});

beforeEach(() => {
  mock.timers.enable({ apis: ['setTimeout'] });
  for (const m of ['info', 'warn', 'error', 'log'] as const) mock.method(console, m, () => undefined);
});
afterEach(() => {
  mock.timers.reset();
  mock.restoreAll();
});

describe('first answer from the cloud', () => {
  it('a new install uploads nothing before the cloud has answered', () => {
    const { p, save } = launch();
    save.data.coins = 5;
    save.write();
    assert.equal(p.pushes.length, 0);
    p.offer('');
    assert.equal(p.pushes.length, 1, 'confirmed empty: the save on disk goes up');
    assert.equal(last(p).coins, 5);
  });

  it('a device that compared before may upload before the answer', () => {
    const { p, save } = launch(saved(5, 100), true);
    save.data.coins = 5;
    save.write();
    assert.equal(p.pushes.length, 1);
  });

  it('an update from a version without the note has compared all along: its later save is not thrown away', () => {
    const disk = new Disk();
    disk.save('save', JSON.stringify(saved(30, 1000, (s) => (s.coins = 500))));
    const p = platform(disk);
    const save = new Save(p);
    save.load(E, FLAGS);
    save.attachCloud(p);
    p.offer(Cloud.pack(saved(30, 900, (s) => (s.coins = 200))));
    assert.equal(save.data.coins, 500);
    assert.equal(last(p).coins, 500);
  });

  it('opening and closing the game is no progress: a later answer from the cloud still wins', () => {
    const { p, save } = launch(saved(6, 100, (s) => (s.coins = 100)), true);
    save.recordLaunch();
    save.write();
    assert.equal(save.data.savedAt, 100);
    p.offer(Cloud.pack(saved(6, 200, (s) => (s.coins = 400))));
    assert.equal(save.data.coins, 400);
  });

  it('same level on a new install: the cloud wins, so level 1 coins are not lost', () => {
    const { p, save } = launch();
    save.write();
    p.offer(Cloud.pack(saved(1, 10, (s) => (s.coins = 300))));
    assert.equal(save.data.coins, 300);
  });

  it('a further local save stays and is uploaded; records of the cloud copy come along', () => {
    const { p, save } = launch(saved(40, 100));
    p.offer(Cloud.pack(saved(12, 999, (s) => (s.bestCombo = 9))));
    assert.equal(save.data.level, 40);
    assert.equal(save.data.bestCombo, 9);
    assert.deepEqual([last(p).level, last(p).bestCombo], [40, 9]);
  });

  it('a further cloud save replaces the local one', () => {
    const { p, save, disk } = launch(saved(3, 5000), true);
    p.offer(Cloud.pack(saved(20, 10)));
    assert.equal(save.data.level, 20);
    assert.ok(disk.load('cloud'));
  });

  it('cloudReady resolves at the first answer', async () => {
    const { p, save } = launch();
    let done = false;
    const ready = save.cloudReady(3).then(() => (done = true));
    p.offer('');
    await ready;
    assert.equal(done, true);
  });
});

describe('waiting to switch', () => {
  it('uploads nothing over a cloud copy that is waiting; a level played meanwhile does not beat it on a new install', () => {
    const { p, save } = launch();
    let free = false;
    save.canRestore = () => free;
    p.offer(Cloud.pack(saved(1, 10, (s) => (s.coins = 300))));
    save.data.coins = 7;
    save.write();
    assert.equal(p.pushes.length, 0);
    free = true;
    assert.equal(save.tryRestore(), true);
    assert.equal(save.data.coins, 300);
  });

  it('keeps the local save if it got further while waiting', () => {
    const { p, save } = launch();
    let free = false;
    save.canRestore = () => free;
    p.offer(Cloud.pack(saved(2, 10, (s) => (s.bestCombo = 3))));
    save.data.level = 5;
    save.write();
    free = true;
    assert.equal(save.tryRestore(), false);
    assert.equal(save.data.level, 5);
    assert.deepEqual([last(p).level, last(p).bestCombo], [5, 3]);
  });

  it('holds the switch while a rewarded ad plays', () => {
    const { p, save } = launch(saved(3, 5), true);
    const release = save.hold();
    p.offer(Cloud.pack(saved(20, 10)));
    assert.equal(save.data.level, 3);
    release();
    save.tryRestore();
    assert.equal(save.data.level, 20);
  });
});

describe('the unfinished level when the save is switched', () => {
  const cloud = () => Cloud.pack(saved(20, 900, (s) => (s.coins = 777)));

  it('stays with the old save until the new one is written, then ends', () => {
    const { disk, p, save, abandoned } = launch(saved(12, 1000, (s) => unfinished(s, 12)));
    disk.blocked.add('save');
    p.offer(cloud());
    assert.deepEqual([save.data.level, save.data.playing, save.data.round], [20, 0, undefined]);
    // Killed now, the next start finds the old save with its level
    assert.equal(Round.pending(onDisk(disk))?.level, 12);
    assert.deepEqual(abandoned, []);
    assert.equal(p.pushes.length, 0);
    disk.blocked.delete('save');
    mock.timers.tick(RETRY_MS);
    assert.equal(onDisk(disk).coins, 777);
    assert.equal(Round.pending(onDisk(disk)), null);
    assert.deepEqual(abandoned, [12]);
    assert.equal(last(p).level, 20);
  });

  it('a level begun while the write was retried is not touched', () => {
    const { disk, p, save } = launch(saved(12, 1000, (s) => unfinished(s, 12)));
    disk.blocked.add('save');
    p.offer(cloud());
    unfinished(save.data, 20, 'next');
    disk.blocked.delete('save');
    mock.timers.tick(RETRY_MS);
    assert.equal(Round.pending(onDisk(disk))?.attempt, 'next');
  });
});

describe('broken and newer cloud copies', () => {
  it('keeps the text of a broken copy, then asks to replace exactly that', () => {
    const { disk, p } = launch(saved(12, 1000), true);
    p.offer('{broken');
    assert.deepEqual(JSON.parse(disk.load(HOLD_KEY)), ['{broken']);
    assert.equal(p.pushes[0].replace, '{broken');
  });

  it('does not replace a broken copy that cannot be kept', () => {
    const disk = new Disk();
    disk.blocked.add(HOLD_KEY);
    const { p } = launch(saved(12, 1000), true, disk);
    p.offer('{broken');
    assert.equal(p.pushes.length, 0);
  });

  it('a damaged copy is used when it is further, replaced when it is not', () => {
    const damaged = (level: number) => {
      const t = JSON.parse(Cloud.pack(saved(level, 5000))) as Record<string, unknown>;
      t.coins = null;
      return JSON.stringify(t);
    };
    const a = launch(saved(10, 1000), true);
    a.p.offer(damaged(12));
    assert.equal(a.save.data.level, 12);
    const b = launch(saved(10, 1000), true);
    b.p.offer(damaged(10));
    assert.equal(b.save.data.level, 10);
    assert.equal(b.p.pushes[0].replace, damaged(10));
  });

  it('leaves a copy from a newer version alone', () => {
    const { p, save, disk } = launch(saved(10, 1000), true);
    p.offer('{"version":99,"level":99}');
    assert.equal(save.data.level, 10);
    assert.equal(p.pushes.length, 0);
    assert.equal(disk.load(HOLD_KEY), '');
  });
});

describe('two cloud copies (a Play snapshot conflict hands over both)', () => {
  /** A copy from another device with an unspent coin purchase and a better combo record */
  function bought(level: number): SaveData {
    const s = saved(level, 900, (x) => ((x.coins = 0), (x.bestCombo = 9)));
    const product = Iap.products(E).find((x) => (x.coins ?? 0) > 0);
    assert.ok(product);
    Iap.deliver(s, E, product.id, 'order-1');
    return s;
  }

  it('the dropped copy hands its purchase and records to the kept save, once, and it is uploaded', () => {
    const { p, save } = launch(saved(12, 1000), true);
    const other = bought(12);
    const paid = other.paid['order-1'];
    p.offer(Cloud.pack(saved(12, 1000)));
    p.offer(Cloud.pack(other));
    assert.deepEqual([save.data.coins, save.data.bestCombo], [paid, 9]);
    p.offer(Cloud.pack(other));
    assert.equal(save.data.coins, paid, 'never twice');
    assert.equal(last(p).coins, paid);
  });

  it('merges into the copy that is still waiting to be switched to', () => {
    const { p, save } = launch(saved(3, 5), true);
    let free = false;
    save.canRestore = () => free;
    const other = bought(12);
    p.offer(Cloud.pack(saved(20, 2000)));
    p.offer(Cloud.pack(other));
    free = true;
    save.tryRestore();
    assert.deepEqual([save.data.level, save.data.coins, save.data.bestCombo], [20, other.paid['order-1'], 9]);
    assert.equal(last(p).coins, other.paid['order-1']);
  });
});

describe('another iCloud account', () => {
  it('never uploads one account into another; both come back when switching', () => {
    const { disk, p, save } = launch(saved(12, 1000, (s) => (s.coins = 111)), true);
    p.offer(Cloud.pack(save.data));
    p.offer('', true, { from: 'a', to: 'b' });
    assert.deepEqual([save.data.level, save.data.coins, p.claims], [1, 0, 1]);
    assert.equal(last(p).level, 1);
    save.data.level = 3;
    save.write();
    // Back to the first account: what was set aside beats its older cloud copy
    p.offer(Cloud.pack(saved(8, 50)), true, { from: 'b', to: 'a' });
    assert.deepEqual([save.data.level, save.data.coins], [12, 111]);
    assert.equal(last(p).coins, 111);
    assert.deepEqual((JSON.parse(disk.load(OTHER_KEY)) as { account: string }[]).map((o) => o.account), ['b']);
  });

  it('does not switch, claim or upload while the old save cannot be set aside or the new one written', () => {
    const disk = new Disk();
    const { p, save } = launch(saved(12, 1000), true, disk);
    disk.blocked.add('save');
    p.offer(Cloud.pack(saved(4, 50)), true, { from: 'a', to: 'b' });
    save.data.coins = 9;
    save.write();
    assert.deepEqual([save.data.level, p.claims, p.pushes.length], [12, 0, 0]);
    disk.blocked.delete('save');
    assert.equal(save.tryRestore(), true);
    assert.deepEqual([save.data.level, p.claims], [4, 1]);
  });
});
