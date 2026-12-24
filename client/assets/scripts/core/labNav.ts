// Level Lab navigation (devtools/labPage.ts, devtools/autoPlay.ts keypad; docs/10 §9): which level the page shows next.
// Pure, so it is unit tested; the keypad's labels are the scaffold's debug labels (删 delete, 去 go).

/** At most this many digits (levels up to 9999) */
const DIGITS = 4;

/** What the keypad shows after `key`: digits append (no leading zero, at most 4), 删 deletes the last one, others change nothing */
export function typeKey(typed: string, key: string): string {
  if (key === '删') return typed.slice(0, -1);
  if (!/^[0-9]$/.test(key) || typed.length >= DIGITS) return typed;
  return (typed + key).replace(/^0+/, '');
}

/** The level the keypad goes to for what was typed: clamped to 1..max; null = nothing typed */
export function keypadValue(typed: string, max: number): number | null {
  const v = parseInt(typed, 10);
  if (!Number.isFinite(v)) return null;
  return clampLevel(v, max);
}

export function clampLevel(level: number, max: number): number {
  return Math.max(1, Math.min(Math.max(1, max), Math.trunc(level)));
}

/**
 * "Previous" (d = -1) / "Next" (d = 1) from `level`: between the levels that have lab tiers (`ids`, ascending) when there
 * are any, else one level at a time within 1..max
 */
export function stepLevel(level: number, d: number, ids: readonly number[], max: number): number {
  if (ids.length > 0) {
    const i = ids.indexOf(level);
    // not one of them: the nearest one in that direction
    if (i < 0) {
      const next = d > 0 ? ids.find((x) => x > level) : ids.slice().reverse().find((x) => x < level);
      return next ?? (d > 0 ? ids[ids.length - 1] : ids[0]);
    }
    return ids[Math.max(0, Math.min(ids.length - 1, i + d))];
  }
  return clampLevel(level + d, max);
}

/** The level the lab opens on: the first one with tiers from the player's progress on, else the progress itself */
export function firstLevel(progress: number, ids: readonly number[], max: number): number {
  const at = ids.find((x) => x >= progress) ?? ids[0];
  return at ?? clampLevel(progress, max);
}
