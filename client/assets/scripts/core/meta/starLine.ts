// The best stars of every level, kept as one digit per level: "3320..." = three in levels 1 and 2, two in level 3. Empty in games
// without stars (economy.json `stars`).
import type { SaveData } from './save';

/** Best stars of a level so far, 0 = none noted */
export function starsAt(save: Pick<SaveData, 'starLine'>, level: number): number {
  const n = Number(save.starLine[level - 1]);
  return n >= 1 && n <= 3 ? n : 0;
}

/** Notes the stars of a win; a worse result never replaces a better one */
export function noteStars(save: Pick<SaveData, 'starLine'>, level: number, stars: number): void {
  if (level < 1 || stars <= starsAt(save, level)) return;
  const line = save.starLine.split('');
  while (line.length < level) line.push('0');
  line[level - 1] = String(stars);
  save.starLine = line.join('');
}

/** The better digit of two saves, level by level */
export function bestLine(a: string, b: string): string {
  const [long, short] = a.length >= b.length ? [a, b] : [b, a];
  return long
    .split('')
    .map((c, i) => (i < short.length && short[i] > c ? short[i] : c))
    .join('');
}
