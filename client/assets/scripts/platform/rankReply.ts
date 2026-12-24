// The native answer to reading a board (game.rank: GameRank.java, GameRank.mm) -> RankList. Pure, tested in client/tests/rank.test.ts.
import type { RankEntry, RankList, RankStatus } from '../core/meta/rank';

const STATUS: readonly RankStatus[] = ['ok', 'signed_out', 'offline', 'error'];

function row(v: unknown): RankEntry | null {
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;
  const rank = Number(o.rank);
  const score = Number(o.score);
  if (!Number.isFinite(rank) || !Number.isFinite(score) || rank < 1) return null;
  return { rank, score, name: typeof o.name === 'string' ? o.name : '', me: o.me === true };
}

/** Rows that make no sense are left out, an unknown status is an error */
export function rankReply(r: Record<string, unknown>): RankList {
  const status = STATUS.find((s) => s === r.status) ?? 'error';
  const rows = status === 'ok' && Array.isArray(r.rows) ? r.rows.map(row).filter((x): x is RankEntry => x !== null) : [];
  const me = status === 'ok' ? row(r.me) : null;
  return { status, rows, me: me ? { ...me, me: true } : null, stale: r.stale === true };
}
