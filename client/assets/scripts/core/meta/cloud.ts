// Cloud save rules (docs/04 §6): what the cloud text looks like and which of two saves survives. Pure logic; the flow is in
// services/save.ts and the upload guards are native (GameCloud.java, GameBridge.mm), which compare by the same rule.
// Change one, change all three.
//
// Rule: never lose progress. The further level wins; at the same level the later savedAt wins, and a tie keeps the cloud. A
// device that has never compared with the cloud (new install, cleared data) also takes the cloud at the same level, so a fresh
// level 1 can't replace a level 1 that holds coins.
import { deepCopy, isObject } from '../util';
import type { EconomyConfig } from '../config';
import * as Iap from './iap';
import * as PlayerData from './playerData';
import * as Review from './review';
import type { SaveData } from './save';
import { bestLine } from './starLine';

/** The text for the cloud: the whole save without the unfinished level, which belongs to this device */
export function pack(save: SaveData): string {
  const { round: _round, playing: _playing, ...portable } = save;
  return JSON.stringify(portable);
}

/**
 * ok: a save this build can use (damaged = some field had the wrong type and was repaired). future: written by a newer build,
 * leave it alone. broken: not a save; the caller keeps the text and may replace it
 */
export type CloudRead = { kind: 'ok'; data: SaveData; damaged: boolean } | { kind: 'future' } | { kind: 'broken' };

export function read(text: string, eco: EconomyConfig): CloudRead {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { kind: 'broken' };
  }
  if (!isObject(raw)) return { kind: 'broken' };
  if (typeof raw.version === 'number' && raw.version > PlayerData.VERSION) return { kind: 'future' };
  if (raw.version !== PlayerData.VERSION) return { kind: 'broken' };
  const bad: string[] = [];
  const data = PlayerData.load(raw, eco, bad);
  return { kind: 'ok', data, damaged: bad.length > 0 };
}

/** Fields that don't count as progress when comparing contents: the device's own ones, and when the copy was written */
const NOT_PROGRESS = ['settings', 'review', 'playing', 'round', 'opens', 'savedAt'] as const;

export function sameProgress(a: SaveData, b: SaveData, eco: EconomyConfig): boolean {
  return progressText(a, eco) === progressText(b, eco);
}

function progressText(save: SaveData, eco: EconomyConfig): string {
  const data = PlayerData.load(deepCopy(save), eco) as unknown as Record<string, unknown>;
  for (const k of NOT_PROGRESS) delete data[k];
  return stableJson(data);
}

/** JSON with sorted keys: two saves whose fields were written in a different order still compare equal */
function stableJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableJson).join(',')}]`;
  if (isObject(v)) {
    const keys = Object.keys(v).filter((k) => v[k] !== undefined).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${stableJson(v[k])}`).join(',')}}`;
  }
  return JSON.stringify(v) ?? 'null';
}

/** Whether the cloud copy should replace the local one. synced: this device has compared with a cloud copy before */
export function cloudWins(cloud: SaveData, local: SaveData, synced: boolean, eco: EconomyConfig): boolean {
  if (cloud.level !== local.level) return cloud.level > local.level;
  // Equal contents: nothing to switch to
  if (sameProgress(cloud, local, eco)) return false;
  return !synced || cloud.savedAt >= local.savedAt;
}

/**
 * Records that only ever go up (best combo, stars, counts for the boards and achievements): when one of two saves of the same
 * player survives, the higher value of each survives with it. Nothing that can be spent is merged here, so coins and boosters
 * can't be doubled (purchases go through Iap.carry). Things a game collects for good (skins, album pictures) belong here too.
 * Returns true if anything changed
 */
export function mergeRecords(keep: SaveData, from: SaveData): boolean {
  const before = stableJson([keep.bestCombo, keep.starLine, keep.home.stats, keep.home.achieved]);
  keep.bestCombo = Math.max(keep.bestCombo, from.bestCombo);
  keep.starLine = bestLine(keep.starLine, from.starLine);
  const a = keep.home.stats;
  const b = from.home.stats;
  a.released = Math.max(a.released, b.released);
  a.cleanWins = Math.max(a.cleanWins, b.cleanWins);
  a.toolsUsed = Math.max(a.toolsUsed, b.toolsUsed);
  if (b.week > a.week) {
    a.week = b.week;
    a.weekReleased = b.weekReleased;
  } else if (b.week === a.week) a.weekReleased = Math.max(a.weekReleased, b.weekReleased);
  for (const id of from.home.achieved) if (!keep.home.achieved.includes(id)) keep.home.achieved.push(id);
  return stableJson([keep.bestCombo, keep.starLine, a, keep.home.achieved]) !== before;
}

/**
 * What `from` (the copy being dropped) hands to `keep`: unspent purchases (Iap.carry) and records. own: from is this
 * device's save. Returns true if anything changed (write the save)
 */
export function carry(keep: SaveData, from: SaveData, eco: EconomyConfig, own = false): boolean {
  const bought = Iap.carry(keep, from, eco, own);
  return mergeRecords(keep, from) || bought;
}

/**
 * Switch to another copy: settings stay with the device, the rating card counts for both, and the level being played is
 * dropped (it belongs to the save that goes). Edits and returns `next`
 */
export function adopt(next: SaveData, local: SaveData): SaveData {
  next.settings = deepCopy(local.settings);
  next.playing = 0;
  delete next.round;
  next.opens = Math.max(next.opens, local.opens);
  next.review = Review.merge(next.review, local.review);
  return next;
}
