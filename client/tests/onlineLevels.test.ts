// Online levels (core/levels/online.ts, services/levels.ts, docs/15): manifest rules and the device cache.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  levelOf,
  manifestProblem,
  PACK_SIZE,
  packFile,
  packsToFetch,
  packStart,
  parseManifest,
  parsePack,
  type Manifest,
  type OnlineLevelsConfig,
  type PackRef,
} from '../assets/scripts/core/levels/online';
import { LevelStore, type LevelsHost } from '../assets/scripts/services/levels';

const CFG: OnlineLevelsConfig = { url: 'https://levels.example', game: 'demo', rules: 1, bundled: 10 };
const SHA = 'a'.repeat(64);
const name = (lv: number, v = ''): string => `level_${String(lv).padStart(4, '0')}${v}`;

function ref(from: number, to: number, version = 1): PackRef {
  return { from, to, file: packFile(version, from), sha256: SHA, bytes: 10 };
}

function manifest(top: number, version = 1, total = top, versions: Record<number, number> = {}): Manifest {
  const packs: PackRef[] = [];
  for (let from = 1; from <= top; from += PACK_SIZE) packs.push(ref(from, Math.min(top, from + PACK_SIZE - 1), versions[from] ?? version));
  return { game: 'demo', rules: 1, version, total, published: '2026-12-10T00:00:00Z', packs };
}

function packBody(from: number, to: number, tag: string): string {
  const files: Record<string, unknown> = {};
  for (let lv = from; lv <= to; lv++) files[name(lv)] = { lv, tag };
  return JSON.stringify({ files });
}

/** A server (url -> body) and device storage */
class Fake implements LevelsHost {
  server = new Map<string, string>();
  disk = new Map<string, string>();
  gets: string[] = [];
  offline = false;
  async httpGet(url: string): Promise<string | null> {
    this.gets.push(url);
    return this.offline ? null : (this.server.get(url) ?? null);
  }
  loadData(key: string): string {
    return this.disk.get(key) ?? '';
  }
  saveData(key: string, value: string): void {
    if (value) this.disk.set(key, value);
    else this.disk.delete(key);
  }
  publish(m: Manifest, tag: string): void {
    this.server.set(`${CFG.url}/demo/r1/manifest.json`, JSON.stringify(m));
    for (const p of m.packs) {
      const url = `${CFG.url}/demo/r1/${p.file}`;
      if (!this.server.has(url)) this.server.set(url, packBody(p.from, p.to, tag));
    }
  }
}

/** The package ships levels 1..10 tagged "bundled" */
const bundled = async (n: string): Promise<unknown> => {
  const lv = levelOf(n);
  return lv !== null && lv <= 10 ? { lv, tag: 'bundled' } : null;
};

describe('manifest rules', () => {
  it('level names: number from the file name, variants included, other files not levels', () => {
    assert.equal(levelOf('level_0012'), 12);
    assert.equal(levelOf('level_0012_t3'), 12);
    assert.equal(levelOf('level_0012_sun'), 12);
    assert.equal(levelOf('level_12345'), 12345);
    assert.equal(levelOf('showcase'), null);
    assert.equal(levelOf('level_12'), null);
    assert.equal(packStart(1), 1);
    assert.equal(packStart(50), 1);
    assert.equal(packStart(51), 51);
  });

  it('a manifest must cover 1..n in full packs, total within it, for this game and rules', () => {
    assert.equal(manifestProblem(manifest(120)), '');
    assert.match(manifestProblem(manifest(120, 1, 121)), /total/);
    const gap = manifest(120);
    gap.packs.splice(1, 1);
    assert.match(manifestProblem(gap), /out of order/);
    const short = manifest(120);
    short.packs[0] = { ...short.packs[0], to: 40 };
    assert.notEqual(manifestProblem(short), '');
    assert.equal(parseManifest(manifest(60), 'demo', 2), null);
    assert.equal(parseManifest(manifest(60), 'other', 1), null);
    assert.equal(parseManifest('nonsense', 'demo', 1), null);
  });

  it('a pack holds every level of its range (variants optional) and nothing else', () => {
    assert.ok(parsePack(JSON.parse(packBody(1, 50, 'x')), { from: 1, to: 50 }));
    assert.equal(parsePack(JSON.parse(packBody(1, 51, 'x')), { from: 1, to: 50 }), null);
    assert.equal(parsePack({ files: {} }, { from: 1, to: 50 }), null);
    // #219: a pack that lacks a base level is not complete
    assert.equal(parsePack(JSON.parse(packBody(1, 49, 'x')), { from: 1, to: 50 }), null);
    const withVariant = JSON.parse(packBody(51, 60, 'x')) as { files: Record<string, unknown> };
    withVariant.files[name(55, '_t3')] = {};
    assert.ok(parsePack(withVariant, { from: 51, to: 60 }));
  });

  it('only packs not stored yet are fetched, the one with the current level first', () => {
    const m = manifest(200, 3, 200, { 1: 1, 51: 3, 101: 3, 151: 2 });
    const stored = new Set([packFile(1, 1), packFile(1, 151)]);
    const order = packsToFetch(m, (r) => stored.has(r.file), 130).map((p) => p.from);
    assert.deepEqual(order, [101, 51, 151]);
  });
});

