// The sample's board inside an unfinished level (core/play/round.ts `board`). A game with its own rules writes its own pair: keep
// packs what the player has done, open puts it back on the level's board, or says null when it does not fit.
import { isObject } from '../util';
import type { DemoLevel } from './level';
import { GameState, LoseReason, Status } from './rules';

export interface DemoBoard {
  /** Kind of every piece (a shuffle changes them) */
  kinds: number[];
  /** Pieces no longer on the board */
  gone: number[];
  tray: number[];
  /** Seconds left; none = no clock */
  clock?: number;
  /** Lost for this reason and not yet decided (revive or not) */
  lost?: LoseReason;
  revived: boolean;
  cleared: number;
}

export function keep(s: GameState): DemoBoard {
  return {
    kinds: s.tiles.map((t) => t.kind),
    gone: s.alive.flatMap((on, i) => (on ? [] : [i])),
    tray: s.tray.slice(),
    ...(s.clock === Infinity ? {} : { clock: Math.round(s.clock * 10) / 10 }),
    ...(s.status === Status.LOST ? { lost: s.loseReason } : {}),
    revived: s.revived,
    cleared: s.cleared,
  };
}

export function open(lv: DemoLevel, raw: unknown): GameState | null {
  if (!isObject(raw)) return null;
  const b = raw as unknown as DemoBoard;
  const n = lv.tiles.length;
  const whole = (list: unknown, max: number): list is number[] =>
    Array.isArray(list) && list.every((v) => Number.isInteger(v) && v >= 0 && v < max);
  if (!whole(b.kinds, lv.kinds) || b.kinds.length !== n || !whole(b.gone, n) || !whole(b.tray, n) || b.tray.length > lv.tray) return null;
  const gone = new Set(b.gone);
  if (!b.tray.every((t) => gone.has(t)) || new Set(b.tray).size !== b.tray.length) return null;
  const s = GameState.fromLevel(lv);
  s.tiles.forEach((t, i) => (t.kind = b.kinds[i]));
  s.alive = s.alive.map((_, i) => !gone.has(i));
  s.tray = b.tray.slice();
  if (s.clock !== Infinity && typeof b.clock === 'number' && b.clock >= 0) s.clock = b.clock;
  s.revived = b.revived === true;
  s.cleared = Number.isInteger(b.cleared) ? b.cleared : 0;
  if (b.lost === LoseReason.TRAY_FULL || b.lost === LoseReason.CLOCK) {
    s.status = Status.LOST;
    s.loseReason = b.lost;
  }
  return s;
}
