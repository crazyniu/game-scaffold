/**
 * The names the code calls sounds by, and their files in resources/audio (made by client/tools/audio). Pure data, so that a
 * test can see that no name is without a file and no file without a name (client/tests/sounds.test.ts).
 */

/** Name -> file. Names with several files are in VARIANTS, `hit` and `tier` in `soundFile` */
const FILES: Record<string, string> = {
  tap: 'tap',
  toggleOn: 'toggle_on',
  toggleOff: 'toggle_off',
  error: 'error',
  win: 'win',
  lose: 'lose',
  coin: 'coin',
  coins: 'coins',
  chest: 'chest',
  unlock: 'unlock',
  warn: 'warn',
  firework: 'firework',
  tick: 'tick',
  // Boosters, by their ids
  undo: 'undo',
  hint: 'hint',
  shuffle: 'shuffle',
};

/** Other names for the same sounds */
const ALIASES: Record<string, string> = { blocked: 'error' };

/** Sounds in several pitches (files name_0 .. name_N-1), one picked by chance: a sound heard often does not get dull */
const VARIANTS: Record<string, number> = { pop: 3 };

/** hit_0 .. hit_10: up the pentatonic scale, one step for each hit of a combo, then stays on the highest */
const HITS = 11;
/** tier_1 .. tier_4: the higher the combo tier, the longer and brighter */
const TIERS = 4;

/** The file for a sound. `n`: for `hit` the hit of the combo from 0, for `tier` the tier from 1. null = nobody knows this name */
export function soundFile(name: string, n = 0, random: () => number = Math.random): string | null {
  const real = ALIASES[name] ?? name;
  if (real === 'hit') return `hit_${Math.min(HITS - 1, Math.max(0, n))}`;
  if (real === 'tier') return `tier_${Math.min(TIERS, Math.max(1, n))}`;
  if (VARIANTS[real]) return `${real}_${Math.floor(random() * VARIANTS[real])}`;
  return FILES[real] ?? null;
}

const row = (name: string, n: number, from = 0): string[] => Array.from({ length: n }, (_, i) => `${name}_${i + from}`);

/** Heard at once on home and in the first level: loaded first */
export const FIRST_SOUNDS: string[] = ['tap', 'coin', 'error'].concat(row('hit', HITS), row('pop', VARIANTS.pop), ['win']);
export const ALL_SOUNDS: string[] = Array.from(
  new Set(FIRST_SOUNDS.concat(Object.keys(FILES).map((k) => FILES[k]), row('tier', TIERS, 1), Object.keys(VARIANTS).reduce<string[]>((all, k) => all.concat(row(k, VARIANTS[k])), []))),
);

/** The background music */
export const MUSIC_FILE = 'bgm';
