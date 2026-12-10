// 主页左边一列的入口：签到、免费礼包、集市（docs/01 第 3.1 节）。数值在 config/home.json，存档在 save.home（签到天数在 save.signin）。
// 纯逻辑：日期（自 1970-01-01 起的天数）由调用方传入，集市挑货用按日期播种的 Rng。
import { Rng } from '../rng/rng';
import { isNewDay } from './daily';
import { spendCoins } from './wallet';
import type { SaveData } from './save';

export type SideId = 'signin' | 'gift' | 'market';
/** 到了关才开的入口：左边的三样，加上排行榜 */
export type GateId = SideId | 'rank';

/** 一份奖励：金币、道具（道具 id → 个数） */
export interface Reward {
  coins?: number;
  tools?: Record<string, number>;
}

export interface Offer {
  tool: string;
  n: number;
  price: number;
}

/** config/home.json 里这几样入口的那一部分（整份的类型在 core/config.ts 的 HomeConfig） */
export interface SideConfig {
  open: Record<GateId, number>;
  signin: Reward[];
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

// ---------------------------------------------------------------- 签到

/** 今天还没签（日期往回调一天以内不算新的一天） */
export function signinReady(save: SaveData, day: number): boolean {
  return isNewDay(save.signin.lastDay, day);
}

/** 下一次领第几格（0 起）；今天签过了就是今天签的那格 */
export function signinIndex(save: SaveData, cfg: SideConfig, day: number): number {
  const n = home(cfg).signin.length;
  const count = signinReady(save, day) ? save.signin.count : save.signin.count - 1;
  return ((count % n) + n) % n;
}

/**
 * 签到；doubled 看完广告领两份。今天签过了返回 null。
 * shownDay 和 expect 是界面上画的日期和格子。过了零点（弹窗开着跨了天、看广告的时候跨了天）要领的那格变了，返回 null、不发，界面按今天重画
 */
export function claimSignin(save: SaveData, cfg: SideConfig, day: number, doubled = false, expect?: number, shownDay = day): Got | null {
  if (shownDay !== day || !signinReady(save, day)) return null;
  const index = signinIndex(save, cfg, day);
  if (expect !== undefined && expect !== index) return null;
  const r = home(cfg).signin[index];
  save.signin.count += 1;
  save.signin.lastDay = day;
  if (doubled) save.signin.doubledDay = day;
  return grant(save, cfg, r, doubled ? 2 : 1);
}

/** 开放了、今天没签、今天还没自动弹过：主页该自动弹签到。问了就记下，一天只弹一次 */
export function signinAsk(save: SaveData, cfg: SideConfig, day: number): boolean {
  if (!isOpen(cfg, save, 'signin') || !signinReady(save, day) || save.home.signinAsk === day) return false;
  save.home.signinAsk = day;
  return true;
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
