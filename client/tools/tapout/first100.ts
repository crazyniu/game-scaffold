// The lines levels 1-100 keep, by the kind of level (curriculum.json "first100", boards/tapout/README.md "Levels 1-100").
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Mechanic, MECHANICS } from '../../assets/scripts/core/tapout/adders';

const C = JSON.parse(readFileSync(join(__dirname, '../../../boards/tapout/curriculum.json'), 'utf8')) as {
  intro: Record<Mechanic, number>;
  hard: number[];
  retired?: Partial<Record<Mechanic, string>>;
  first100: First100;
};

/** what a level is, by its number: it never changes (owner 2026-12-23: 「难度不要乱改」) */
export type Kind = 'teach' | 'normal' | 'hard' | 'late';

/** curriculum.first100.kinds[kind] */
export interface Line {
  /** pieces on the board */
  units: [number, number];
  /** key moments, and how many of them at least are a choice of whom to bump or which countdown goes first, not only the clock */
  moments: [number, number];
  choices: number;
  /** key moments met at least on other sensible ways through, not only on the reference play (0 = not asked) */
  anyWay?: number;
  /** bumps at the very start that already lose, at most (a piece that leaves never may) */
  openings: number;
  /** the best thoughtless way of tapping wins at most this share */
  thoughtless: number;
  /** a player who slips one tap in ten wins at least this share */
  slip: number;
  timers: [number, number];
  bombs: [number, number];
  /** of the countdowns, held by a sleeper or a cage when the level shows one */
  hold: [number, number];
  /** spare seconds a countdown gets, spare bumps a bomb gets */
  slack: number[];
  margin: [number, number];
  /** pieces besides countdowns and bombs */
  extra: [number, number];
}

/** curriculum.first100.stay[kind]: a level that keeps these is left alone */
export type Stay = Pick<Line, 'thoughtless' | 'slip' | 'openings'>;

interface First100 {
  /** the first level of the kind `late` */
  late: number;
  stay: Record<Kind, Stay>;
  kinds: Record<Kind, Line>;
  /** what single levels ask for differently */
  levels: Record<string, Partial<Line> & { want?: Mechanic[] }>;
}
export const F = C.first100;

export const introOf = (n: number): Mechanic | undefined => MECHANICS.find((m) => C.intro[m] === n && !(C.retired ?? {})[m]);

export function kindOf(n: number): Kind {
  if (n <= 9 || introOf(n)) return 'teach';
  if (C.hard.includes(n)) return 'hard';
  return n < F.late ? 'normal' : 'late';
}
export const stayOf = (n: number): Stay => F.stay[kindOf(n)];
export function lineOf(n: number): Line {
  const L: Line = { ...F.kinds[kindOf(n)], ...(F.levels[String(n)] ?? {}) };
  if (C.intro.timer > n) L.timers = [0, 0];
  if (C.intro.bomb > n) L.bombs = [0, 0];
  return L;
}
