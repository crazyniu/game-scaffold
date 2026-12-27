// The list of a previous identity's strings (tools/release/forbidden.mjs): in game.json, or outside git for a public repository.
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
// @ts-expect-error the tool is a .mjs without type declarations
import { comparable, forbidden, holds } from '../../tools/release/forbidden.mjs';

interface Found {
  list: { text: string; label: string }[];
  outside: number;
  problem: string;
}
const dir = mkdtempSync(join(tmpdir(), 'forbidden-'));
const find = (release: object): Found => forbidden({ release }, dir) as Found;

describe('strings of a previous identity', () => {
  it('without an outside list: com.example and what game.json names, shown as they are', () => {
    assert.deepEqual(find({}).list.map((s) => s.text), ['com.example']);
    const f = find({ forbiddenIds: ['com.old.game', ' '], forbiddenIdsFile: '' });
    assert.deepEqual([f.list.map((s) => s.label), f.outside, f.problem], [['"com.example"', '"com.old.game"'], 0, '']);
  });

  it('an outside list is read whole, groups and lists, notes left out, and its strings never stand in a label', () => {
    writeFileSync(join(dir, 'a.json'), JSON.stringify({ _comment: 'a note', studio: ['Old Studio', '旧工作室'], ids: { play: '12345678', ads: ['pub-99'] } }));
    const f = find({ forbiddenIdsFile: 'a.json' });
    assert.deepEqual(f.list.map((s) => s.text), ['com.example', 'Old Studio', '旧工作室', '12345678', 'pub-99']);
    assert.equal(f.outside, 4);
    assert.equal(f.problem, '');
    for (const s of f.list.slice(1)) assert.ok(!s.label.includes(s.text), s.label);
    assert.deepEqual(f.list.slice(1).map((s) => s.label), ['a.json studio #1', 'a.json studio #2', 'a.json ids.play #3', 'a.json ids.ads #4']);
  });

  it('a list that is named but missing, broken, empty or somewhere else is a problem, never a pass', () => {
    writeFileSync(join(dir, 'broken.json'), '{');
    writeFileSync(join(dir, 'empty.json'), '{"_comment":"nothing yet","studio":[]}');
    writeFileSync(join(dir, 'short.json'), '["ab"]');
    for (const name of ['missing.json', 'broken.json', 'empty.json', 'short.json', '../a.json']) assert.notEqual(find({ forbiddenIdsFile: name }).problem, '', name);
  });

  it('is found in a file whatever its case, Chinese too', () => {
    const file = comparable(Buffer.from('xx OLD STUDIO 旧工作室 yy', 'utf8')) as string;
    for (const s of ['Old Studio', '旧工作室']) assert.ok(file.includes(comparable(s) as string), s);
    assert.ok(!file.includes(comparable('新工作室') as string));
  });

  it('is no find where it is only the beginning of our own id', () => {
    const game = { codeName: 'room2', ios: { bundleId: 'top.room2', iapPrefix: 'room2.' }, android: { packageName: 'top.room2' } };
    const has = (file: string, s: string): boolean => holds(comparable(Buffer.from(file)), comparable(s), game) as boolean;
    assert.ok(!has('id=top.room2 save room2.save', 'top.room'));
    assert.ok(has('id=top.room2 old top.room end', 'top.room'));
    assert.ok(has('id=top.room3', 'top.room'));
    assert.ok(has('save room.save', 'room.'));
  });
});
