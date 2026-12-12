// Home extras (docs/01 §3.1): the daily gift popup, and the left-column keys free gift and market. Numbers in config/home.json,
// save in save.home (daily gift days in save.signin, kept under the old key so existing saves and the signin_7 achievement carry on).
// Pure logic: the date (days since 1970-01-01) is passed in; the daily gift and the market pick with a date-seeded Rng.
import { Rng } from '../rng/rng';
import { isNewDay } from './daily';
import { spendCoins } from './wallet';
import type { SaveData } from './save';

export type SideId = 'gift' | 'market';
/** Things that open at a level: the left-column keys, the daily gift popup and the leaderboard */
export type GateId = SideId | 'dailyGift' | 'rank' | 'achievements';

/** 一份奖励：金币、道具（道具 id → 个数） */
export interface Reward {
  coins?: number;
  tools?: Record<string, number>;
}

/** One daily gift combo: coins plus boosters; weight = how often it comes up (default 1) */
export interface GiftCombo extends Reward {
  weight?: number;
}

export interface Offer {
  tool: string;
  n: number;
  price: number;
}

/** config/home.json 里这几样入口的那一部分（整份的类型在 core/config.ts 的 HomeConfig） */
export interface SideConfig {
  open: Record<GateId, number>;
  /** Daily gift combos; one is picked per day (same for everyone that day) */
  dailyGift: GiftCombo[];
  /** Daily gift claimable again after every app restart (builds with ads only); default true */
  dailyGiftEveryLaunch?: boolean;
  gift: Reward[];
  market: { slots: number; sale: number; rerolls: number; offers: Offer[] };
}

/** 发出去的东西（弹窗照着画） */
export interface Got {
  coins: number;
  tools: Record<string, number>;
}

const home = (cfg: SideConfig): SideConfig => cfg;

/** 入口开没开：存档里接着要打的那一关到了开放关 */
export function isOpen(cfg: SideConfig, save: SaveData, id: GateId): boolean {
  return save.level >= home(cfg).open[id];
}

// ---------------------------------------------------------------- 发奖

/** 存档里道具（技能）的库存：save.tools[id]，和 core/meta/skills.ts 同一份 */
export function toolCount(save: SaveData, _cfg: SideConfig, id: string): number {
  return Math.trunc(save.tools[id] ?? 0);
}

function addTool(save: SaveData, cfg: SideConfig, id: string, n: number): void {
  save.tools[id] = toolCount(save, cfg, id) + n;
}

/** 发一份奖励；times 是发几份（看广告双倍 = 2） */
export function grant(save: SaveData, cfg: SideConfig, r: Reward, times = 1, got: Got = { coins: 0, tools: {} }): Got {
  const coins = (r.coins ?? 0) * times;
  for (const [id, n] of Object.entries(r.tools ?? {})) {
    addTool(save, cfg, id, n * times);
    got.tools[id] = (got.tools[id] ?? 0) + n * times;
  }
  save.coins += coins;
  got.coins += coins;
  return got;
}

// ---------------------------------------------------------------- Daily gift (replaced the 7-day sign-in, owner 2026-12-10)
//
// Two modes. **Every launch** (`dailyGiftEveryLaunch`, default on, only in builds with ads; owner 2026-12-10: "no limit, every
// app restart pops it again, since it can only be claimed with an ad"): claimable again after each app restart, so the popup
// shows once per launch until claimed; each claim costs a rewarded ad. **Once a day** (builds without ads, or the switch off):
// one claim per day. The day count (`save.signin.count`, signin_7 achievement) counts days, not claims.

/** Claims made today (0 when the last claim was on another day; moving the clock back by up to a day is not a new day) */
export function dailyGiftClaims(save: SaveData, day: number): number {
  return isNewDay(save.signin.lastDay, day) ? 0 : Math.max(1, Math.trunc(save.signin.claims ?? 1));
}

/** Today's gift not claimed yet */
export function dailyGiftReady(save: SaveData, day: number): boolean {
  return dailyGiftClaims(save, day) === 0;
}

