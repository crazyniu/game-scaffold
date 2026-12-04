// 存档读写。内容结构见 core/meta/playerData（core/meta/save.ts），存在平台的本地存储里。
// 关键节点（过关、消费、领奖）调 write() 立即写本地，写成了再推一份到云端（开了云存档的平台：iCloud、Play 游戏服务，docs/04 第 6 节）。
// 云端那份到了（启动后几秒、别的设备改了）按 PlayerData.compareCloud 挑：云端的进度大就换上，本机的新就推上去。
import type { EconomyConfig } from '../core/config';
import * as Iap from '../core/meta/iap';
import * as PlayerData from '../core/meta/playerData';
import { deepCopy, isObject } from '../core/util';
import type { SaveData } from '../core/meta/save';

/** 存档用到的平台本地存储（PlatformBase 就是它）。写成结构类型，存档不连带引擎类型，单测能直接用替身（tests/save.test.ts） */
export interface SaveStore {
  loadData(key: string): string;
  saveData(key: string, value: string): void;
}

/** 云存档（PlatformBase 就是它） */
export interface CloudStore {
  cloudWatch(onData: (text: string) => void): void;
  /**
   * replace：原生那头云端那份比这份好、本来不覆盖；但云端那份正好是 replace 这段原文（脚本确认是坏档、已经在本机另存了）时照样覆盖。
   * 只认一字不差的原文；云端那份是以后版本存的，原生那头无论如何不覆盖
   */
  cloudSave(text: string, progress: number, replace?: string): void;
}

/** 启动参数里存档要的两项（LaunchFlags 就是它） */
export interface SaveFlags {
  boost: boolean;
  level: number;
}

const KEY = 'save';
/** 云端那份是坏档、又挡着本机备份时，原文另存在这个键里（JSON 字符串数组，一份一条，不互相覆盖） */
export const HOLD_KEY = 'cloud_hold';
/** 最多另存几份不一样的：满了就不再换掉云端那份（宁可备份卡着，也不丢一份可能有充值的原文） */
const HOLD_MAX = 8;
/**
 * 试玩模式（网页试玩、手机试玩包）的存档另放一个键：加满的金币、技能，在试玩里打到的进度都只在这份里。
 * 原来和真存档共用一个键，装过试玩包的手机换成上架包，金币还是 99999
 */
const PLAYTEST_KEY = 'save_playtest';
/** 写失败后隔几秒再试一次 */
const RETRY_SECONDS = 5;

export class Save {
  data!: SaveData;

  constructor(private readonly platform: SaveStore) {}

  private eco: EconomyConfig | null = null;
  /** 这次读写哪个键（试玩模式是 PLAYTEST_KEY） */
  private key = KEY;

  load(eco: EconomyConfig, flags: SaveFlags): void {
    this.eco = eco;
    this.key = flags.boost ? PLAYTEST_KEY : KEY;
    let text = this.platform.loadData(this.key);
    // 第一次用试玩的键：接着用原来那份（以前的试玩包、网页试玩写的就是它），只拷不动原来的
    if (flags.boost && text === '') text = this.platform.loadData(KEY);
    let parsed: unknown = null;
    try {
      parsed = text !== '' ? JSON.parse(text) : null;
    } catch {
      console.warn('存档损坏，重新开始');
    }
    // 测试开发版不导入旧存档：版本不对就开新档（docs/09）
    const bad: string[] = [];
    this.data = PlayerData.load(parsed, eco, bad);
    if (bad.length > 0) console.warn('存档里有字段类型不对，已经改好', bad.join(' '));
    if (flags.boost) this.applyBoost(flags);
  }

  /** 试玩模式（网页试玩、试玩包）：金币和技能加满，可直接跳关；写进 PLAYTEST_KEY，不碰真存档。上架包不会进这里（launch.ts、apply.mjs 拦试玩包） */
  private applyBoost(flags: SaveFlags): void {
    if (flags.level > 0) this.data.level = flags.level;
    this.data.coins = Math.max(this.data.coins, 99999);
    for (const id of Object.keys(this.data.tools)) this.data.tools[id] = Math.max(this.data.tools[id], 99);
  }

  /** 写失败时调（Boot 接上提示）。存储满了、平台存储报错时不能把异常抛给调用方：过关时会卡在结算前 */
  onFail: (() => void) | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;

  /** 真存档：试玩用的临时存档（sandbox）开着时，data 是它的一份拷贝 */
  private real: SaveData | null = null;

