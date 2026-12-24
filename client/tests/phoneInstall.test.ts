// Installing on the owner's iPhone: what counts as "the save is the same" and which phone is meant (tools/native/phone_install.mjs)
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
// @ts-expect-error the tool is a .mjs without type declarations
import { iphones, saveDiff, saveSummary } from '../../tools/native/phone_install.mjs';

const SAVE = [{ key: 'g.save', value: '{"level":12,"coins":340,"noAds":true,"bag":{"hint":2}}' }, { key: 'g.lang', value: 'zh' }];

describe('phone install', () => {
  it('names every key that changed, went or came', () => {
    assert.deepEqual(saveDiff(SAVE, [...SAVE].reverse()), []);
    assert.deepEqual(saveDiff(SAVE, [{ key: 'g.save', value: '{"level":1}' }, { key: 'g.new', value: '1' }]), ['g.lang', 'g.new', 'g.save']);
    assert.deepEqual(saveDiff(SAVE, []), ['g.lang', 'g.save']);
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
  });
});