/** Can claim now: every-launch mode always (the caller limits it to once per launch), once-a-day mode only if not claimed today */
export function dailyGiftCanClaim(save: SaveData, day: number, everyLaunch: boolean): boolean {
  return everyLaunch || dailyGiftReady(save, day);
}

/**
 * Which combo the n-th claim of the day offers: weighted pick seeded by the date and n, so reopening the popup shows the same
 * one and each restart's claim gets its own draw
 */
export function dailyGiftIndex(cfg: SideConfig, day: number, n = 0): number {
  const list = home(cfg).dailyGift;
  const w = list.map((g) => Math.max(0, g.weight ?? 1));
  const total = w.reduce((a, b) => a + b, 0);
  if (list.length === 0 || total <= 0) return 0;
  let r = new Rng(day * 7349 + n * 104729 + 9011).randf() * total;
  for (let i = 0; i < list.length; i++) {
    r -= w[i];
    if (r < 0) return i;
  }
  return list.length - 1;
}

/** The combo for the n-th claim of the day (what the popup draws) */
export function dailyGiftOf(cfg: SideConfig, day: number, n = 0): Reward {
  const g = home(cfg).dailyGift[dailyGiftIndex(cfg, day, n)] ?? {};
  return { coins: g.coins, tools: g.tools };
}

/**
 * Claim the gift (after the ad). Returns null when it can't be claimed (once-a-day mode and claimed today) or when the popup is
 * stale (shownDay / expect = the day and combo on screen: midnight passed or another claim happened): nothing is given and
 * the popup redraws
 */
export function claimDailyGift(save: SaveData, cfg: SideConfig, day: number, expect?: number, shownDay = day, everyLaunch = false): Got | null {
  if (shownDay !== day || !dailyGiftCanClaim(save, day, everyLaunch) || home(cfg).dailyGift.length === 0) return null;
  const n = dailyGiftClaims(save, day);
  const index = dailyGiftIndex(cfg, day, n);
  if (expect !== undefined && expect !== index) return null;
  if (n === 0) save.signin.count += 1;
  save.signin.lastDay = day;
  save.signin.claims = n + 1;
  return grant(save, cfg, dailyGiftOf(cfg, day, n));
}

/** Every-launch mode is on for this build: the switch (default on) and the build has ads */
export function dailyGiftEveryLaunch(cfg: SideConfig, hasAds: boolean): boolean {
  return hasAds && home(cfg).dailyGiftEveryLaunch !== false;
}

/**
 * Home should pop the daily gift: open at this level, not popped yet in this app launch (owner 2026-12-10 evening: "pop once;
 * closed without watching, it comes back only on a real app restart, not when going back to home"), and claimable: every-launch
 * mode not claimed in this launch, once-a-day mode not claimed today
 */
export function dailyGiftAsk(save: SaveData, cfg: SideConfig, day: number, everyLaunch = false, claimedThisLaunch = false, shownThisLaunch = false): boolean {
  if (shownThisLaunch || !isOpen(cfg, save, 'dailyGift') || home(cfg).dailyGift.length === 0) return false;
  return everyLaunch ? !claimedThisLaunch : dailyGiftReady(save, day);
}

// ---------------------------------------------------------------- 免费礼包

/** 今天开了几个（隔天清零） */
export function giftOpened(save: SaveData, day: number): number {
  const g = save.home.gift;
  return isNewDay(g.day, day) ? 0 : g.opened;
}

/**
 * 开下一个礼包（看完广告以后调）。今天开完了返回 null。
 * expect：界面上点的是第几个。过了零点（礼包从头算了）对不上就返回 null、不发，界面按今天重画
 */
export function openGift(save: SaveData, cfg: SideConfig, day: number, expect?: number, shownDay = day): { index: number; got: Got } | null {
  const list = home(cfg).gift;
  if (day !== shownDay) return null;
  const index = giftOpened(save, day);
  if (index >= list.length || (expect !== undefined && expect !== index)) return null;
  save.home.gift = { day, opened: index + 1 };
  return { index, got: grant(save, cfg, list[index]) };
}

