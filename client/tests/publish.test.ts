// ./run.sh level-publish and level-readback (docs/15 §5) into a folder: what goes online and what the app reads back, no network.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, it } from 'node:test';
import { generate } from '../assets/scripts/core/demo/level';
import { levelName, type Manifest, type OnlineLevelsConfig } from '../assets/scripts/core/levels/online';
import { buildPacks, folder, goLive, onlineConfig, publish } from '../tools/level/publish';
import { readBack } from '../tools/level/readback';
import { levels, ROOT } from './helpers';

const dir = mkdtempSync(join(tmpdir(), 'levels-'));
const out = mkdtempSync(join(tmpdir(), 'publish-'));
after(() => {
  for (const d of [dir, out]) rmSync(d, { recursive: true, force: true });
});

const CFG: OnlineLevelsConfig = { url: 'https://levels.example', game: 'demo', rules: 1, bundled: 10 };
const cfg = levels();
const write = (id: number, content = id): void => writeFileSync(join(dir, `${levelName(id)}.json`), JSON.stringify({ ...generate(cfg, content), id }));
for (let id = 1; id <= 60; id++) write(id);
writeFileSync(join(dir, 'showcase.json'), '{}');

const at = (file: string): string => join(out, 'demo/r1', file);
const live = (): Manifest => JSON.parse(readFileSync(at('manifest.json'), 'utf8')) as Manifest;
const send = async (o: { to?: number; total?: number; dryRun?: boolean } = {}): Promise<string> => {
  const said: string[] = [];
  await publish(folder(out), CFG, buildPacks(dir, o.to), o, (l) => said.push(l));
  return said.join('\n');
};
const back = (range?: [number, number], from?: number): Promise<string[]> =>
  readBack({ root: ROOT, cfg: CFG, dir, range, from, get: async (url) => folder(out).get(url.slice(CFG.url.length + 1)) });

it('publishing uploads what changed, reading back finds the files of the repo, also over an older version', async () => {
  assert.match(await send({ dryRun: true }), /upload 2 pack\(s\)[^]*nothing uploaded/);
  assert.equal(existsSync(at('manifest.json')), false);
  await assert.rejects(back(), /no manifest/);

  await send();
  assert.deepEqual(live().packs.map((p) => [p.from, p.to, p.file]), [
    [1, 50, 'v1/p0001.json'],
    [51, 60, 'v1/p0051.json'],
  ]);
  for (const p of live().packs) assert.equal(readFileSync(at(p.file)).length, p.bytes);
  assert.match(await send(), /nothing changed/);
  assert.match((await back())[0], /fresh device: r1 v1, 60 levels; 1-60 /);

  write(55, 20);
  await assert.rejects(back(), /level 55 is not the file in this repo/);
  assert.match(await send(), /upload 1 pack\(s\)\n {2}v2\/p0051\.json/);
  assert.deepEqual(live().packs.map((p) => p.file), ['v1/p0001.json', 'v2/p0051.json']);
  assert.match((await back([40, 58], 1)).join('\n'), /fresh device: r1 v2, 60 levels; 40-58 [^]*device with v1: r1 v2, /);

  // Back to version 1, then on: a number is never used twice
  await goLive(folder(out), CFG, 1, false, () => {});
  assert.equal(live().version, 1);
  await send({ total: 40 });
  assert.deepEqual([live().version, live().total], [3, 40]);
  await assert.rejects(goLive(folder(out), CFG, 9, false, () => {}), /version 9 was never published/);
});

it('a level the app cannot win, a missing pack, a gap and a wrong total are all told', async () => {
  const file = join(dir, `${levelName(7)}.json`);
  const whole = readFileSync(file, 'utf8');
  writeFileSync(file, JSON.stringify({ ...JSON.parse(whole), ref: [] }));
  await send();
  await assert.rejects(back(), /level 7: its solution does not win/);
  writeFileSync(file, whole);
  await send();
  rmSync(at(live().packs[0].file));
  await assert.rejects(back(), /level 1 is not the file in this repo/);
  rmSync(file);
  assert.throws(() => buildPacks(dir), /level_0007\.json is missing/);
  assert.throws(() => buildPacks(join(dir, 'none')), /no level files/);
  await assert.rejects(send({ to: 6, total: 7 }), /--total 7 is above/);
  assert.throws(() => onlineConfig(readFileSync(join(ROOT, 'game.json'), 'utf8')), /onlineLevels\.enabled is not true/);
});
