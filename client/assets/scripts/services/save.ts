// Reading and writing the save. What is in it: core/meta/save.ts, core/meta/playerData.ts; it lies in the platform's local storage.
// Key moments (level won, spending, claiming) call write(): local at once, then a copy goes to the cloud where there is one
// (iCloud, Play Games saved games, docs/04 §6). Native code pushes what it finds (offerCloud) and guards the uploads; this file decides
// which copy survives (rules: core/meta/cloud.ts) and when it is safe to swap the save.
import type { EconomyConfig } from '../core/config';
import * as Cloud from '../core/meta/cloud';
import * as PlayerData from '../core/meta/playerData';
import type { SaveData } from '../core/meta/save';
import type { Round } from '../core/play/round';
import { deepCopy, isObject } from '../core/util';
import * as TestMode from '../devtools/testMode';

/** Local storage of the platform (PlatformBase is one). A structural type, so tests need no engine */
export interface SaveStore {
  loadData(key: string): string;
  saveData(key: string, value: string): void;
}

/** Cloud save of the platform (PlatformBase is one) */
export interface CloudStore {
  /**
   * The first answer '' = the cloud is confirmed empty. switched: the cloud account changed (iOS, another iCloud account), so the local
   * save is the previous account's: `text` is the new account's copy ('' = none), and native code stops uploading until cloudClaim.
   * accounts: numbers of the previous (from) and new (to) account, good only on this device ('' = not known)
   */
  cloudWatch(onData: (text: string, switched?: boolean, accounts?: CloudAccounts) => void): void;
  /** The local save now belongs to the current cloud account (only iOS needs it) */
  cloudClaim?(): void;
  /**
   * replace: the cloud copy is exactly this broken text (already kept on this device): overwrite it even though it looks further. A copy
   * from a newer version is never overwritten
   */
  cloudSave(text: string, progress: number, replace?: string): void;
}

export interface CloudAccounts {
  from: string;
  to: string;
}

/** The unfinished level (App wires core/play/round.ts and services/run.ts) */
export interface CloudRuns {
  pending(save: SaveData): Round | null;
  /** Statistics: that attempt ends here. save: the one it belonged to */
  abandon(run: Round, save: SaveData): void;
}

/** A local save of a cloud account used before; plain text = account not known */
type OtherSave = string | { account: string; data: string };

/** Launch flags the save needs (LaunchFlags has them) */
export interface SaveFlags {
  boost: boolean;
  level: number;
}

const KEY = 'save';
/** The playtest build and page (?boost) keep a save of their own: its filled-up coins and boosters never reach the real one */
const PLAYTEST_KEY = 'save_playtest';
/** Only on this device: {at} once it has compared with a cloud copy, {at: -1} on a new install that has not yet */
const META_KEY = 'cloud';
/** Raw text of broken cloud copies, kept before they are overwritten (one may hold a purchase). JSON array of strings */
export const HOLD_KEY = 'cloud_hold';
/** No room left: the broken copy stays in the cloud (a stuck backup rather than a lost purchase) */
const HOLD_MAX = 8;
/** Local saves of cloud accounts used before: JSON array of {account, data}, newest last. Never uploaded to another account */
export const OTHER_KEY = 'save_other_account';
const OTHER_MAX = 4;
/** Seconds before a failed write is tried again */
const RETRY_SECONDS = 5;
/** Home does not pop anything up while the cloud may still answer, but not longer than this after the start */
const ANSWER_MS = 10_000;

export class Save {
  data!: SaveData;

  constructor(private readonly platform: SaveStore) {}

  private eco: EconomyConfig | null = null;
  private key = KEY;
  /** There was a save when the game started */
  private existed = false;
  /** Text of the last write: with the same contents savedAt stays (going to the background must not make this copy look newer) */
  private last = '';

  load(eco: EconomyConfig, flags: SaveFlags): void {
    this.eco = eco;
    this.key = flags.boost ? PLAYTEST_KEY : KEY;
    let text = this.platform.loadData(this.key);
    // First playtest start: goes on from a copy of the real save
    if (flags.boost && text === '') text = this.platform.loadData(KEY);
    let parsed: unknown = null;
    try {
      parsed = text !== '' ? JSON.parse(text) : null;
    } catch {
      console.warn('The save is broken, starting anew');
    }
    this.existed = isObject(parsed);
    const bad: string[] = [];
    this.data = PlayerData.load(parsed, eco, bad);
    if (bad.length > 0) console.warn('Save fields with a wrong type were repaired:', bad.join(' '));
    this.last = JSON.stringify(this.data);
    if (flags.boost) this.applyBoost(flags);
  }

