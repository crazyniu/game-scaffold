// 存档结构，见 docs/04 第 6 节、core/meta/save.ts。存档就是一个可直接转 JSON 的对象。
import type { EconomyConfig } from '../config';
import * as Rank from './rank';
import { deepCopy, isObject } from '../util';
import * as Daily from './daily';
import * as DailyChallenge from './dailyChallenge';
import * as LevelChest from './levelChest';
import * as Lives from './lives';
import * as Tasks from './tasks';
import * as Wheel from './wheel';
import type { SaveData } from './save';

/**
 * 存档结构版本。Cocos 版从 1 开始；现在是测试开发版，不导入任何旧存档（docs/09）。
 * 正式上线后结构再变时才写迁移函数。
 */
export const VERSION = 1;

export function create(eco: EconomyConfig): SaveData {
  return {
    version: VERSION,
    level: 1,
    coins: 0,
    bestCombo: 0,
    lives: Lives.fresh(eco),
    chest: LevelChest.fresh(),
    wheel: Wheel.fresh(),
    skillsGranted: {},
    tools: { ...eco.toolStart },
    cards: {},
    album: { claimed: [], final: false, frame: false },
    challenge: DailyChallenge.fresh(),
    signin: { count: 0, lastDay: -1, claims: 0 },
    home: {
      gift: { day: -1, opened: 0 },
      market: { day: -1, items: [], sale: -1, bought: [], rerolls: 0 },
      stats: Rank.fresh(),
      achieved: [],
      achClaimed: [],
      pictures: { seen: -1, claimed: -1 },
      avatar: '',
    },
    week: { id: -1, cleared: 0, points: 0, taskClaimed: [] },
    tasks: Tasks.fresh(),
    daily: Daily.fresh(-1),
    ads: { interstitialAt: -100000.0, interstitialLevel: 0, rewardedAt: -100000.0 },
    seenTips: {},
    fails: { level: 0, count: 0 },
    settings: { sound: true, music: true, vibrate: true },
    noAds: false,
    iap: [],
    iapAll: [],
    bought: {},
    paid: {},
    paidTools: {},
    opens: 0,
    savedAt: 0,
  };
}

/** 键不固定、值是数量的表（别的表只看键在不在，值不管） */
const COUNT_MAPS = new Set(['tools', 'cards', 'tasks.prog', 'paid', 'paidTools']);
/** 装字符串的数组（别的数组都装数字） */
const TEXT_LISTS = new Set(['tasks.ids', 'iap', 'iapAll', 'home.market.items', 'home.achieved', 'home.achClaimed']);
/** 可有可无的文字字段：[表的路径, 字段] */
const OPTIONAL_TEXT: [string, string][] = [['', 'avatar'], ['settings', 'lang']];

/** 有限的数；写成字符串的数（"60"）也认。认不出返回 null */
function toNumber(v: unknown): number | null {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
}

/**
 * 把 raw 里缺的、类型不对的字段就地改好，类型不对的路径记进 bad（缺的不算：旧客户端存的就没有）。
 * 数字：有限数，默认值不是负数的也不能是负数（没记过的日子是 -1，所以按默认值分）；写成字符串的转成数字；救不回来的用默认值
 */
function repair(raw: Record<string, unknown>, fresh: Record<string, unknown>, path: string, bad: string[]): void {
  const full = (k: string): string => (path === '' ? k : `${path}.${k}`);
  for (const k of Object.keys(fresh)) {
    const fv = fresh[k];
    const sv = raw[k];
    if (!(k in raw)) {
      raw[k] = deepCopy(fv);
    } else if (typeof fv === 'number') {
      const n = toNumber(sv);
      const good = n !== null && (fv < 0 || n >= 0);
      if (good && n === sv) continue;
      raw[k] = good ? n : fv;
      bad.push(full(k));
    } else if (Array.isArray(fv)) {
      const type = TEXT_LISTS.has(full(k)) ? 'string' : 'number';
      const list = Array.isArray(sv) ? sv.filter((x) => typeof x === type) : null;
      if (list !== null && list.length === (sv as unknown[]).length) continue;
      raw[k] = list ?? deepCopy(fv);
      bad.push(full(k));
    } else if (isObject(fv)) {
      if (!isObject(sv)) {
        raw[k] = deepCopy(fv);
        bad.push(full(k));
        continue;
      }
      if (COUNT_MAPS.has(full(k))) {
        for (const id of Object.keys(sv)) {
          const n = toNumber(sv[id]);
          if (n !== null && n >= 0 && n === sv[id]) continue;
          if (n !== null && n >= 0) sv[id] = n;
          else delete sv[id];
          bad.push(`${full(k)}.${id}`);
        }
      }
      repair(sv, fv, full(k), bad);
    } else if (typeof sv !== typeof fv) {
      raw[k] = fv;
      bad.push(full(k));
    }
  }
  for (const [at, k] of OPTIONAL_TEXT) {
    if (at !== path || raw[k] === undefined || typeof raw[k] === 'string') continue;
    delete raw[k];
    bad.push(full(k));
  }
}

