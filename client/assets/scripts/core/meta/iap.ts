// 充值（docs/01 第 6 节、docs/10 第 5.3 节）：买金币、买道具（消耗型），和付费去广告（一次买断）。
// 这里只有「买到了发什么」的纯逻辑；付款走平台层（platform 的 purchase），商品表在 economy.json 的 iap.products。
import type { EconomyConfig } from '../config';
import * as PlayerData from './playerData';
import type { SaveData } from './save';
import * as Skills from './skills';

export interface IapProduct {
  /** 商店后台的商品编号 */
  id: string;
  /** 默认显示的价钱（网页试玩用；真机用商店给的当地价钱） */
  price: string;
  coins?: number;
  /** 每样道具各几个 */
  skills?: Record<string, number>;
  /** Name on the shop card's strip (i18n key); coin packs show their amount instead */
  name?: string;
  /** 角标：hot 热卖、best 最划算 */
  tag?: 'hot' | 'best';
  /** 一个存档只卖一次（新手礼包）：买过就不再摆出来 */
  once?: boolean;
  /**
   * 去广告（一次买断，商店后台建成非消耗型）：买了以后不弹插屏、不出横幅，看广告领奖的入口照旧（那是玩家自己要看的）。
   * 这种商品不带金币、道具：恢复购买、换机时会再交一次，带东西的话就能反复领
   */
  noAds?: boolean;
}

export function products(eco: EconomyConfig): IapProduct[] {
  return eco.iap?.products ?? [];
}

export function find(eco: EconomyConfig, id: string): IapProduct | undefined {
  return products(eco).find((p) => p.id === id);
}

/** 现在摆出来卖的：只卖一次的买过就没有了，去广告买过也没有了 */
export function forSale(save: SaveData, eco: EconomyConfig): IapProduct[] {
  return products(eco).filter((p) => !(p.noAds && save.noAds) && !(p.once && PlayerData.tipSeen(save, `iap_${p.id}`)));
}

/**
 * 最近几笔的明细（买的哪件、还剩多少没花）留多少笔。更早的明细删掉，单号的指纹另记在 iapAll 里一直留着：
 * 原来只认最近 60 笔，第 61 笔把第 1 笔挤掉以后，商店再交第 1 笔、旧存档里还记着它，都会再发一次
 */
const SEEN = 60;

/**
 * 单号的指纹（53 位散列，36 进制，十一二个字）：iapAll 里记它，不记原单号（Google Play 的单号一两百个字，一直留着存档太大）。
 * 几千笔里撞上的机会可以不计
 */
