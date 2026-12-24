// What the settings inside a built store package must say (tools/release/package_config.mjs), and the private ids over game.json (tools/native/game.cjs)
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
// @ts-expect-error the tool is a .mjs without type declarations
import { splashCheck, switchProblems } from '../../tools/release/package_config.mjs';
import { CLIENT, ROOT, readJson } from './helpers';

const ours = Buffer.from('our picture');
const splash = (type: string, totalTime: number, picture?: Buffer): object => ({ splashScreen: { totalTime, logo: { type, ...(picture ? { base64: `data:image/png;base64,${picture.toString('base64')}` } : {}) } } });
const level = (settings: object, platform: string): string => (splashCheck(settings, platform, ours) as { level: string }).level;

describe('engine splash in the package', () => {
  it('our own picture passes; the engine logo fails on Android and wherever it is seen', () => {
    assert.equal(level(splash('custom', 1000, ours), 'android'), 'ok');
    assert.equal(level(splash('default', 2000), 'android'), 'bad');
    assert.equal(level(splash('default', 0), 'android'), 'bad');
    assert.equal(level(splash('default', 0), 'ios'), 'warn');
    assert.equal(level(splash('default', 1000), 'ios'), 'bad');
    assert.equal(level({}, 'android'), 'bad');
    assert.equal(level(splash('custom', 1000, Buffer.from('another one')), 'android'), 'bad');
  });

  it('the project keeps what Cocos needs for it: the uuid of the scaffold and, where the repo carries it, the registration', () => {
    assert.equal(readJson<{ uuid: string }>(join(CLIENT, 'package.json')).uuid, 'f15a5047-0b1e-4c2b-9a6e-5f0c0c7a3e01');
    const builder = readJson<{ 'splash-setting': { logo: { type: string } } }>(join(CLIENT, 'settings/v2/packages/builder.json'));
    assert.equal(builder['splash-setting'].logo.type, 'custom');
  });
});

describe('switches in the package', () => {
  it('a store package has every test switch off', () => {
    assert.deepEqual(switchProblems({ storeRelease: true, testCheats: false, testMode: false, testOpen: false }), []);
    assert.deepEqual(switchProblems({ release: true, testCheats: false }), [], 'older games call the field release');
    assert.match(switchProblems({ storeRelease: true, testOpen: true }).join(), /testOpen/);
    assert.match(switchProblems({ storeRelease: false, release: true }).join(), /storeRelease = false/);
    assert.equal(switchProblems({ testMode: true, testCheats: true }).length, 3);
  });
});

describe('game.local.json over game.json', () => {
  it('objects merge key by key, everything else is replaced; without the file game.json stands alone', () => {
    const { load } = createRequire(import.meta.url)('../../tools/native/game.cjs') as { load: (root: string) => object };
    const dir = mkdtempSync(join(tmpdir(), 'game-'));
    writeFileSync(join(dir, 'game.json'), '{"ads":{"enabled":true,"ios":{"banner":"test"}},"langs":["en","de"]}');
    assert.deepEqual(load(dir), { ads: { enabled: true, ios: { banner: 'test' } }, langs: ['en', 'de'] });
    writeFileSync(join(dir, 'game.local.json'), '{"ads":{"ios":{"banner":"real"}},"langs":["en"]}');
    assert.deepEqual(load(dir), { ads: { enabled: true, ios: { banner: 'real' } }, langs: ['en'] });
    assert.ok(readFileSync(join(ROOT, '.gitignore'), 'utf8').includes('game.local.json'), 'the real ids never go into git');
  });
});
