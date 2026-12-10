// 排行榜（docs/01 第 4.14 节）：两个榜的分数怎么算、一周从哪算起、放走的只数怎么记。
// 榜上的数据在平台那头（Play 游戏服务、Game Center），这里只管本机这一份；纯逻辑，时间（毫秒，UTC）由调用方传入。
import type { RankDemoConfig } from './rankDemo';
import type { SaveData } from './save';

/** 通关榜、本周放走的动物 */
export type Board = 'level' | 'week';
export const BOARDS: readonly Board[] = ['level', 'week'];

export interface RankConfig {
  /** 榜单页最多显示前几名 */
  top: number;
  /** 一周从周日几点（UTC）算起：Play 游戏服务的周榜在太平洋时间周六半夜换周，两个平台都按它 */
  weekStartUtcHour: number;
  /**
   * 榜单页画哪份榜：demo 模拟榜（core/meta/rankDemo.ts，用户 2026-12-08：用户多了以后再换真榜），platform 读平台的真榜。
   * 没写按 platform。分数、成就不管哪种都照常交给平台
   */
  source?: 'demo' | 'platform';
  /** 模拟榜的名字和数 */
  demo?: RankDemoConfig;
}

/** 存档 home.stats */
export interface StatsSave {
  /** 累计放走了多少只（过关才记） */
  released: number;
  /** weekReleased 是哪一周的（weekOf 的编号；-1 = 还没记过） */
  week: number;
  /** 这一周放走了多少只 */
  weekReleased: number;
  /** 一次没撞就过关的有几回（只数成就要的那几关，Achievements） */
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
 * 调回去期间放走的算在记着的那一周里
 */
export function roll(save: SaveData, nowMs: number, cfg: RankConfig): void {
  const st = save.home.stats;
  const w = weekOf(nowMs, cfg);
  if (w > st.week) {
    st.week = w;
    st.weekReleased = 0;
  }
}

/** 过了一关：这一关放走的 n 只记进累计和本周 */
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

/** 名字 → 一个固定的小整数（榜单页按它从动物头像里挑一个；同一个名字每次挑到同一个） */
export function pick(name: string, n: number): number {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) {
    h ^= name.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return n > 0 ? (h >>> 0) % n : 0;
}
