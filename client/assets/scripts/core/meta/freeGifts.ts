// Free gifts page (docs/01 §4.6): a set of cards (config/home.json `gift`), each a random mix of coins and boosters drawn from
// weighted templates with [min, max] ranges. Each card is opened with a rewarded ad, in any order; another ad draws a new set at
// any time, a new day does it by itself. The set is seeded by day and round, so opening the page again shows the same cards and
// the save keeps only the round and the opened ones. Pure logic: the day is passed in.
import type { EconomyConfig } from '../config';
import { Rng } from '../rng/rng';
import { isNewDay } from './daily';
import { grant, type Got, type Reward } from './reward';
import type { SaveData } from './save';
import * as Skills from './skills';

export interface FreeGiftsConfig {
  /** Cards per set; coins of a card in steps of coinStep; tools = how many boosters (any mix); weight default 1 */
  gift: { count: number; coinStep: number; cards: { coins?: [number, number]; tools?: [number, number]; weight?: number }[] };
}

export interface GiftsSave {
  /** Day of the set (-1 = never), its refresh round, the opened cards */
  day: number;
  round: number;
  opened: number[];
}

/** Today's set (a new day starts at round 0 with none opened) */
export function state(save: SaveData, day: number): { round: number; opened: number[] } {
  const g = save.home.gift;
  return isNewDay(g.day, day) ? { round: 0, opened: [] } : { round: g.round, opened: g.opened };
}

function draw(cfg: FreeGiftsConfig, eco: EconomyConfig, rng: Rng): Reward {
  const { cards: list, coinStep } = cfg.gift;
  const w = list.map((c) => Math.max(0, c.weight ?? 1));
  let r = rng.randf() * w.reduce((a, b) => a + b, 0);
  let k = 0;
  while (k < list.length - 1 && (r -= w[k]) >= 0) k++;
  const card = list[k];
  const out: Reward = {};
  if (card.coins) out.coins = rng.rangeI(Math.round(card.coins[0] / coinStep), Math.round(card.coins[1] / coinStep)) * coinStep;
  if (card.tools) {
    const ids = Skills.ids(eco);
    const n = rng.rangeI(card.tools[0], card.tools[1]);
    const picks = Array.from({ length: n }, () => rng.pick(ids));
    out.tools = {};
    // In the order of the booster bar
    for (const id of ids) {
      const got = picks.filter((x) => x === id).length;
      if (got > 0) out.tools[id] = got;
    }
  }
  return out;
}

/** The cards of (day, round); no two alike when it can be helped */
export function cards(cfg: FreeGiftsConfig, eco: EconomyConfig, day: number, round: number): Reward[] {
  const rng = new Rng(day * 6151 + round * 92821 + 4099);
  const out: Reward[] = [];
  const known = (r: Reward): boolean => out.some((o) => JSON.stringify(o) === JSON.stringify(r));
  for (let i = 0; i < cfg.gift.count; i++) {
    let r = draw(cfg, eco, rng);
    for (let t = 0; t < 8 && known(r); t++) r = draw(cfg, eco, rng);
    out.push(r);
  }
  return out;
}

/** Cards of today's set not opened yet (red dot on home) */
export function left(save: SaveData, cfg: FreeGiftsConfig, day: number): number {
  return Math.max(0, cfg.gift.count - state(save, day).opened.length);
}

/**
 * Open card i (after the ad). shownDay / shownRound = the set on screen: midnight passed, the set was drawn anew meanwhile, or the card
 * is open already -> null, nothing given
 */
export function open(save: SaveData, cfg: FreeGiftsConfig, eco: EconomyConfig, day: number, i: number, shownDay = day, shownRound?: number): Got | null {
  if (day !== shownDay) return null;
  const st = state(save, day);
  if ((shownRound !== undefined && shownRound !== st.round) || i < 0 || i >= cfg.gift.count || st.opened.includes(i)) return null;
  save.home.gift = { day, round: st.round, opened: [...st.opened, i] };
  return grant(save, cards(cfg, eco, day, st.round)[i]);
}

/** Draw a new set (after the ad): next round, all closed. Stale screen -> false, nothing changes */
export function refresh(save: SaveData, day: number, shownDay = day, shownRound?: number): boolean {
  if (day !== shownDay) return false;
  const st = state(save, day);
  if (shownRound !== undefined && shownRound !== st.round) return false;
  save.home.gift = { day, round: st.round + 1, opened: [] };
  return true;
}
