// Installing on the owner's iPhone: what counts as "the save is the same" and which phone is meant (tools/native/phone_install.mjs)
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
// @ts-expect-error the tool is a .mjs without type declarations
import { iphones, playedOn, saveDiff, saveSummary } from '../../tools/native/phone_install.mjs';

const SAVE = [{ key: 'g.save', value: '{"level":12,"coins":340,"noAds":true,"bag":{"hint":2}}' }, { key: 'g.lang', value: 'zh' }];

describe('phone install', () => {
  it('names every key that changed, went or came', () => {
    assert.deepEqual(saveDiff(SAVE, [...SAVE].reverse()), []);
    assert.deepEqual(saveDiff(SAVE, [{ key: 'g.save', value: '{"level":1}' }, { key: 'g.new', value: '1' }]), ['g.lang', 'g.new', 'g.save']);
    assert.deepEqual(saveDiff(SAVE, []), ['g.lang', 'g.save']);
  });

  it('knows a save that was played on during the install from one that lost something', () => {
    const save = (o: object) => [{ key: 'g.save', value: JSON.stringify({ level: 12, coins: 340, noAds: true, iapAll: ['a'], savedAt: 50, ...o }) }, SAVE[1]];
    const was = save({});
    // Coins may be spent, and a move inside a level changes the save without a new savedAt
    for (const o of [{ level: 13, savedAt: 60 }, { coins: 10, savedAt: 60 }, { round: { level: 12 } }]) assert.ok(playedOn(was, save(o)), JSON.stringify(o));
    for (const o of [{ level: 11, savedAt: 60 }, { savedAt: 40 }, { noAds: false, savedAt: 60 }, { iapAll: [], savedAt: 60 }]) assert.ok(!playedOn(was, save(o)), JSON.stringify(o));
    assert.ok(!playedOn(was, was));
    assert.ok(!playedOn(was, save({ level: 13, savedAt: 60 }).slice(0, 1)), 'a key is gone');
    assert.ok(!playedOn(was, [was[0], { key: 'g.lang', value: 'en' }]), 'no save moved on');
  });

  it('does not excuse persistent data loss under an unchanged savedAt', () => {
    const save = (o: object) => [{ key: 'g.save', value: JSON.stringify(o) }, SAVE[1]];
    const data = { level: 12, coins: 340, savedAt: 50, noAds: true, iapAll: ['a'], opens: 3, playing: 12, round: { level: 12, moved: false }, paid: { a: 200 }, home: { market: { owned: ['tub'] } } };
    const was = save(data);
    for (const update of [
      { coins: 0 }, { level: 13 }, { opens: 2 }, { paid: { a: 0 } }, { paid: {} }, { home: { market: { owned: [] } } },
      { home: undefined }, { opens: undefined },
    ]) assert.ok(!playedOn(was, save({ ...data, ...update })), JSON.stringify(update));
    assert.ok(playedOn(was, save({ ...data, round: { ...data.round, moved: true } })));
    assert.ok(playedOn(was, save({ ...data, playing: 0, round: undefined, opens: 4 })));
    assert.ok(playedOn(was, save({ ...data, home: { ...data.home, newDefault: true }, newField: 0 })));
    assert.ok(playedOn(was, save({ ...data, coins: 10, paid: { a: 0 }, savedAt: 51 })));
  });

  const records = { level: 12, savedAt: 50, coins: 340, bestCombo: 9, starLine: '3102', home: { achieved: ['firstWin', 'combo'] }, round: { level: 12 } };
  const rows = (data: object) => [{ key: 'g.save', value: JSON.stringify(data) }, SAVE[1]];
  const was = rows(records);
  const moved = (o: object) => rows({ ...records, level: 13, savedAt: 60, ...o });

  it('does not excuse a lost best combo under a newer savedAt', () => {
    for (const bestCombo of [0, 8, undefined, null, 'not a number']) assert.ok(!playedOn(was, moved({ bestCombo })));
    assert.ok(playedOn(was, moved({ bestCombo: 10 })));
  });

  it('preserves best stars at every level under a newer savedAt', () => {
    for (const starLine of ['2303', '3301', '310', '', undefined, null, '310x']) assert.ok(!playedOn(was, moved({ starLine })));
    assert.ok(playedOn(was, moved({ starLine: '33023' })));
  });

  it('preserves each earned achievement under a newer savedAt', () => {
    for (const home of [{ achieved: [] }, { achieved: ['combo'] }, { achieved: 'firstWin combo' }, {}, undefined]) assert.ok(!playedOn(was, moved({ home })));
    assert.ok(playedOn(was, moved({ home: { achieved: ['combo', 'new', 'firstWin'] } })));
  });

  it('still accepts newer gameplay, spending, round changes and added or repaired migration records', () => {
    assert.ok(playedOn(was, moved({ coins: 10, round: { level: 13, moved: true } })));
    assert.ok(playedOn(was, moved({ round: undefined })));
    const legacy = { level: 12, savedAt: 50, coins: 340 };
    assert.ok(playedOn(rows(legacy), rows({ ...legacy, savedAt: 60, bestCombo: 0, starLine: '', home: { achieved: [] } })));
    assert.ok(playedOn(rows({ ...legacy, bestCombo: '9', starLine: '', home: { achieved: ['firstWin', null] } }),
      rows({ ...legacy, savedAt: 60, bestCombo: 9, starLine: '', home: { achieved: ['firstWin'] } })));
  });

  it('says the numbers of the save in one line', () => {
    assert.equal(saveSummary(SAVE), 'g.save: level 12, coins 340, noAds true');
    assert.equal(saveSummary([{ key: 'g.lang', value: 'zh' }]), '1 keys, none of them a save');
  });

  it('takes only a paired iPhone that can be reached', () => {
    const phone = (udid: string, tunnelState: string, pairingState = 'paired', deviceType = 'iPhone') => ({ hardwareProperties: { udid, deviceType }, connectionProperties: { tunnelState, pairingState }, deviceProperties: { name: udid } });
    const json = { result: { devices: [phone('a', 'disconnected'), phone('b', 'unavailable'), phone('c', 'connected', 'unpaired'), phone('d', 'connected', 'paired', 'iPad')] } };
    assert.deepEqual(iphones(json), [{ udid: 'a', name: 'a' }]);
    assert.deepEqual(iphones({}), []);
    const mac = (reality: string) => ({ hardwareProperties: { deviceType: 'iPhone', udid: reality, reality }, connectionProperties: { pairingState: 'paired', tunnelState: 'disconnected' }, deviceProperties: { name: reality } });
    assert.deepEqual(iphones({ result: { devices: [mac('simulated'), mac('physical')] } }).map((d: { udid: string }) => d.udid), ['physical']);
  });
});
