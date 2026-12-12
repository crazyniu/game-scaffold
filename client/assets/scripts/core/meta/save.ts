import type { PicturesSave } from './pictures';
import type { StatsSave } from './rank';
// 存档结构，见 core/meta/save.ts。存档就是一个可直接转 JSON 的对象。

export interface LivesSave {
  count: number;
  stamp: number;
  lastNow: number;
  unlimitedUntil: number;
}

export interface DailySave {
  day: number;
  firstWin: boolean;
  freeCoin: number;
  wheelFree: number;
  wheelAd: number;
  /** 看广告得命的次数 */
  lifeAd: number;
  replay: number;
  toolFree: Record<string, boolean>;
}

export interface WeekSave {
  id: number;
  /** 本周首次通过的关卡数（好友周榜的分数） */
  cleared: number;
  /** 本周任务积分 */
  points: number;
  /** 本周已领的任务宝箱档（下标） */
  taskClaimed: number[];
}

/** 每日任务，见 docs/01 */
export interface TasksSave {
  day: number;
  /** 今天的任务 id */
  ids: string[];
  /** 每项的进度 */
  prog: Record<string, number>;
  /** 今天已领的每日宝箱档（下标） */
  claimed: number[];
}

/** 主页入口和社交那几样的存档（docs/01 第 3.1、4.14 节；core/meta/home.ts、rank.ts、achievements.ts、avatar.ts） */
export interface HomeSave {
  /** 免费礼包：day 哪一天的，opened 那天开了几个（按顺序开） */
  gift: { day: number; opened: number };
  /** 集市：day 哪一天的货，items 货（「道具:个数」），sale 打折的那格（-1 没有），bought 买过的格，rerolls 那天看广告换过几次 */
  market: { day: number; items: string[]; sale: number; bought: number[]; rerolls: number };
  /** 排行榜、成就要的几个数（core/meta/rank.ts） */
  stats: StatsSave;
  /** 达成过的成就（core/meta/achievements.ts） */
  achieved: string[];
  /** Achievements whose in-game reward was claimed (scaffold #26) */
  achClaimed: string[];
  /** Progress pictures (core/meta/pictures.ts, scaffold #28): what home already revealed, pictures rewarded */
  pictures: PicturesSave;
  /** 挑的头像（core/meta/avatar.ts）；空 = 没挑过，用第一个 */
  avatar: string;
}

export interface SaveData {
  version: number;
  level: number;
  coins: number;
  bestCombo: number;
  lives: LivesSave;
  chest: { dry: number; lastLevel: number; adTaken: boolean };
  wheel: { extra: number; dry: number; total: number };
  skillsGranted: Record<string, boolean>;
  tools: Record<string, number>;
  cards: Record<string, number>;
  album: { claimed: number[]; final: boolean; frame: boolean };
  /** adDay：看完了重试广告、还没进成关的那一天（进关时核销；读关卡失败、重启后不用重看） */
  challenge: { wonDay: number; streak: number; tryDay: number; tries: number; adDay: number; level: number };
  /** Daily gift (core/meta/home.ts, config/home.json dailyGift): days claimed, last day claimed, claims on that day. Old key from the 7-day sign-in */
  signin: { count: number; lastDay: number; claims: number };
  home: HomeSave;
  week: WeekSave;
  tasks: TasksSave;
  daily: DailySave;
  ads: { interstitialAt: number; interstitialLevel: number; rewardedAt: number };
  seenTips: Record<string, boolean>;
  fails: { level: number; count: number };
  settings: { sound: boolean; music: boolean; vibrate: boolean; lang?: string; /** UI theme picked in settings (test builds only; kit uiTheme) */ theme?: number };
  /** 头像换成的收藏卡 id；没有 = 用平台头像（docs/01） */
  avatar?: string;
  /** 每关拿过最好几颗星（docs/01），键是关卡号 */
  stars: Record<string, number>;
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
  /** 最后一次写存档的时间（毫秒，墙钟）：本机和云端两份关卡一样时挑后存的那份（docs/04 第 6 节）；0 = 还没写过 */
  savedAt: number;
}

/** 一件奖品（开奖弹窗用） */
export interface Prize {
  kind: 'coin' | 'skill' | 'inf_life' | 'frame' | 'card';
  amount?: number;
  skill?: string;
  combo?: boolean;
  card_id?: string;
  rarity?: string;
  is_new?: boolean;
  dupe_coins?: number;
}

/** 入账一张卡的结果 */
export interface CardResult {
  id: string;
  rarity: string;
  is_new: boolean;
  coins: number;
}
