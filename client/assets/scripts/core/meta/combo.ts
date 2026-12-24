// 一关内的连击计数与奖励，见 docs/01。时间由调用方传入。
import type { ComboConfig } from '../config';

export interface HitResult {
  count: number;
  /** -1 表示还没到起算数 */
  tier: number;
  tier_up: boolean;
  coins: number;
}

/** The combo inside an unfinished level (core/play/round.ts); last = the level's own clock */
export interface ComboSave {
  count: number;
  best: number;
  coins: number;
  last: number;
}

export class Combo {
  count = 0;
  best = 0;
  coins = 0;
  private last = -1000.0;

  /** 上一次命中的时间（界面判断连击窗口过了没有） */
  get lastAt(): number {
    return this.last;
  }

  save(): ComboSave {
    return { count: this.count, best: this.best, coins: this.coins, last: this.last };
  }

  /** Missing or broken numbers become those of a new level */
  static load(d: Partial<ComboSave>): Combo {
    const c = new Combo();
    const num = (v: unknown, def: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : def);
    c.count = Math.max(0, num(d.count, 0));
    c.best = Math.max(c.count, num(d.best, 0));
    c.coins = Math.max(0, num(d.coins, 0));
    c.last = num(d.last, -1000);
    return c;
  }

  /** 断连（撤销、超时）*/
  miss(): void {
    this.count = 0;
  }

  /** 命中一次 */
  hit(now: number, cfg: ComboConfig): HitResult {
    if (now - this.last > cfg.windowSeconds) this.count = 0;
    this.count += 1;
    this.last = now;
    this.best = Math.max(this.best, this.count);
    const res: HitResult = { count: this.count, tier: -1, tier_up: false, coins: 0 };
    if (this.count < cfg.startAt) return res;
    const tiers = cfg.tiers;
    for (let i = 0; i < tiers.length; i++) if (this.count >= tiers[i].at) res.tier = i;
    const tier = tiers[res.tier];
    res.tier_up = tier.at === this.count;
    const gain = Math.min(tier.coins, cfg.maxCoinsPerLevel - this.coins);
    this.coins += gain;
    res.coins = gain;
    return res;
  }

  /** What the next hit that pays would bring (0 = the most a level gives is reached) */
  nextCoins(cfg: ComboConfig): number {
    const at = Math.max(this.count + 1, cfg.startAt);
    let coins = 0;
    for (const t of cfg.tiers) if (at >= t.at) coins = t.coins;
    return Math.max(0, Math.min(coins, cfg.maxCoinsPerLevel - this.coins));
  }
}

export function bestBonusFor(bestCombo: number, cfg: ComboConfig): number {
  const b = cfg.bestBonus;
  if (bestCombo < b.minCombo) return 0;
  return Math.min(bestCombo * b.coinsPerCombo, b.max);
}