// ---------------------------------------------------------------- 集市

export interface Slot {
  /** 「道具:个数」 */
  item: string;
  price: number;
  /** 原价（打折的那格画一道划掉的原价） */
  full: number;
  sale: boolean;
  sold: boolean;
}

/** 解析一格货：道具和个数 */
export function parseItem(item: string): { tool: string; n: number } {
  const [a, b] = item.split(':');
  return { tool: a, n: Number(b) };
}

function fullPrice(cfg: SideConfig, item: string): number {
  const it = parseItem(item);
  return home(cfg).market.offers.find((o) => o.tool === it.tool && o.n === it.n)?.price ?? 0;
}

/** 打折的价钱：取整到 10 */
export function salePrice(cfg: SideConfig, full: number): number {
  return Math.round((full * home(cfg).market.sale) / 10) * 10;
}

/**
 * 按日期和今天换过几次进一批货，再挑一格打折。
 * 格子不比货单少（全上架）就按货单的顺序摆（一行一种道具：1 个、3 个、9 个），只换打折那格；
 * 格子比货单少就打乱取前 slots 个
 */
function stock(save: SaveData, cfg: SideConfig, day: number, rerolls: number): void {
  const m = home(cfg).market;
  const pool = m.offers.map((o) => `${o.tool}:${o.n}`);
  const rng = new Rng(day * 7919 + rerolls * 104729 + 17);
  if (m.slots < pool.length) rng.shuffle(pool);
  const items = pool.slice(0, m.slots);
  save.home.market = { day, items, sale: items.length > 0 ? rng.rangeI(0, items.length - 1) : -1, bought: [], rerolls };
}

/** 今天的货（隔天换新；今天没开过集市就是在这一刻挑） */
export function marketSlots(save: SaveData, cfg: SideConfig, day: number): Slot[] {
  const m = save.home.market;
  const mc = home(cfg).market;
  if (isNewDay(m.day, day) || m.items.length === 0) stock(save, cfg, day, 0);
  // 货单改过（格数变了、有的货单里已经没有了，比如 2026-12-10 从 6 格改成 9 格、老测试档里的饰品）：今天就按新货单重排，
  // 不等到明天；今天补过几次货照算
  else if (m.items.length !== Math.min(mc.slots, mc.offers.length) || m.items.some((it) => fullPrice(cfg, it) <= 0)) stock(save, cfg, day, m.rerolls);
  const cur = save.home.market;
  return cur.items.map((item, i) => {
    const full = fullPrice(cfg, item);
    const sale = i === cur.sale;
    const sold = cur.bought.includes(i);
    return { item, full, price: sale ? salePrice(cfg, full) : full, sale, sold };
  });
}

/** 今天的集市看过没有（没看过入口亮红点） */
export function marketSeen(save: SaveData, day: number): boolean {
  return !isNewDay(save.home.market.day, day);
}

/** 今天还能看广告换几次 */
export function rerollsLeft(save: SaveData, cfg: SideConfig, day: number): number {
  marketSlots(save, cfg, day);
  return Math.max(0, home(cfg).market.rerolls - save.home.market.rerolls);
}

/** 看完广告换一批（买过的也换掉、都能再买）。次数用完返回 false */
export function reroll(save: SaveData, cfg: SideConfig, day: number): boolean {
  if (rerollsLeft(save, cfg, day) <= 0) return false;
  stock(save, cfg, day, save.home.market.rerolls + 1);
  return true;
}

/** 买第 i 格：金币不够、卖完了、没这格返回 null（调用方先用 Slot.price 查够不够） */
export function buy(save: SaveData, cfg: SideConfig, day: number, i: number): Got | null {
  const s = marketSlots(save, cfg, day)[i];
  if (!s || s.sold || save.coins < s.price) return null;
  spendCoins(save, s.price);
  save.home.market.bought.push(i);
  const it = parseItem(s.item);
  return grant(save, cfg, { tools: { [it.tool]: it.n } });
}
