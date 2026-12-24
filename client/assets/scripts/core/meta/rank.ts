// Platform leaderboards (docs/01 §4.14): what the two boards score, where a week starts, how the per-level count adds up.
// 榜在平台那头（Play 游戏服务、Game Center），游戏里没有榜单页，这里只算要交的分数（读榜 services/rank.ts）；纯逻辑，时间（毫秒，UTC）由调用方传入。
import type { SaveData } from './save';

/** Levels cleared; the main count of this week (pieces cleared, animals out ...) */
export type Board = 'level' | 'week';
export const BOARDS: readonly Board[] = ['level', 'week'];

export interface RankConfig {
  /** 一周从周日几点（UTC）算起：Play 游戏服务的周榜在太平洋时间周六半夜换周，两个平台都按它 */
  weekStartUtcHour: number;
}

/** 存档 home.stats */
export interface StatsSave {
  /** Main count of all won levels (what it counts is the game's choice: pieces cleared, animals out ...) */
  released: number;
  /** weekReleased 是哪一周的（weekOf 的编号；-1 = 还没记过） */
  week: number;
  /** The same count, this week */
  weekReleased: number;
  /** 一次没失误就过关的有几回（只数成就要的那几关，Achievements） */
  cleanWins: number;
  /** 用过几次道具（教学里那一次不算） */
  toolsUsed: number;
}

export function fresh(): StatsSave {
  return { released: 0, week: -1, weekReleased: 0, cleanWins: 0, toolsUsed: 0 };
}

const HOUR = 3600_000;
const WEEK = 7 * 24 * HOUR;
/** 1970-01-04 是周日（1970-01-01 是周四） */
const FIRST_SUNDAY = 3 * 24 * HOUR;

/** 这一刻是第几周（从 1970-01-04 那个周日的 startHour 点起，每 7 天一周） */
export function weekOf(nowMs: number, cfg: RankConfig): number {
  return Math.floor((nowMs - FIRST_SUNDAY - cfg.weekStartUtcHour * HOUR) / WEEK);
}

/** 第 week 周在哪一刻结束（毫秒，UTC） */
export function weekEnd(week: number, cfg: RankConfig): number {
  return FIRST_SUNDAY + cfg.weekStartUtcHour * HOUR + (week + 1) * WEEK;
}

/** 这一周还剩多少毫秒 */
export function weekLeft(nowMs: number, cfg: RankConfig): number {
  return weekEnd(weekOf(nowMs, cfg), cfg) - nowMs;
}

/**
 * 换周了就把本周的数清零。只往后换：手机时间调回上一周时不清（调回去再调回来能把这一周的数再攒一遍），
 * 调回去期间的数算在记着的那一周里
 */
export function roll(save: SaveData, nowMs: number, cfg: RankConfig): void {
  const st = save.home.stats;
  const w = weekOf(nowMs, cfg);
  if (w > st.week) {
    st.week = w;
    st.weekReleased = 0;
  }
}

/** 过了一关：这一关的主计数 n 记进累计和本周 */
export function addReleased(save: SaveData, n: number, nowMs: number, cfg: RankConfig): void {
  if (!(n > 0)) return;
  roll(save, nowMs, cfg);
  const st = save.home.stats;
  st.released += n;
  st.weekReleased += n;
}

/** 这个榜现在该交的分数。通关榜是过了多少关（存档的 level 是接着要打的那一关） */
export function score(save: SaveData, board: Board, nowMs: number, cfg: RankConfig): number {
  if (board === 'level') return Math.max(0, save.level - 1);
  roll(save, nowMs, cfg);
  return save.home.stats.weekReleased;
}

/**
 * 这个榜刚算出的分数（先调 score）交到哪一刻为止（毫秒，UTC；0 = 一直有效）。周榜的分数只算记着的那一周：
 * 原生那头没交上、记着等下次交的，过了这一刻就扔掉，不能交进新的一周（平台留每周最高的，旧周的大数会盖住新一周的小数，#74 复查）
 */
export function until(save: SaveData, board: Board, cfg: RankConfig): number {
  return board === 'week' ? weekEnd(save.home.stats.week, cfg) : 0;
}

// ---------------------------------------------------------------- What reading a board gives (services/rank.ts)

/** One row of a platform board */
export interface RankEntry {
  /** From 1 on; players with the same score may share a place */
  rank: number;
  /** The name of the player's Play Games / Game Center account */
  name: string;
  score: number;
  me: boolean;
}

/**
 * A board as the platform gave it. ok: read (rows may be empty, nobody is on it yet) · signed_out: no Play Games / Game Center account ·
 * offline · error: anything else (a wrong id, a limit, no answer) · none: this game or this build has no such board, nothing was asked
 */
export type RankStatus = 'ok' | 'signed_out' | 'offline' | 'error' | 'none';
export interface RankList {
  status: RankStatus;
  /** From the first place down */
  rows: RankEntry[];
  /** The player's own row, also when they are not among `rows`; null = not on this board yet */
  me: RankEntry | null;
  /** The rows are from the phone's cache (Play Games only) */
  stale: boolean;
}
