// "Everything open" in test builds: whether this run opens every tab, entry, level and booster.

export interface TestOpenState {
  /** App Store IPA, Google Play AAB, release web / Playgama: never open */
  storeRelease: boolean;
  /** Device test build (platform.json testCheats or testOpen: test APK, iPhone dev builds) */
  testBuild: boolean;
  /** Web debug build opened with ?real=1&open=1 */
  urlOpen: boolean;
  /** The tester switched it off (long-press on the version in settings) */
  switchedOff: boolean;
}

/** Can this build open everything at all (the settings switch only exists then) */
export function testOpenAvailable(s: Omit<TestOpenState, 'switchedOff'>): boolean {
  return !s.storeRelease && (s.testBuild || s.urlOpen);
}

export function testOpen(s: TestOpenState): boolean {
  return testOpenAvailable(s) && !s.switchedOff;
}