  /** The game's very first start on this device? Noted beside the save: a launch is no progress and must not beat a cloud copy */
  recordLaunch(): boolean {
    const key = `${this.key}_opened`;
    let first = this.data.opens === 0;
    try {
      if (this.platform.loadData(key) === '1') first = false;
      else this.platform.saveData(key, '1');
    } catch (e) {
      console.warn('Could not persist the local launch marker', e);
    }
    // Goes out with the next real write
    const same = JSON.stringify(this.data) === this.last;
    this.data.opens += 1;
    if (same) this.last = JSON.stringify(this.data);
    return first;
  }

  /** Playtest: coins and boosters filled up, any level at once. A store package never gets here (launch.ts, apply.mjs) */
  private applyBoost(flags: SaveFlags): void {
    if (flags.level > 0) this.data.level = flags.level;
    this.data.coins = Math.max(this.data.coins, 99999);
    for (const id of Object.keys(this.data.tools)) this.data.tools[id] = Math.max(this.data.tools[id], 99);
  }

  // ---------------------------------------------------------------- writing

  /** A write failed (Boot: toast). Never thrown at the caller: a full storage must not stop the way to the result page */
  onFail: (() => void) | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  /** The real save still owes a write; one fault is told once */
  private failing = false;
  /** To do once the memory is safely on disk */
  private after: (() => void)[] = [];

  /** Calls fn after the next successful write (failed ones are tried again every few seconds) */
  afterWrite(fn: () => void): void {
    this.after.push(fn);
  }

  /** Changes are not on disk yet (purchases: a restore is not done before) */
  get unsaved(): boolean {
    return this.failing;
  }

  /**
   * Writes the save. Does not throw; a failed write is tried again until it works. In the sandbox its copy is never written; the real save
   * is, but only when it still owes a write (else a retry would be swallowed and an earlier reward lost).
   * localRoundOnly: only the unfinished level changed: to disk, so a kill loses no move, but no new savedAt and no upload
   */
  write(localRoundOnly = false): boolean {
    if (this.real && !this.failing) return true;
    return this.commit(localRoundOnly);
  }

  /** Writes the real save now, sandbox or not (purchases change realData and are finished only once it is written) */
  commit(localRoundOnly = false): boolean {
    const target = this.realData;
    const sync = !localRoundOnly || this.failing;
    let text = JSON.stringify(target);
    if (sync && text !== this.last) {
      // Only ever forward: with the phone's clock set back a new save must not look older than the last one
      target.savedAt = Math.max(Date.now(), target.savedAt + 1);
      text = JSON.stringify(target);
    }
    if (!this.put(text)) {
      if (!this.failing) {
        this.failing = true;
        this.onFail?.();
      }
      if (!this.retry) {
        this.retry = setTimeout(() => {
          this.retry = null;
          this.write();
        }, RETRY_SECONDS * 1000);
      }
      return false;
    }
    this.last = text;
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    this.failing = false;
    for (const fn of this.after.splice(0)) fn();
    if (sync) this.pushCloud(target);
    return true;
  }

  /** One try, tells nobody */
  private put(text: string): boolean {
    try {
      if (TestMode.saveBlocked()) throw new Error('test mode: the save pretends it cannot be written');
      this.platform.saveData(this.key, text);
      return true;
    } catch (e) {
      console.error('The save could not be written', e);
      return false;
    }
  }

  // ---------------------------------------------------------------- sandbox (test mode)

  /** The real save while the sandbox is on (data is then a copy of it) */
  private real: SaveData | null = null;

  /**
   * From here on changes stay in memory; leaveSandbox (arriving home) brings the real save back. Test packages use it when a level is
   * tried in test mode or the robot plays: a level-12 player who tries level 100 must not become a level-100 one
   */
  sandbox(): void {
    if (this.real) return;
    this.real = this.data;
    this.data = deepCopy(this.data);
  }

  get inSandbox(): boolean {
    return this.real !== null;
  }

  /** The real save: the one set aside while the sandbox is on, else data */
  get realData(): SaveData {
    return this.real ?? this.data;
  }

  /** Back to the real save, the sandbox's changes are gone; a write it still owes is done at once */
  leaveSandbox(): void {
    if (!this.real) return;
    this.data = this.real;
    this.real = null;
    if (this.failing) this.write();
  }

  // ---------------------------------------------------------------- cloud

