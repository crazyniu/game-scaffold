// Progress pictures (core/meta/pictures.ts, scaffold #28)
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import type { HomeConfig } from '../assets/scripts/core/config';
import * as Pictures from '../assets/scripts/core/meta/pictures';
import * as PlayerData from '../assets/scripts/core/meta/playerData';
import { Rng } from '../assets/scripts/core/rng/rng';
import { CLIENT, CONFIG, eco, fresh, readJson, ROOT } from './helpers';

const cfg = (): Pictures.PicturesConfig => readJson<HomeConfig>(join(CONFIG, 'home.json')).pictures;

describe('progress pictures', () => {
  it('config: 4 x 5 = 20 pieces (one chapter), every picture has an image and a reward', () => {
    const c = cfg();
    assert.equal(Pictures.per(c), 20);
    assert.ok(c.list.length >= 2);
    for (const id of c.list) assert.ok(existsSync(join(CLIENT, `assets/resources/ui/picture/${id}.jpg`)), id);
    assert.ok((c.reward.coins ?? 0) > 0 || (c.reward.skills ?? 0) > 0);
    const strings = readFileSync(join(ROOT, 'i18n/strings.csv'), 'utf8');
    for (const k of ['PIC_TITLE', 'PIC_DONE_N', 'PIC_COMPLETE']) assert.ok(strings.includes(`\n${k},`), k);
  });

  it('pieces follow cleared levels; picture rolls over and the list starts again', () => {
    const c = cfg();
    assert.deepEqual(Pictures.at(c, 0), { index: 0, id: c.list[0], pieces: 0, done: 0 });
    assert.deepEqual(Pictures.at(c, 19), { index: 0, id: c.list[0], pieces: 19, done: 0 });
    assert.deepEqual(Pictures.at(c, 20), { index: 1, id: c.list[1], pieces: 0, done: 1 });
    const n = c.list.length * 20 + 3;
    assert.equal(Pictures.at(c, n).id, c.list[0]);
    assert.equal(Pictures.at(c, n).pieces, 3);
  });

  it('first home arrival on an old save: no replay of past levels, no reward for past pictures', () => {
    const c = cfg();
    const s = fresh(eco(), 47);
    assert.equal(Pictures.pending(s, c), null);
    assert.equal(Pictures.unclaimed(s, c), 0);
    assert.equal(s.home.pictures.seen, 46);
    assert.equal(s.home.pictures.claimed, 2);
  });

  it('new player: started at load (level 1), so the first win is revealed on the first home arrival', () => {
    const c = cfg();
    const s = fresh(eco(), 1);
    Pictures.init(s, c);
    s.level = 2;
    assert.deepEqual(Pictures.pending(s, c), { from: 0, to: 1 });
  });

  it('new pieces are pending until seen; finishing a picture owes one reward, claimed once', () => {
    const c = cfg();
    const e = eco();
    const s = fresh(e, 18);
    Pictures.init(s, c);
    s.level = 20;
    assert.deepEqual(Pictures.pending(s, c), { from: 17, to: 19 });
    Pictures.markSeen(s);
    assert.equal(Pictures.pending(s, c), null);
    s.level = 22;
    assert.equal(Pictures.unclaimed(s, c), 1);
    const coins = s.coins;
    const prizes = Pictures.claim(s, c, 0, e, new Rng(1));
    assert.ok(prizes && prizes.length > 0);
    assert.equal(s.coins, coins + (c.reward.coins ?? 0));
    assert.equal(Pictures.unclaimed(s, c), 0);
    assert.equal(Pictures.claim(s, c, 0, e, new Rng(1)), null);
  });

  it('gallery slots: finished, current with pieces, locked; replays of old levels add nothing', () => {
    const c = cfg();
    const s = fresh(eco(), 26);
    assert.deepEqual(Pictures.slot(s, c, 0), { state: 'done', pieces: 20 });
    assert.deepEqual(Pictures.slot(s, c, 1), { state: 'current', pieces: 5 });
    assert.equal(Pictures.slot(s, c, 2).state, 'locked');
    assert.equal(Pictures.finishedCount(s, c), 1);
  });

  it('reveal order is a fixed shuffle of all cells, different per picture', () => {
    const c = cfg();
    const a = Pictures.revealOrder(c, c.list[0]);
    assert.deepEqual([...a].sort((x, y) => x - y), Array.from({ length: 20 }, (_, i) => i));
    assert.deepEqual(a, Pictures.revealOrder(c, c.list[0]));
    assert.notDeepEqual(a, Pictures.revealOrder(c, c.list[1]));
  });

  it('old saves without pictures load as not started', () => {
    const s = fresh(eco(), 30) as unknown as { home: Record<string, unknown> };
    delete s.home.pictures;
    const loaded = PlayerData.load(JSON.parse(JSON.stringify(s)), eco());
    assert.deepEqual(loaded.home.pictures, { seen: -1, claimed: -1 });
  });
});
