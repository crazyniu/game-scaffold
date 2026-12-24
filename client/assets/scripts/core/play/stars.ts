import type { EconomyConfig } from '../config';

export type Stars = 1 | 2 | 3;

/**
 * The stars of a won level, only in games with `stars` in economy.json (docs/01 §4). `wrong` = what the game counts as a mistake
 * (the sample: boosters used); nothing is lost by it but the bonus. null = the game has no stars
 */
export function starsFor(eco: Pick<EconomyConfig, 'stars'>, wrong: number): Stars | null {
  if (!eco.stars) return null;
  const { three, two } = eco.stars.wrong;
  return wrong <= three ? 3 : wrong <= two ? 2 : 1;
}

/** What the stars add to the base coins of the win */
export function starCoins(eco: Pick<EconomyConfig, 'stars'>, stars: Stars | null, base: number): number {
  if (!eco.stars || stars === null) return 0;
  return Math.round(base * (stars === 3 ? eco.stars.coins.three : stars === 2 ? eco.stars.coins.two : 0));
}