  private cloud: CloudStore | null = null;
  private runs: CloudRuns | null = null;
  /** The cloud has answered in this launch (a copy, or confirmed empty) */
  private answered = false;
  /** This device has compared with a cloud copy at some time */
  private synced = false;
  /** A cloud copy better than the local one, waiting until the save may be swapped */
  private cloudPending: SaveData | null = null;
  private waiters: (() => void)[] = [];
  private attachedAt = 0;

  /** Whether the whole save may be swapped now (Boot: not in a level or on the result page, their reward would go astray) */
  canRestore: () => boolean = () => true;
  /** The save was switched to a cloud copy (Boot: toast, draw again). Before the pages exist it is only noted */
  onRestore: () => void = () => (this.restoredEarly = true);
  restoredEarly = false;
  /** The local save stayed but took purchases or records from the cloud copy (Boot: draw the coins again) */
  onCarry: (() => void) | null = null;

  /** A new device whose cloud has not answered yet: the loading page waits a moment for it (cloudReady) */
  get cloudUnknown(): boolean {
    return this.cloud !== null && !this.answered && !this.synced;
  }

  /** The cloud may answer any moment, or a copy waits to be switched to: don't pop anything up over it */
  get cloudWaiting(): boolean {
    if (this.cloudPending !== null || this.switchPending !== null) return true;
    return this.cloudUnknown && Date.now() - this.attachedAt < ANSWER_MS;
  }

  /** After load. Not in the playtest: its filled-up coins must never reach the cloud */
  attachCloud(cloud: CloudStore, runs: CloudRuns | null = null): void {
    this.cloud = cloud;
    this.runs = runs;
    this.attachedAt = Date.now();
    this.synced = this.wasSynced();
    cloud.cloudWatch((text, switched, accounts) => (switched ? this.offerSwitch(text, accounts) : this.offerCloud(text)));
  }

  /** A save without a note is from a version before the note existed: it has compared all along */
  private wasSynced(): boolean {
    try {
      const text = this.platform.loadData(META_KEY);
      if (text !== '') {
        const at = (JSON.parse(text) as { at?: unknown }).at;
        return typeof at === 'number' && at >= 0;
      }
      if (this.existed) return true;
      this.platform.saveData(META_KEY, JSON.stringify({ at: -1 }));
    } catch {
      // Can't tell: like a new install, the cloud wins at the same level
    }
    return false;
  }

  /** Done at the cloud's first answer, or after `seconds` */
  cloudReady(seconds: number): Promise<void> {
    if (!this.cloud || this.answered) return Promise.resolve();
    return new Promise((resolve) => {
      const timer = setTimeout(resolve, seconds * 1000);
      this.waiters.push(() => {
        clearTimeout(timer);
        resolve();
      });
    });
  }

  private answer(): void {
    this.answered = true;
    for (const done of this.waiters.splice(0)) done();
  }

  private markSynced(): void {
    this.synced = true;
    try {
      this.platform.saveData(META_KEY, JSON.stringify({ at: this.realData.savedAt }));
    } catch {
      // Not noted: the next launch counts as never compared
    }
  }

  /** A copy arrived from the cloud: switch to it if it is further (as soon as allowed), else upload ours */
  offerCloud(text: string): void {
    const eco = this.eco;
    if (!eco || !this.cloud) return;
    // Waiting for an account switch: nothing native code sends before the claim counts
    if (this.switchPending !== null) return;
    if (text === '') {
      this.answer();
      if (this.key !== KEY || this.failing || this.cloudPending) return;
      // Confirmed empty: the save on disk goes up as it is; one that was never written stays home
      const saved = Cloud.read(this.platform.loadData(KEY), eco);
      if (saved.kind === 'ok' && saved.data.savedAt > 0) this.pushCloud(saved.data);
      return;
    }
    const r = Cloud.read(text, eco);
    if (r.kind === 'future') {
      console.warn('[cloud] saved by a newer version: left alone');
      return;
    }
    // A damaged copy is still used (repaired) when it is further; otherwise it is kept aside and replaced
    if (r.kind === 'broken' || (r.damaged && r.data.level <= this.realData.level)) {
      this.answer();
      this.replaceBroken(text);
      return;
    }
    this.cloudBad = null;
    const cloudData = r.data;
    const waiting = this.cloudPending;
    if (waiting) {
      // Arriving later doesn't mean saved later
      if (Cloud.cloudWins(cloudData, waiting, true, eco)) {
        Cloud.carry(cloudData, waiting, eco);
        this.cloudPending = cloudData;
      } else {
        Cloud.carry(waiting, cloudData, eco);
      }
      this.tryRestore();
      return;
    }
    if (Cloud.cloudWins(cloudData, this.realData, this.synced, eco)) {
      this.cloudPending = cloudData;
      this.tryRestore();
    } else {
      this.answered = true;
      this.keepLocal(cloudData);
    }
    this.answer();
  }