  /**
   * 换成一份临时存档：之后的改动（进度、金币、生命、星级）只在内存里，不写本机；回主页时（leaveSandbox）换回真存档。
   * 测试包里打开测试模式试玩、机器人代打用：直接把进度写进真存档的话，第 12 关的玩家试了第 100 关，进度就成了 100
   */
  sandbox(): void {
    if (this.real) return;
    this.real = this.data;
    this.data = deepCopy(this.data);
  }

  get inSandbox(): boolean {
    return this.real !== null;
  }

  /** 真存档：临时存档开着时是被换下来的那份，平时就是 data */
  get realData(): SaveData {
    return this.real ?? this.data;
  }

  /** 换回真存档（临时存档里的改动全丢掉）；真存档还有一次没写成的，马上补写 */
  leaveSandbox(): void {
    if (!this.real) return;
    this.data = this.real;
    this.real = null;
    if (this.pending) this.write();
  }

  // ---------------------------------------------------------------- 云存档

  private cloud: CloudStore | null = null;
  /** 云端那份比本机的好、还没换上（局内、结算、看广告、试玩临时存档时先不换，放行了再换） */
  private cloudPending: SaveData | null = null;
  /** 等着的那份并进过别的云端档里的充值：换上以后要推回云端 */
  private pendingMerged = false;

  /** 现在能不能把存档整个换掉（Boot 接上：局内、结算页不换，换了局里的进度和奖励会乱） */
  canRestore: () => boolean = () => true;

  /** 换成云端那份以后调（Boot 接上：重画页面、提示一声）。启动加载时就换上的不用提示，这时还没接 */
  onRestore: (() => void) | null = null;

  /** 本机这份没换，但从云端那份带来了别的设备上的充值（Boot 接上：刷新金币） */
  onCarry: (() => void) | null = null;

  /** 接上云存档（App.start 读完本机存档后调；试玩模式不接，加满的金币不能推到云端） */
  attachCloud(cloud: CloudStore): void {
    this.cloud = cloud;
    cloud.cloudWatch((text) => this.offerCloud(text));
  }

