import type { StatsSave } from './rank';
// 存档结构，见 core/meta/save.ts。存档就是一个可直接转 JSON 的对象。

export interface DailySave {
  day: number;
  freeCoin: number;
  replay: number;
  toolFree: Record<string, boolean>;
}

/** Free gift, market, and what the platform boards and achievements count (docs/01 §3.1, §4.14; core/meta/home.ts, rank.ts, achievements.ts) */
export interface HomeSave {
  /** 免费礼包：day 哪一天的，opened 那天开了几个（按顺序开） */
  gift: { day: number; opened: number };
  /** 集市：day 哪一天的货，items 货（「道具:个数」），sale 打折的那格（-1 没有），bought 买过的格，rerolls 那天看广告换过几次 */
  market: { day: number; items: string[]; sale: number; bought: number[]; rerolls: number };
  /** 排行榜、成就要的几个数（core/meta/rank.ts） */
  stats: StatsSave;
  /** 达成过的成就（core/meta/achievements.ts） */
  achieved: string[];
}

export interface SaveData {
  version: number;
  level: number;
  coins: number;
  bestCombo: number;
  skillsGranted: Record<string, boolean>;
  tools: Record<string, number>;
  /** Daily gift (core/meta/home.ts, config/home.json dailyGift): days claimed, last day claimed, claims on that day. Old key from the 7-day sign-in */
  signin: { count: number; lastDay: number; claims: number };
  home: HomeSave;
  daily: DailySave;
  ads: { interstitialAt: number; interstitialLevel: number; rewardedAt: number };
  seenTips: Record<string, boolean>;
  fails: { level: number; count: number };
  settings: { sound: boolean; music: boolean; vibrate: boolean; lang?: string };
  /** 买过去广告（core/meta/iap.ts）：不弹插屏、不出横幅 */
  noAds: boolean;
  /** 充值发过货的单号（最近 60 笔，带明细；更早的只在 iapAll 里留指纹） */
  iap: string[];
  /** 每一笔发过货的单号的指纹（Iap.mark），一直留着：明细裁掉以后，同一笔再交过来、旧存档里还记着它，都认得出（Iap.has） */
  iapAll: string[];
  /** 单号 → 买的是哪件商品：两份存档只能留一份时，靠它把另一份里的充值带过来（Iap.carry） */
  bought: Record<string, string>;
  /** 单号 → 这笔充值的金币还剩多少没花（core/meta/wallet.ts；云存档合并时只带这一份） */
  paid: Record<string, number>;
  /** 「单号|道具」→ 这笔充值的这样道具还剩几个没用 */
  paidTools: Record<string, number>;
  /** App launches that reached their first page; 0 = a brand-new player who never opened the game (Boot.ts direct start) */
  opens: number;
  /** The unfinished level: its number (0 = none) and the attempt itself. Written together with coins and boosters (core/play/round.ts) */
  playing: number;
  round?: import('../play/round').Round;
  /** Best stars of every level, one digit each; '' in games without stars (core/meta/starLine.ts) */
  starLine: string;
  /** The store's rating card: first day, times asked (core/meta/review.ts) */
  review: import('./review').ReviewSave;
  /** When it was written last (ms, wall clock): of two saves at the same level the later one wins (core/meta/cloud.ts); 0 = never */
  savedAt: number;
}
