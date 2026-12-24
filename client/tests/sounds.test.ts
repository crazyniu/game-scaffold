// Every sound the code asks for has a file and every file is used (core/sounds.ts, resources/audio)
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ALL_SOUNDS, MUSIC_FILE, soundFile } from '../assets/scripts/core/sounds';

const assets = fileURLToPath(new URL('../assets/', import.meta.url));
const audio = join(assets, 'resources/audio');
const files = readdirSync(audio).filter((f) => !f.endsWith('.meta'));

test('a file for each sound, a sound for each file', () => {
  const wanted = ALL_SOUNDS.map((n) => `${n}.wav`).concat(`${MUSIC_FILE}.mp3`);
  assert.deepEqual(files.slice().sort(), wanted.sort());
});

test('every name in the code is known', () => {
  const names = new Set<string>();
  const walk = (dir: string): void => {
    for (const f of readdirSync(dir)) {
      const path = join(dir, f);
      if (statSync(path).isDirectory()) walk(path);
      else if (f.endsWith('.ts'))
        for (const [, call] of readFileSync(path, 'utf8').matchAll(/\b(?:sfx\(|sound: )([^,)}\n]*)/g))
          for (const [, name] of call.replace(/[\w.]+ === '\w+'/g, '').matchAll(/'(\w+)'/g)) names.add(name);
    }
  };
  walk(join(assets, 'scripts'));
  assert.ok(names.size > 8, 'the calls are found');
  for (const name of names) assert.ok(soundFile(name), name);
  // A booster plays the sound of its id
  const eco = JSON.parse(readFileSync(join(assets, 'resources/config/economy.json'), 'utf8')) as { skills: { order: string[] } };
  for (const id of eco.skills.order) assert.ok(soundFile(id), id);
  assert.equal(soundFile('nothing'), null);
});

test('hits rise with the combo and stay at the top, tiers have four steps, others vary', () => {
  assert.deepEqual([-1, 0, 3, 10, 40].map((n) => soundFile('hit', n)), ['hit_0', 'hit_0', 'hit_3', 'hit_10', 'hit_10']);
  assert.deepEqual([0, 1, 4, 9].map((n) => soundFile('tier', n)), ['tier_1', 'tier_1', 'tier_4', 'tier_4']);
  assert.deepEqual([0, 0.5, 0.99].map((r) => soundFile('pop', 0, () => r)), ['pop_0', 'pop_1', 'pop_2']);
});