export function mark(token: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < token.length; i++) {
    const c = token.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** 这一笔发过货没有：最近几笔看明细，更早的看指纹 */
export function has(save: SaveData, token: string): boolean {
  return save.iap.includes(token) || save.iapAll.includes(mark(token));
}

function remember(save: SaveData, m: string): boolean {
  if (save.iapAll.includes(m)) return false;
  save.iapAll.push(m);
  return true;
}

/**
 * 平台交来一笔付过款的（刚买的、上次没走完的、恢复购买的）：没发过就发货、记下单号。返回新发了什么（发过了、没有这个商品是 null）。
 * 去广告只认「有没有」，不记单号：商店每次启动、恢复购买都可能换个单号再交一次
 */
export function deliver(save: SaveData, eco: EconomyConfig, id: string, token: string): IapProduct | null {
  const p = find(eco, id);
  if (!p) return null;
  if (p.noAds) return save.noAds ? null : grant(save, eco, id);
  if (has(save, token)) return null;
  grant(save, eco, id);
  record(save, token, id, p.coins ?? 0, p.skills ?? {});
  return p;
}

/** 记下一笔：单号、买的哪件、这笔的金币和道具还剩多少没花（花的时候 Wallet 往下扣） */
function record(save: SaveData, token: string, id: string, coins: number, tools: Record<string, number>): void {
  remember(save, mark(token));
  save.iap.push(token);
  save.bought[token] = id;
  save.paid[token] = Math.max(0, Math.floor(coins));
  for (const [skill, n] of Object.entries(tools)) if (n > 0) save.paidTools[`${token}|${skill}`] = Math.floor(n);
  for (const old of save.iap.splice(0, Math.max(0, save.iap.length - SEEN))) {
    // 有指纹以前记的那几笔，删明细时补上指纹
    remember(save, mark(old));
    delete save.bought[old];
    delete save.paid[old];
    for (const k of Object.keys(save.paidTools)) if (k.startsWith(`${old}|`)) delete save.paidTools[k];
  }
}

/**
 * 两份存档只留一份（云存档，docs/04 第 6 节）时调：把 from 里付过钱、keep 不知道的充值带给 keep。
 * 去广告：哪一份买过都算买过。
 * 金币、道具每笔只带它在 from 上还没花掉的那些（Wallet 花钱时先扣充值来的）：在 from 上花掉的不会冒出来，两边本来都有的旧余额也不会被当成充值多带；
 * 加起来也不超过 from 现在的余额、道具数。没记「还剩多少」的那笔按整笔算（仍受余额封顶）。
 * 单号一起记下（同一笔不会带两次，平台再交过来也不重发）；只卖一次的记成买过。
 * from 只剩指纹、没有明细的几笔算不出还剩多少，不带；from 是云端来的（不是 own）时指纹也不并：并过来就当成 keep 收过了，
 * 以后有那笔明细的另一份到了也补不回来。
 * own：from 是这台设备自己的账（换上云端那份时的本机档）。它记过的单号是这台收过、花过的，不管带没带钱，指纹都并给 keep：
 * 不然换档后再来一份有这笔明细的旧快照，这台已经花掉的钱就又发一次。
 * 带过东西（或并了指纹）返回 true
 */
export function carry(keep: SaveData, from: SaveData, eco: EconomyConfig, own = false): boolean {
  let changed = from.noAds && !keep.noAds;
  if (changed) keep.noAds = true;
  const list: { token: string; p: IapProduct; coins: number; tools: Record<string, number> }[] = [];
  for (const token of from.iap) {
    if (has(keep, token)) continue;
    const p = find(eco, from.bought[token]);
    if (!p) {
      if (own && remember(keep, mark(token))) changed = true;
      continue;
    }
    const unknown = !(token in from.paid);
    const tools: Record<string, number> = {};
    for (const [skill, n] of Object.entries(p.skills ?? {})) tools[skill] = unknown ? n : (from.paidTools[`${token}|${skill}`] ?? 0);
    list.push({ token, p, coins: unknown ? (p.coins ?? 0) : from.paid[token], tools });
  }
  if (own) for (const m of from.iapAll) if (remember(keep, m)) changed = true;
  if (list.length === 0) return changed;
  // 余额、道具封顶：从最新的一笔往前分（和花的时候先扣最新的一致）
  let coinCap = Math.max(0, Math.floor(from.coins));
  const toolCap: Record<string, number> = {};
  for (const it of [...list].reverse()) {
    it.coins = Math.min(Math.floor(it.coins), coinCap);
    coinCap -= it.coins;
    for (const skill of Object.keys(it.tools)) {
      toolCap[skill] ??= Math.max(0, Math.floor(Skills.count(from, skill)));
      it.tools[skill] = Math.min(Math.floor(it.tools[skill]), toolCap[skill]);
      toolCap[skill] -= it.tools[skill];
    }
  }
  for (const it of list) {
    if (it.p.once) PlayerData.markTip(keep, `iap_${it.p.id}`);
    keep.coins += it.coins;
    const tools: Record<string, number> = {};
    for (const [skill, n] of Object.entries(it.tools)) {
      if (n <= 0 || !toolIds(eco).includes(skill)) continue;
      Skills.add(keep, skill, n);
      tools[skill] = n;
    }
    // 带过来的就是 keep 上这笔还剩的
    record(keep, it.token, it.p.id, it.coins, tools);
  }
  return true;
}

/**
 * 礼包能发哪些道具（存档 tools 里的键）：配了 iap.tools 就按它（玩法自己的道具，比如 Animal Out 的 herd_remove），
 * 没配用底座的技能（skills.order）。不在里面的键不发，防配错
 */
export function toolIds(eco: EconomyConfig): string[] {
  return eco.iap?.tools ?? Skills.ids(eco);
}

/** 发货：金币、道具入账，去广告记上；没有这个商品返回 null */
export function grant(save: SaveData, eco: EconomyConfig, id: string): IapProduct | null {
  const p = find(eco, id);
  if (!p) return null;
  if (p.once) PlayerData.markTip(save, `iap_${p.id}`);
  if (p.noAds) save.noAds = true;
  save.coins += Math.max(0, Math.floor(p.coins ?? 0));
  for (const [skill, n] of Object.entries(p.skills ?? {})) if (toolIds(eco).includes(skill)) Skills.add(save, skill, Math.max(0, Math.floor(n)));
  return p;
}
