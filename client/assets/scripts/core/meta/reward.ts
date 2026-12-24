// What the daily gift, the free gifts and the market hand out: coins and boosters (docs/01 §4.6). Pure logic.
import type { SaveData } from './save';
import * as Skills from './skills';

/** Coins and boosters (id -> count) */
export interface Reward {
  coins?: number;
  tools?: Record<string, number>;
}

/** What was really given (the "You got" popup draws it) */
export interface Got {
  coins: number;
  tools: Record<string, number>;
}

export function grant(save: SaveData, r: Reward): Got {
  const got: Got = { coins: r.coins ?? 0, tools: {} };
  save.coins += got.coins;
  for (const [id, n] of Object.entries(r.tools ?? {})) {
    Skills.add(save, id, n);
    got.tools[id] = n;
  }
  return got;
}