/** 补齐、改好一份版本对的存档，类型不对的字段记进 bad */
function repairAll(raw: Record<string, unknown>, eco: EconomyConfig, bad: string[]): void {
  const level = toNumber(raw.level);
  if ('level' in raw && (level === null || !Number.isInteger(level) || level < 1)) {
    // 打到第几关读不出来：从旧存档的星级记录推（打过的最后一关的下一关；星级 2026-12-12 起去掉了，新存档没有这一项），不然整份进度就没了
    const stars = isObject(raw.stars) ? Object.keys(raw.stars).map(Number).filter((n) => Number.isInteger(n) && n > 0) : [];
    raw.level = stars.reduce((a, b) => Math.max(a, b), 0) + 1;
    bad.push('level');
  }
  repair(raw, create(eco) as unknown as Record<string, unknown>, '', bad);
}

/**
 * 读本机的档：不是对象、版本不对（包括旧版本）就开新档；版本对就把缺的字段补成默认值（开发中加了字段的存档照样能读）、
 * 类型不对的字段改好（金币写成 "60" 就当 60；null、负数用默认值）、路径记进 bad，别的字段照旧。
 * 不做任何数据换算。会就地修改并返回同一个对象。
 */
export function load(raw: unknown, eco: EconomyConfig, bad: string[] = []): SaveData {
  if (!isObject(raw) || raw.version !== VERSION) return create(eco);
  // Saved before launches were counted: this player has opened the game already (not a new player, no direct start)
  const beforeOpens = !('opens' in raw);
  repairAll(raw, eco, bad);
  const save = raw as unknown as SaveData;
  if (beforeOpens) save.opens = 1;
  return save;
}

/** 读云端的档：缺的字段照样补；版本不对、有一个字段类型不对就整份不用（返回 null），不拿坏的换掉本机好的 */
export function loadCloud(raw: unknown, eco: EconomyConfig): SaveData | null {
  if (!isObject(raw) || raw.version !== VERSION) return null;
  const bad: string[] = [];
  const data = load(raw, eco, bad);
  return bad.length > 0 ? null : data;
}

/**
 * 本机和云端两份存档挑哪份（docs/04 第 6 节）：进度（关卡）大的那份；关卡一样挑后存的。
 * 返回 1 = 用云端的，-1 = 本机的更新（要推上去），0 = 一样（什么都不做）。
 * 原生那头（GameCloud.java、GameBridge.mm）上传前按同一个规则把关，改了这里要一起改
 */
export function compareCloud(cloud: SaveData, local: SaveData): number {
  if (cloud.level !== local.level) return cloud.level > local.level ? 1 : -1;
  if (cloud.savedAt !== local.savedAt) return cloud.savedAt > local.savedAt ? 1 : -1;
  return 0;
}

/**
 * 换成云端那份存档：设置（声音、音乐、震动、语言）是这台设备自己的，留本机的。会就地修改 cloud 并返回它
 */
export function adoptCloud(cloud: SaveData, local: SaveData): SaveData {
  cloud.settings = deepCopy(local.settings);
  return cloud;
}

/** 一次性教学 / 提示有没有看过（键如 skill_undo、TIP_RULE） */
export function tipSeen(save: SaveData, key: string): boolean {
  return key in (save.seenTips ?? {});
}

export function markTip(save: SaveData, key: string): void {
  if (save.seenTips === undefined) save.seenTips = {};
  save.seenTips[key] = true;
}

/** 头像换成收藏里的卡面：只能选已经拥有的卡；传空串恢复平台头像。成功返回 true（docs/01） */
export function setAvatar(save: SaveData, cardId: string): boolean {
  if (cardId === '') {
    delete save.avatar;
    return true;
  }
  if (!(save.cards[cardId] > 0)) return false;
  save.avatar = cardId;
  return true;
}

/** 当前头像用的收藏卡 id；空串 = 平台头像 */
export function avatarOf(save: SaveData): string {
  const id = save.avatar ?? '';
  return id && save.cards[id] > 0 ? id : '';
}