describe('device cache', () => {
  it('no network on first launch: the bundled levels and their count', async () => {
    const host = new Fake();
    host.offline = true;
    const store = new LevelStore(host, CFG, bundled);
    assert.equal(await store.refresh(), false);
    assert.equal(store.total(999), 10);
    assert.deepEqual(await store.level(name(3)), { lv: 3, tag: 'bundled' });
    assert.equal(await store.level(name(11)), null);
  });

  it('online: total and every level (1..10 too) come from R2, then from the cache without network', async () => {
    const host = new Fake();
    host.publish(manifest(120), 'v1');
    const store = new LevelStore(host, CFG, bundled);
    assert.equal(await store.refresh(), true);
    assert.equal(store.total(999), 120);
    assert.deepEqual(await store.level(name(3)), { lv: 3, tag: 'v1' });
    assert.deepEqual(await store.level(name(120)), { lv: 120, tag: 'v1' });
    host.offline = true;
    const again = new LevelStore(host, CFG, bundled);
    assert.equal(again.total(999), 120);
    assert.deepEqual(await again.level(name(77)), { lv: 77, tag: 'v1' });
  });

  it('a fixed level reaches the device; unchanged packs are not downloaded again', async () => {
    const host = new Fake();
    host.publish(manifest(120), 'v1');
    await new LevelStore(host, CFG, bundled).refresh();
    host.gets = [];
    host.publish(manifest(120, 2, 120, { 1: 2, 51: 1, 101: 1 }), 'v2');
    const store = new LevelStore(host, CFG, bundled);
    await store.refresh();
    assert.deepEqual(host.gets, [`${CFG.url}/demo/r1/manifest.json`, `${CFG.url}/demo/r1/v2/p0001.json`]);
    assert.deepEqual(await store.level(name(5)), { lv: 5, tag: 'v2' });
    assert.deepEqual(await store.level(name(60)), { lv: 60, tag: 'v1' });
  });

  it('a pack that fails: this session and the next launch stay on the version they have', async () => {
    const host = new Fake();
    host.publish(manifest(50), 'v1');
    await new LevelStore(host, CFG, bundled).refresh();
    host.publish(manifest(150, 2), 'v2');
    const last = `${CFG.url}/demo/r1/v2/p0101.json`;
    const body = host.server.get(last)!;
    host.server.delete(last);
    const store = new LevelStore(host, CFG, bundled);
    let told = 0;
    store.onChange(() => told++);
    await store.refresh(20);
    assert.equal(store.total(999), 50);
    assert.deepEqual(await store.level(name(20)), { lv: 20, tag: 'v1' });
    assert.equal(told, 0);
    assert.equal(new LevelStore(host, CFG, bundled).total(999), 50);
    // The missing pack is there: only that one is downloaded, and the pages hear of the new version once
    host.server.set(last, body);
    host.gets = [];
    await store.refresh(20);
    assert.deepEqual(host.gets, [`${CFG.url}/demo/r1/manifest.json`, last]);
    assert.equal(store.total(999), 150);
    assert.deepEqual(await store.level(name(20)), { lv: 20, tag: 'v2' });
    assert.equal(told, 1);
  });

  it('a player past the total takes the new version at once, pack by pack', async () => {
    const host = new Fake();
    host.publish(manifest(50), 'v1');
    await new LevelStore(host, CFG, bundled).refresh();
    host.publish(manifest(150, 2, 150, { 1: 1 }), 'v2');
    host.server.delete(`${CFG.url}/demo/r1/v2/p0101.json`);
    const store = new LevelStore(host, CFG, bundled);
    assert.equal(await store.ensure(51, 999), 150);
    assert.deepEqual(await store.level(name(51)), { lv: 51, tag: 'v2' });
    assert.equal(await store.level(name(120)), null);
    assert.equal(new LevelStore(host, CFG, bundled).total(999), 50);
  });

  it("a pack with a file the game can't play counts as not downloaded, from the server and from the device", async () => {
    const host = new Fake();
    host.publish(manifest(60), 'v1');
    await new LevelStore(host, CFG, bundled).refresh();
    const ok = (lv: number, file: unknown): boolean => {
      const f = file as { lv: number; tag: string };
      if (f.tag === 'broken') throw new Error('no such piece');
      return f.lv === lv;
    };
    host.publish(manifest(60, 2, 60, { 51: 1 }), 'broken');
    const store = new LevelStore(host, CFG, bundled, ok);
    await store.refresh();
    assert.equal(store.version, 1);
    assert.deepEqual(await store.level(name(20)), { lv: 20, tag: 'v1' });
    const key = 'levels.demo.r1.v1_p0051';
    host.disk.set(key, host.disk.get(key)!.replace('"lv":55', '"lv":56'));
    host.offline = true;
    assert.equal(await new LevelStore(host, CFG, bundled, ok).level(name(55)), null);
  });

  it('a level not downloaded yet is fetched when played; past the total asks again at most once a minute', async () => {
    const host = new Fake();
    host.publish(manifest(60), 'v1');
    let now = 0;
    const store = new LevelStore(host, CFG, bundled, undefined, () => now);
    assert.deepEqual(await store.level(name(55)), { lv: 55, tag: 'v1' });
    host.publish(manifest(100, 2, 100, { 1: 1 }), 'v2');
    now = 30_000;
    assert.equal(await store.ensure(61, 999), 60);
    now = 61_000;
    assert.equal(await store.ensure(61, 999), 100);
  });

  /** Answers only when told to */
  class Slow extends Fake {
    private open: (() => void)[] = [];
    override async httpGet(url: string): Promise<string | null> {
      await new Promise<void>((done) => this.open.push(done));
      return super.httpGet(url);
    }
    async answer(): Promise<void> {
      this.open.splice(0).forEach((done) => done());
      await new Promise<void>((done) => setImmediate(done));
    }
  }

  it('a level opened right after the first launch waits for the list that is on its way, not for the packs', async () => {
    const host = new Slow();
    host.publish(manifest(100), 'v1');
    const store = new LevelStore(host, CFG, bundled);
    void store.refresh(1);
    let total = 0;
    const asked = store.ensure(26, 999).then((n) => (total = n));
    await new Promise<void>((done) => setImmediate(done));
    assert.equal(total, 0);
    await host.answer();
    await asked;
    assert.equal(total, 100);
    // A level of the package never waits
    assert.equal(await new LevelStore(host, CFG, bundled).ensure(3, 999), 10);
  });

  it('a server that does not answer holds the level up for a few seconds only', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const host = new Slow();
    const store = new LevelStore(host, CFG, bundled);
    void store.refresh(1);
    let total = 0;
    const asked = store.ensure(26, 999).then((n) => (total = n));
    t.mock.timers.tick(5900);
    await new Promise<void>((done) => setImmediate(done));
    assert.equal(total, 0);
    t.mock.timers.tick(200);
    await asked;
    assert.equal(total, 10);
  });

  it('a game without online levels reads only the package and keeps its own count', async () => {
    const host = new Fake();
    const store = new LevelStore(host, undefined, bundled);
    assert.equal(store.total(500), 500);
    assert.deepEqual(await store.level(name(4)), { lv: 4, tag: 'bundled' });
    assert.equal(await store.refresh(), false);
    assert.deepEqual(host.gets, []);
  });

  it('#219: a new version that only half downloads never mixes with the old one after a restart', async () => {
    const host = new Fake();
    host.publish(manifest(100), 'v1');
    await new LevelStore(host, CFG, bundled).refresh();
    host.publish(manifest(100, 2), 'v2');
    host.server.delete(`${CFG.url}/demo/r1/v2/p0051.json`);
    const store = new LevelStore(host, CFG, bundled);
    await store.refresh(1);
    // this session: one pack of the new version is missing, so every level is still the old one
    assert.deepEqual(await store.level(name(20)), { lv: 20, tag: 'v1' });
    assert.deepEqual(await store.level(name(60)), { lv: 60, tag: 'v1' });
    // restart offline: the device's manifest is still v1 and so is every level
    host.offline = true;
    const again = new LevelStore(host, CFG, bundled);
    assert.equal(again.version, 1);
    assert.deepEqual(await again.level(name(20)), { lv: 20, tag: 'v1' });
    assert.deepEqual(await again.level(name(60)), { lv: 60, tag: 'v1' });
    // back online with the pack there: v2 is committed and the v1 packs are gone from the device
    host.offline = false;
    host.publish(manifest(100, 2), 'v2');
    await again.refresh();
    const third = new LevelStore(host, CFG, bundled);
    assert.equal(third.version, 2);
    assert.deepEqual(await third.level(name(60)), { lv: 60, tag: 'v2' });
    assert.deepEqual(
      Array.from(host.disk.keys()).sort(),
      ['levels.demo.r1.manifest', 'levels.demo.r1.v2_p0001', 'levels.demo.r1.v2_p0051'],
    );
  });

  it('#219: a pack missing a level is not cached as complete and is fetched again once fixed', async () => {
    const host = new Fake();
    const m = manifest(60);
    host.server.set(`${CFG.url}/demo/r1/manifest.json`, JSON.stringify(m));
    host.server.set(`${CFG.url}/demo/r1/v1/p0001.json`, packBody(1, 50, 'v1'));
    host.server.set(`${CFG.url}/demo/r1/v1/p0051.json`, packBody(51, 51, 'v1'));
    const store = new LevelStore(host, CFG, bundled);
    await store.refresh();
    assert.equal(await store.level(name(55)), null);
    assert.equal(new LevelStore(host, CFG, bundled).version, 0);
    host.server.set(`${CFG.url}/demo/r1/v1/p0051.json`, packBody(51, 60, 'v1'));
    const again = new LevelStore(host, CFG, bundled);
    assert.deepEqual(await again.level(name(55)), { lv: 55, tag: 'v1' });
  });

  it('#218: an app update that bumps rules never reads the old rules cache', async () => {
    const host = new Fake();
    host.publish(manifest(60), 'v1');
    await new LevelStore(host, CFG, bundled).refresh();
    host.offline = true;
    const r2 = new LevelStore(host, { ...CFG, rules: 2 }, bundled);
    assert.equal(r2.total(999), 10);
    assert.deepEqual(await r2.level(name(3)), { lv: 3, tag: 'bundled' });
    assert.equal(await r2.level(name(40)), null);
  });

  it('failed pack writes never commit their manifest on a second refresh', async () => {
    const host = new Fake();
    host.publish(manifest(50), 'v1');
    await new LevelStore(host, CFG, bundled).refresh();
    host.publish(manifest(50, 2), 'v2');
    const write = host.saveData.bind(host);
    const pack = 'levels.demo.r1.v2_p0001';
    let blocked = true;
    host.saveData = (key, value) => {
      if (blocked && key === pack) throw new Error('quota');
      write(key, value);
    };

    const store = new LevelStore(host, CFG, bundled);
    await store.refresh();
    await store.refresh();
    assert.deepEqual(await store.level(name(11)), { lv: 11, tag: 'v2' });

    const offline = new LevelStore(host, CFG, bundled);
    host.offline = true;
    assert.equal(offline.version, 1);
    assert.deepEqual(await offline.level(name(11)), { lv: 11, tag: 'v1' });

    blocked = false;
    host.offline = false;
    host.gets = [];
    await store.refresh();
    assert.deepEqual(host.gets, [`${CFG.url}/demo/r1/manifest.json`]);
    host.offline = true;
    const recovered = new LevelStore(host, CFG, bundled);
    assert.equal(recovered.version, 2);
    assert.deepEqual(await recovered.level(name(11)), { lv: 11, tag: 'v2' });
  });

  it('storage that throws: still works for the session', async () => {
    const host = new Fake();
    host.publish(manifest(60), 'v1');
    host.saveData = () => {
      throw new Error('quota');
    };
    const store = new LevelStore(host, CFG, bundled);
    await store.refresh();
    assert.deepEqual(await store.level(name(42)), { lv: 42, tag: 'v1' });
  });
});
