// Market page (docs/01 §4.6): every booster in packs for coins, one row per booster, one pack a day on sale, each pack sold once a
// day, a rewarded ad restocks. Prices come from economy.json `toolPrice`, so a booster never costs more here than in a level.
// Pure logic: the day is passed in, the pack on sale is drawn by date.
import type { EconomyConfig } from '../config';
import { Rng } from '../rng/rng';
import { isNewDay } from './daily';
import type { SaveData } from './save';
import * as Skills from './skills';
import { spendCoins } from './wallet';

export interface MarketConfig {
  market: {
    /** Price factor of the pack on sale */
    sale: number;
    /** Restocks a day, each for a rewarded ad */
    rerolls: number;
    /** Pack sizes, one column each; off = discount for buying more (0.1 = 10 % off) */
    packs: { n: number; off?: number }[];
  };
}

export interface MarketSave {
  /** Day of the stock; -1 = never */
  day: number;
  rerolls: number;
  sale: number;
  bought: number[];
}

export interface Slot {
  tool: string;
  n: number;
  price: number;
  sale: boolean;
  sold: boolean;
}

function offers(cfg: MarketConfig, eco: EconomyConfig): { tool: string; n: number; price: number }[] {
  return Skills.ids(eco).flatMap((tool) => cfg.market.packs.map(({ n, off }) => ({ tool, n, price: round10(Skills.price(eco, tool) * n * (1 - (off ?? 0))) })));
}

const round10 = (coins: number): number => Math.round(coins / 10) * 10;

function stock(save: SaveData, cfg: MarketConfig, eco: EconomyConfig, day: number, rerolls: number): void {
  const count = offers(cfg, eco).length;
  const sale = count > 0 ? new Rng(day * 7919 + rerolls * 104729 + 31).rangeI(0, count - 1) : -1;
  save.home.market = { day, rerolls, sale, bought: [] };
}

/** Today's stock; a new day restocks (setting the clock back by a day doesn't) */
export function slots(save: SaveData, cfg: MarketConfig, eco: EconomyConfig, day: number): Slot[] {
  if (isNewDay(save.home.market.day, day)) stock(save, cfg, eco, day, 0);
  const m = save.home.market;
  return offers(cfg, eco).map((o, i) => {
    const sale = i === m.sale;
    return { ...o, price: sale ? round10(o.price * cfg.market.sale) : o.price, sale, sold: m.bought.includes(i) };
  });
}

/** Looked at today's stock already (else home shows a red dot) */
export function seen(save: SaveData, day: number): boolean {
  return !isNewDay(save.home.market.day, day);
}

export function rerollsLeft(save: SaveData, cfg: MarketConfig, eco: EconomyConfig, day: number): number {
  slots(save, cfg, eco, day);
  return Math.max(0, cfg.market.rerolls - save.home.market.rerolls);
}

/** After the ad: a new sale, everything can be bought again. false = none left today */
export function reroll(save: SaveData, cfg: MarketConfig, eco: EconomyConfig, day: number): boolean {
  if (rerollsLeft(save, cfg, eco, day) <= 0) return false;
  stock(save, cfg, eco, save.home.market.day, save.home.market.rerolls + 1);
  return true;
}

/** Buys pack i. null = sold, unknown or not enough coins */
export function buy(save: SaveData, cfg: MarketConfig, eco: EconomyConfig, day: number, i: number): Slot | null {
  const s = slots(save, cfg, eco, day)[i];
  if (!s || s.sold || save.coins < s.price) return null;
  spendCoins(save, s.price);
  Skills.add(save, s.tool, s.n);
  save.home.market.bought.push(i);
  return s;
}
