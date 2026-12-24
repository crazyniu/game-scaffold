// Test mode (devtools/testMode.ts, docs/10 §9): on by default in test builds, never in release builds,
// toggled by exactly 10 taps on the settings title within 10 s.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as TestMode from '../assets/scripts/devtools/testMode';

class Disk {
  readonly map = new Map<string, string>();
  loadData(k: string): string {
    return this.map.get(k) ?? '';
  }
  saveData(k: string, v: string): void {
    this.map.set(k, v);
  }
}

/** Ten taps 0.5 s apart from `start` ms; the result of each */
function tenTaps(start: number): boolean[] {
  return Array.from({ length: 10 }, (_, i) => TestMode.tap(start + i * 500));
}

describe('test mode', () => {
  it('is on by default in a test build and stays off once switched off', () => {
    const disk = new Disk();
    TestMode.init(disk, true);
    assert.equal(TestMode.isAvailable(), true);
    assert.equal(TestMode.isOn(), true);
    TestMode.set(false);
    assert.equal(disk.loadData('test_mode'), '0');
    TestMode.init(disk, true);
    assert.equal(TestMode.isOn(), false, 'a restart keeps it off');
    TestMode.set(true);
    TestMode.init(disk, true);
    assert.equal(TestMode.isOn(), true);
  });

  it('does not exist in a release build, even on a device that had it on', () => {
    const disk = new Disk();
    disk.saveData('test_mode', '1');
    disk.saveData('test_fake_ads', 'never');
    disk.saveData('test_save_fail', '1');
    TestMode.init(disk, false);
    assert.equal(TestMode.isAvailable(), false);
    assert.equal(TestMode.isOn(), false);
    assert.deepEqual(tenTaps(1000), Array(10).fill(false));
    TestMode.set(true);
    assert.equal(TestMode.isOn(), false);
    assert.equal(TestMode.fakeAds(), '', 'test switches are off with it');
    assert.equal(TestMode.saveBlocked(), false);
  });

  it('switches on exactly the tenth tap within 10 s', () => {
    TestMode.init(new Disk(), true);
    const r = tenTaps(5000);
    assert.deepEqual(r, [...Array(9).fill(false), true]);
    // the count starts over after a switch
    assert.equal(TestMode.tap(10_000), false);
  });

  it('forgets taps older than 10 s', () => {
    TestMode.init(new Disk(), true);
    for (let i = 0; i < 9; i++) assert.equal(TestMode.tap(i * 100), false);
    // the first nine are more than 10 s old by now
    assert.equal(TestMode.tap(20_000), false);
    assert.deepEqual(tenTaps(30_000).slice(-1), [true]);
  });
});
