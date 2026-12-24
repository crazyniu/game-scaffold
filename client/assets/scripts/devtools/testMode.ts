// Test mode (scaffold devtools, docs/10 §9). Test builds have it: the web build, test APKs, iPhone dev installs.
// Release builds (IPA, AAB, release web: storeRelease in platform.json) never do: Boot passes can = false, title taps do
// nothing and a device that had it on ignores the stored flag (store review forbids hidden features, and robot play must
// not farm impressions on real ad units).
// Tap the settings title 10 times within 10 s (exactly 10) to switch it; reopened settings then show the hidden buttons
// (Level Lab with level pick, route, try, robot play and cheats; Ad test). Another 10 taps hide them again with no
// button and no text, so nobody can tell it exists (recordings and streams).
// On by default in test builds; switching it
// off stores '0' and it stays off. Debug-only: labels are written in place, not in the localization table.
/** Device storage (the platform's loadData / saveData) */
export interface Store {
  loadData(key: string): string;
  saveData(key: string, value: string): void;
}

const KEY = 'test_mode';
/** How many taps, within how long */
const TAPS = 10;
const WINDOW_MS = 10_000;

let on = false;
/** Whether this build may have test mode at all (decided by Boot from platform.json; never before) */
let allowed = false;
let platform: Store | null = null;
/** Test switches (toggled on the Ad test page, kept on the device; only effective while test mode is on) */
const FAKE_ADS_KEY = 'test_fake_ads';
const SAVE_FAIL_KEY = 'test_save_fail';
/** Pretend ads are not loaded: '' real; never = never loads; late = loads LATE_MS after the tap */
export type FakeAds = '' | 'never' | 'late';
export const LATE_MS = 5000;
let fakeAdsMode: FakeAds = '';
let saveFail = false;
const taps: number[] = [];

/** Read once at startup (Boot). can = false (release builds): no test mode, the stored "on" is ignored */
export function init(p: Store, can: boolean): void {
  platform = p;
  allowed = can;
  taps.length = 0;
  on = can && p.loadData(KEY) !== '0';
  const f = p.loadData(FAKE_ADS_KEY);
  fakeAdsMode = f === 'never' || f === 'late' ? f : '';
  saveFail = p.loadData(SAVE_FAIL_KEY) === '1';
}

/** Pretend ads are not loaded (device checks of ad wait timeouts and background cancels without going offline) */
export function fakeAds(): FakeAds {
  return on ? fakeAdsMode : '';
}

export function setFakeAds(v: FakeAds): void {
  fakeAdsMode = v;
  platform?.saveData(FAKE_ADS_KEY, v);
}

/** Pretend the main save cannot be written (Android's localStorage does not throw when full, so this can't be produced for real) */
export function saveBlocked(): boolean {
  return on && saveFail;
}

export function setSaveBlocked(v: boolean): void {
  saveFail = v;
  platform?.saveData(SAVE_FAIL_KEY, v ? '1' : '');
}

/** This build has test mode (the settings title only listens for taps then) */
export function isAvailable(): boolean {
  return allowed;
}

export function isOn(): boolean {
  return on;
}

export function set(v: boolean): void {
  if (!allowed) return;
  on = v;
  platform?.saveData(KEY, v ? '1' : '0');
}

/** One tap on the settings title (now in ms): true once 10 taps fall within 10 s (then the count restarts); always false without test mode */
export function tap(now: number): boolean {
  if (!allowed) return false;
  taps.push(now);
  while (taps.length > 0 && now - taps[0] > WINDOW_MS) taps.shift();
  if (taps.length < TAPS) return false;
  taps.length = 0;
  return true;
}