  /** Keep the local save: take what only the cloud copy has, and upload if the two differ */
  private keepLocal(cloudData: SaveData): void {
    const eco = this.eco;
    if (!eco) return;
    const local = this.realData;
    const differs = !Cloud.sameProgress(local, cloudData, eco);
    const took = Cloud.carry(local, cloudData, eco);
    this.markSynced();
    if (took) {
      this.commit();
      this.onCarry?.();
    } else if (differs) {
      this.pushCloud(local);
    }
  }

  private holds = 0;

  /** Don't swap the save until the returned function is called: what an ad pays must land in the save it was watched in */
  hold(): () => void {
    this.holds += 1;
    let held = true;
    return () => {
      if (held) this.holds -= 1;
      held = false;
    };
  }

  /** Switch to a waiting cloud copy if allowed now (Boot calls this every second). True if switched. Never in the sandbox */
  tryRestore(): boolean {
    const eco = this.eco;
    if (!eco || this.real || this.holds > 0 || !this.canRestore()) return false;
    if (this.switchPending !== null) {
      if (!this.applySwitch(this.switchPending, this.switchAccounts)) return false;
      this.onRestore();
      return true;
    }
    const cloudData = this.cloudPending;
    if (!cloudData) return false;
    this.cloudPending = null;
    this.answered = true;
    // The local save may have moved on while the copy waited (a level was won): compare again
    if (!Cloud.cloudWins(cloudData, this.data, this.synced, eco)) {
      this.keepLocal(cloudData);
      return false;
    }
    const local = this.data;
    const next = Cloud.adopt(deepCopy(cloudData), local);
    // What this device adds is not in the cloud copy yet: stamped newer, so the upload is accepted
    if (Cloud.carry(next, local, eco, true) || !Cloud.sameProgress(next, cloudData, eco)) next.savedAt = Math.max(Date.now(), cloudData.savedAt + 1);
    this.swap(next);
    this.onRestore();
    return true;
  }

  /** Replace the save. The unfinished level goes with the old one: both lie in the same text, so a kill can't separate them */
  private swap(next: SaveData): void {
    const old = this.data;
    const run = this.runs?.pending(old) ?? null;
    this.data = next;
    this.last = JSON.stringify(next);
    this.afterWrite(() => {
      if (run) this.runs?.abandon(run, old);
      this.markSynced();
    });
    // Also replaces anything older still queued in native code
    this.write();
  }

  private pushCloud(d: SaveData): void {
    // Never before it is known what the cloud holds (new installs), nor over a copy that waits to be switched to
    if (!this.cloud || this.key !== KEY || this.cloudPending || this.switchPending !== null) return;
    if (!this.answered && !this.synced) return;
    this.cloud.cloudSave(Cloud.pack(d), d.level, this.cloudBad ?? undefined);
  }

  // ------------------------------------------------ another iCloud account

  /** Account switch not applied yet: the new account's cloud text ('' = none); null = not waiting */
  private switchPending: string | null = null;
  private switchAccounts: CloudAccounts | undefined;

  offerSwitch(text: string, accounts?: CloudAccounts): void {
    if (!this.eco) return;
    this.switchPending = text;
    this.switchAccounts = accounts;
    this.cloudPending = null;
    this.tryRestore();
    this.answer();
  }

