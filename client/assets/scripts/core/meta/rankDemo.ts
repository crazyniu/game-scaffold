// 排行榜的模拟榜（docs/01 第 4.14 节）。用户 2026-12-08：游戏里的榜单页先不读平台的真榜，用模拟数据，
// 「等以后用户多的话，我们再更新版本。让人家用户的关卡什么的都算高点」——别人的数都偏高，自己按本机的分数插进去。
// 通关榜：每人一个起点、每天往上涨一点（各人快慢不同，名次会变）；本周榜：每周换一批排名，周初数小、越往周末越大。
// 纯逻辑：时间（毫秒，UTC）由调用方传入；同一时刻算出来的榜每次一样。
import { Rng } from '../rng/rng';
import type { Board, RankConfig } from './rank';
import { weekLeft, weekOf } from './rank';

export interface RankDemoConfig {
  /** 别的玩家的名字（各种文字都有）；至少 top 个、不重名 */
  names: string[];
  /** 通关榜：from 那天第一名、最后一名过了多少关；之后每人每天多过 perDay 关上下（前面的人涨得快一点） */
  level: { top: number; bottom: number; perDay: number; from: string };
  /** 本周榜：一整周下来第一名、最后一名放走多少只；周里按这一周过去了多少算到现在 */
  week: { top: number; bottom: number };
}

export interface DemoRow {
  /** 名次，1 起 */
  rank: number;
  /** 自己那一行是空的（页面写「我」） */
  name: string;
  score: number;
  me: boolean;
}

const DAY = 86_400_000;
const WEEK = 7 * DAY;
/** 通关榜名字的固定次序用的种子；周榜的种子是周的编号加上它 */
const SEED = 20261208;
/** 周一开头榜上的数是一整周的几成（周日 0 点就是 0 的话，换周那一刻榜是空的） */
const WEEK_FLOOR = 0.06;

/** 第 i 个（共 n 个）的数：从 top 落到 bottom，前面拉得开、后面挤一点 */
function spread(top: number, bottom: number, i: number, n: number): number {
  const t = n > 1 ? i / (n - 1) : 0;
  return bottom + (top - bottom) * (1 - t) ** 1.8;
}

function others(cfg: RankDemoConfig, board: Board, nowMs: number, rank: RankConfig): { name: string; score: number }[] {
  const names = [...cfg.names];
  const n = names.length;
  if (board === 'level') {
    const rng = new Rng(SEED);
    rng.shuffle(names);
    const days = Math.max(0, (nowMs - Date.parse(`${cfg.level.from}T00:00:00Z`)) / DAY);
    const { top, bottom, perDay } = cfg.level;
    return names.map((name, i) => {
      const base = spread(top, bottom, i, n);
      // 快慢：前面的人涨得快一点，每人再乘一个 0.5–1.5 的数
      const speed = perDay * Math.sqrt(base / top) * (0.5 + rng.randf());
      return { name, score: Math.round(base + speed * days) };
    });
  }
  const week = weekOf(nowMs, rank);
  const rng = new Rng(SEED + week);
  rng.shuffle(names);
  const done = 1 - weekLeft(nowMs, rank) / WEEK;
  const part = WEEK_FLOOR + (1 - WEEK_FLOOR) * Math.min(1, Math.max(0, done));
  const { top, bottom } = cfg.week;
  return names.map((name, i) => ({ name, score: Math.max(1, Math.round(spread(top, bottom, i, n) * (0.85 + 0.3 * rng.randf()) * part)) }));
}

/**
 * 模拟榜的前 top 名和自己那一行。mine 是本机这个榜的分数（core/meta/rank.ts 的 score）；0 = 还没分，不上榜（me 是 null）。
 * 同分时别人排在前面。自己排在 top 名以外也给名次（和平台的榜一样）
 */
export function demoList(rank: RankConfig, board: Board, nowMs: number, mine: number, top: number): { rows: DemoRow[]; me: DemoRow | null } {
  const cfg = rank.demo;
  if (!cfg) return { rows: [], me: null };
  const all: DemoRow[] = others(cfg, board, nowMs, rank).map((o) => ({ rank: 0, name: o.name, score: o.score, me: false }));
  if (mine > 0) all.push({ rank: 0, name: '', score: mine, me: true });
  all.sort((a, b) => b.score - a.score || Number(a.me) - Number(b.me));
  all.forEach((r, i) => (r.rank = i + 1));
  return { rows: all.slice(0, top), me: all.find((r) => r.me) ?? null };
}