  /** 云端来了一份：好过本机的就换上（能换的时候），本机的更新就推上去 */
  offerCloud(text: string): void {
    if (!this.eco) return;
    // 原生读不出正文的（读取失败）不会交过来；交过来的分三种（docs/04 第 6 节）：
    // 以后版本存的不用也不碰（更新游戏以后能读，原生那头也不让这个客户端盖掉它）；
    // 坏档（解析不了、没有版本号或版本更旧、有字段类型不对）不用，原文另存进本机再请原生换掉（不然它进度大就一直挡着本机的备份）；
    // 其余照常挑
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      console.warn('云存档损坏，不用');
      this.replaceBroken(text);
      return;
    }
    const v = isObject(parsed) ? parsed.version : null;
    if (typeof v === 'number' && v > PlayerData.VERSION) {
      console.warn('云存档是以后的版本存的，不用');
      return;
    }
    const cloudData = PlayerData.loadCloud(parsed, this.eco);
    if (!cloudData) {
      console.warn('云存档的版本或字段不对，不用');
      this.replaceBroken(text);
      return;
    }
    // 云端那份能用了：不用再请原生换掉哪份
    this.cloudBad = null;
    // 已经有一份等着换：先和它比，到得晚不等于存得晚（局内等着时，旧设备的旧档后到会把新的换掉）
    let merged = false;
    if (this.cloudPending) {
      if (PlayerData.compareCloud(cloudData, this.cloudPending) <= 0) {
        if (Iap.carry(this.cloudPending, cloudData, this.eco)) this.pendingMerged = true;
        this.tryRestore();
        return;
      }
      merged = Iap.carry(cloudData, this.cloudPending, this.eco);
    }
    const c = PlayerData.compareCloud(cloudData, this.realData);
    if (c > 0) {
      this.cloudPending = cloudData;
      this.pendingMerged = merged;
      this.tryRestore();
    } else {
      this.cloudPending = null;
      this.keepLocal(cloudData, c < 0);
    }
  }

  /** 留本机的：云端那份里有别处充的值就带过来（写本机、推上去）；本机的更新也推上去 */
  private keepLocal(cloudData: SaveData, newer: boolean): void {
    if (this.eco && Iap.carry(this.realData, cloudData, this.eco)) {
      this.commit();
      this.onCarry?.();
    } else if (newer) {
      this.pushCloud(this.realData);
    }
  }

  /** 有几处正等着看完广告再发奖 */
  private holds = 0;

  /**
   * 从现在起先别换存档，返回的函数放行。看广告的前后用：等着的这一会儿换了存档，看完发的奖就加到换下来的那份上了
   */
  hold(): () => void {
    this.holds += 1;
    let held = true;
    return () => {
      if (held) this.holds -= 1;
      held = false;
    };
  }

  /** 有云端的那份等着、现在能换就换上（Boot 每秒调一次）。换了返回 true */
  tryRestore(): boolean {
    const cloudData = this.cloudPending;
    if (!this.eco || !cloudData || this.real || this.holds > 0 || !this.canRestore()) return false;
    this.cloudPending = null;
    // 等着的这会儿本机可能又往前走了（比如过了一关）：再比一次
    if (PlayerData.compareCloud(cloudData, this.data) <= 0) {
      this.keepLocal(cloudData, true);
      return false;
    }
    const local = this.data;
    this.data = PlayerData.adoptCloud(cloudData, local);
    // 本机充过、云端那份不知道的钱带过去，本机记过的单号（只剩指纹的也算）一起记下。改过了的要推回云端；没改过的只写本机：这份就是从云端来的
    if (Iap.carry(this.data, local, this.eco, true) || this.pendingMerged) this.commit();
    else this.writeLocal(this.data);
    this.onRestore?.();
    return true;
  }

  private pushCloud(d: SaveData): void {
    this.cloud?.cloudSave(JSON.stringify(d), d.level, this.cloudBad ?? undefined);
  }

  /** 云端那份是坏档、本机另存好了的原文：推本机这份时请原生换掉它 */
  private cloudBad: string | null = null;

  /**
   * 云端那份是坏档，它进度又大、原生那头不让本机这份覆盖：本机的备份就一直传不上去。
   * 先把原文另存进本机（HOLD_KEY，里面可能有一笔充值，以后能读了还能拿回来），存好了再推本机这份、请原生换掉那一份。
   * 另存不了（读不出、写不进、满了）就不换，宁可备份卡着
   */
  private replaceBroken(text: string): void {
    if (!this.keepBroken(text)) {
      console.warn('云端那份是坏档，本机也没另存下来：先不换掉它');
      return;
    }
    this.cloudBad = text;
    this.pushCloud(this.realData);
  }

  /** 另存一份坏的云端原文；已经存过的不再存。存好了（或本来就有）返回 true */
  private keepBroken(text: string): boolean {
    let list: unknown = [];
    try {
      const raw = this.platform.loadData(HOLD_KEY);
      list = raw === '' ? [] : JSON.parse(raw);
    } catch {
      // 读不出来的不能盖掉：里面可能就是上一份
      return false;
    }
    if (!Array.isArray(list) || !list.every((x) => typeof x === 'string')) return false;
    if (list.includes(text)) return true;
    if (list.length >= HOLD_MAX) return false;
    try {
      this.platform.saveData(HOLD_KEY, JSON.stringify([...list, text]));
      return true;
    } catch (e) {
      console.error('另存云端那份失败', e);
      return false;
    }
  }

  /** 真存档有一次没写成、还欠着（写成功才清） */
  private pending = false;

  /**
   * 写本地。失败不抛：提示一次，几秒后自动再写一次（内存里的进度还在，奖励不会重复发）。
   * 临时存档开着时不写临时的那份；但真存档还欠着一次（之前写失败、正等重试）时照样写真存档——
   * 直接返回的话，重试就这样被吃掉了，回主页也不补写，之前的奖励可能丢
   */
  write(): boolean {
    if (this.real && !this.pending) return true;
    return this.commit();
  }

  /**
   * 不管临时存档开没开，马上写真存档，返回写成没有（充值到账用：改的是 realData，写成了才回平台「这一笔走完」）。
   * 失败照样提示、几秒后重试
   */
  commit(): boolean {
    const target = this.realData;
    // 只往后走：手机时间往回调过的话，新存的也不能比旧的「早」，不然和云端那份一比就被当成旧档换掉
    target.savedAt = Math.max(Date.now(), target.savedAt + 1);
    if (!this.writeLocal(target)) return false;
    this.pushCloud(target);
    return true;
  }

  /** 写本机。失败时提示一次、几秒后重试（见 write） */
  private writeLocal(target: SaveData): boolean {
    try {
      this.platform.saveData(this.key, JSON.stringify(target));
      this.pending = false;
      if (this.retry) {
        clearTimeout(this.retry);
        this.retry = null;
      }
      return true;
    } catch (e) {
      this.pending = true;
      console.error('存档写入失败', e);
      if (!this.retry) {
        this.onFail?.();
        this.retry = setTimeout(() => {
          this.retry = null;
          this.write();
        }, RETRY_SECONDS * 1000);
      }
      return false;
    }
  }
}