  /**
   * Switch to the new account's save: the local one is set aside first (never uploaded to the new account, never lost), then comes the
   * further of the new account's cloud copy and the copy set aside when that account was here last, or a new save. The account is claimed
   * only once that is written. If the old save can't be set aside, nothing happens
   */
  private applySwitch(text: string, accounts?: CloudAccounts): boolean {
    const eco = this.eco;
    if (!eco) return false;
    const r = text === '' ? null : Cloud.read(text, eco);
    // From a newer build: everything stays as it is (looked at every second, so before anything is written)
    if (r?.kind === 'future') return false;
    const local = this.data;
    const to = accounts?.to ?? '';
    // Read the target's own copies before setting this one aside, which may push the oldest out
    let mine: SaveData | null = null;
    for (const d of this.othersOf(to)) if (!mine || Cloud.cloudWins(d, mine, true, eco)) mine = d;
    if (!this.keepOther(JSON.stringify(local), accounts?.from ?? '', mine ? to : '')) {
      console.warn('[cloud] the account changed but the old save could not be set aside: not switching');
      return false;
    }
    const cloudData = r?.kind === 'ok' ? r.data : null;
    let base = cloudData ? deepCopy(cloudData) : null;
    if (mine && (!base || Cloud.cloudWins(mine, base, true, eco))) {
      if (base) Cloud.carry(mine, base, eco);
      base = mine;
    } else if (mine && base) {
      Cloud.carry(base, mine, eco, true);
    }
    const next = Cloud.adopt(base ?? PlayerData.create(eco), local);
    if (cloudData && !Cloud.sameProgress(next, cloudData, eco)) next.savedAt = Math.max(Date.now(), cloudData.savedAt + 1);
    if (!this.put(JSON.stringify(next))) return false;
    this.switchPending = null;
    this.switchAccounts = undefined;
    this.cloudBad = null;
    this.answered = true;
    if (mine) this.dropOthers(to);
    this.cloud?.cloudClaim?.();
    this.swap(next);
    return true;
  }

  /** null: what is there can't be read, so don't write over it */
  private readOthers(): OtherSave[] | null {
    let list: unknown;
    try {
      list = JSON.parse(this.platform.loadData(OTHER_KEY) || '[]');
    } catch {
      return null;
    }
    const ok = (x: unknown): x is OtherSave =>
      typeof x === 'string' || (isObject(x) && typeof x.account === 'string' && typeof x.data === 'string');
    return Array.isArray(list) && list.every(ok) ? list : null;
  }

  private writeOthers(list: OtherSave[]): boolean {
    try {
      this.platform.saveData(OTHER_KEY, JSON.stringify(list));
      return true;
    } catch (e) {
      console.error('[cloud] could not set the previous account aside', e);
      return false;
    }
  }

  /** Set a save aside; when full the oldest goes, except those of the account being switched back to (`keep`) */
  private keepOther(text: string, account: string, keep = ''): boolean {
    const list = this.readOthers();
    if (!list) return false;
    const entry: OtherSave = account === '' ? text : { account, data: text };
    const rest = [...list.filter((x) => (typeof x === 'string' ? x : x.data) !== text), entry];
    const kept = (x: OtherSave) => keep !== '' && typeof x !== 'string' && x.account === keep;
    let room = OTHER_MAX;
    const out: OtherSave[] = [];
    for (let i = rest.length - 1; i >= 0; i--) {
      if (kept(rest[i])) out.push(rest[i]);
      else if (room > 0) {
        out.push(rest[i]);
        room--;
      }
    }
    return this.writeOthers(out.reverse());
  }

  private othersOf(account: string): SaveData[] {
    const eco = this.eco;
    if (!eco || account === '') return [];
    const out: SaveData[] = [];
    for (const x of this.readOthers() ?? []) {
      if (typeof x === 'string' || x.account !== account) continue;
      const r = Cloud.read(x.data, eco);
      if (r.kind === 'ok') out.push(r.data);
    }
    return out;
  }

  private dropOthers(account: string): void {
    const list = this.readOthers();
    if (!list) return;
    const rest = list.filter((x) => typeof x === 'string' || x.account !== account);
    if (rest.length !== list.length) this.writeOthers(rest);
  }

  // ------------------------------------------------ broken cloud copy

  /** Broken cloud text that is kept on this device: native code may overwrite exactly that */
  private cloudBad: string | null = null;

  /** Without this a broken copy that looks further would block the backup for good */
  private replaceBroken(text: string): void {
    if (!this.keepBroken(text)) {
      console.warn('[cloud] the broken copy could not be kept aside: not replacing it');
      return;
    }
    this.cloudBad = text;
    this.pushCloud(this.realData);
  }

  private keepBroken(text: string): boolean {
    let list: unknown;
    try {
      list = JSON.parse(this.platform.loadData(HOLD_KEY) || '[]');
    } catch {
      return false;
    }
    if (!Array.isArray(list) || !list.every((x) => typeof x === 'string')) return false;
    if (list.includes(text)) return true;
    if (list.length >= HOLD_MAX) return false;
    try {
      this.platform.saveData(HOLD_KEY, JSON.stringify([...list, text]));
      return true;
    } catch (e) {
      console.error('[cloud] could not keep the broken copy', e);
      return false;
    }
  }
}
