// 存档读写。内容结构见 core/meta/playerData（core/meta/save.ts），存在平台的本地存储里。
// 关键节点（过关、消费、领奖）调 write() 立即写本地，写成了再推一份到云端（开了云存档的平台：iCloud、Play 游戏服务，docs/04 第 6 节）。
// 云端那份到了（启动后几秒、别的设备改了）按 PlayerData.compareCloud 挑：云端的进度大就换上，本机的新就推上去。
import type { EconomyConfig } from '../core/config';
import * as Iap from '../core/meta/iap';
import * as PlayerData from '../core/meta/playerData';
import { deepCopy, isObject } from '../core/util';
import type { SaveData } from '../core/meta/save';
import * as TestMode from '../devtools/testMode';

/**
 * 两份存档只留 keep 那份时，from 里要带过来的东西：别处充的值（core/meta/iap.ts）。游戏有买来的、抽到的藏品也在这里并进来
 * （Animal Out 把两边拥有的皮肤取并集）。带了东西返回 true（调用方接着写本机、推云端）
 */
function carry(keep: SaveData, from: SaveData, eco: EconomyConfig, own = false): boolean {
  return Iap.carry(keep, from, eco, own);
}

/** 存档用到的平台本地存储（PlatformBase 就是它）。写成结构类型，存档不连带引擎类型，单测能直接用替身（tests/save.test.ts） */
export interface SaveStore {
  loadData(key: string): string;
  saveData(key: string, value: string): void;
}

/** 云存档（PlatformBase 就是它） */
export interface CloudStore {
  /**
   * switched：云存档换了账号（iOS 换了 iCloud 账号，#10 复查），本机这份是上一个账号的：text 是新账号云端那份（空 = 新账号没有）。
   * 这时原生那头已经停了上传，等脚本把本机换成新账号的档、调 cloudClaim 才接着传。
   * accounts：本机存档原来归哪个账号（from）、现在是哪个（to）的编号（只在这台设备上有意义；旧原生不带、或者认不出是空串）
   */
  cloudWatch(onData: (text: string, switched?: boolean, accounts?: CloudAccounts) => void): void;
  /** 本机存档已经换成现在这个云存档账号的了：原生那头记下归属、接着传（只有 iOS 用得上） */
  cloudClaim?(): void;
  /**
   * replace：原生那头云端那份比这份好、本来不覆盖；但云端那份正好是 replace 这段原文（脚本确认是坏档、已经在本机另存了）时照样覆盖。
   * 只认一字不差的原文；云端那份是以后版本存的，原生那头无论如何不覆盖
   */
  cloudSave(text: string, progress: number, replace?: string): void;
}

/** 换云存档账号时，本机存档原来归哪个账号、现在是哪个（原生给的编号，空串 = 不知道） */
export interface CloudAccounts {
  from: string;
  to: string;
}

/** 另存的上一个账号的本机存档：account 是它归哪个账号（编号）；只有原文的是没带编号的旧原生存的，认不出是谁的 */
type OtherSave = string | { account: string; data: string };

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
 * 换了云存档账号时，本机原来那份（上一个账号的）另存在这个键里（JSON 数组，一份一条 {account, data}，最近的在后面），不推给新账号也不丢。
 * 切回那个账号时拿出来和它云端那份比（没传上去的进度在这里），别的账号的从来不读
 */
export const OTHER_KEY = 'save_other_account';
/** 最多留几份：满了扔最早的 */
const OTHER_MAX = 4;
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

  /** Keep onboarding separate from the game snapshot: a launch cannot outrank a cloud save on the same level. */
  recordLaunch(): boolean {
    const key = `${this.key}_opened`;
    let first = this.data.opens === 0;
    try {
      if (this.platform.loadData(key) === '1') first = false;
      else this.platform.saveData(key, '1');
    } catch (e) {
      console.warn('Could not persist the local launch marker', e);
    }
    // Preserve the tracked launch count when actual gameplay is next saved.
    this.data.opens += 1;
    return first;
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
   * 换成一份临时存档：之后的改动（进度、金币）只在内存里，不写本机；回主页时（leaveSandbox）换回真存档。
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
    cloud.cloudWatch((text, switched, accounts) => (switched ? this.offerSwitch(text, accounts) : this.offerCloud(text)));
  }

  /** 换了云存档账号、还没换过来：新账号云端那份的原文（空 = 新账号没有）；null = 没在等 */
  private switchPending: string | null = null;
  private switchAccounts: CloudAccounts | undefined;

  /** 云存档换了账号（#10 复查第 1 条）：本机这份是上一个账号的，不能推给新账号。能换的时候换（局内、看广告时先等） */
  offerSwitch(text: string, accounts?: CloudAccounts): void {
    if (!this.eco) return;
    this.switchPending = text;
    this.switchAccounts = accounts;
    // 等着换的上一个账号的云档作废
    this.cloudPending = null;
    this.pendingMerged = false;
    this.tryRestore();
  }

  /**
   * 换成新账号的档：本机原来那份先另存（OTHER_KEY，记着是哪个账号的，不丢），再换成新账号云端那份（没有就开新档），设置留本机的；
   * 写进本机了才告诉原生「本机是新账号的了」、接着传。上一个账号充的值不带过去（那是它的档）。
   * 切回以前用过的账号（A → B → A）：以前另存的 A 那份也拿出来，和 A 云端那份按 compareCloud 挑好的，另一份里的充值带过来；
   * 挑中的是本机另存的那份（离开 A 前没传上去的进度）就推上去。只读同一个账号的，别的账号的另存永远不进来。
   * 另存不下来就不换：宁可先不同步，也不丢本机这份
   */
  private applySwitch(text: string, accounts?: CloudAccounts): boolean {
    const eco = this.eco;
    if (!eco) return false;
    const local = this.data;
    const to = accounts?.to ?? '';
    // 这个账号以前在本机另存过的（最近的在后面，挑进度最好的一份）。先读出来，另存上一个账号时也护着它：
    // 列表满了扔最早的，要切回去的正好最早时不能先扔掉（#10 复查，轮换 5 个账号）
    let mine: SaveData | null = null;
    for (const d of this.othersOf(to)) if (!mine || PlayerData.compareCloud(d, mine) > 0) mine = d;
    if (!this.keepOther(JSON.stringify(local), accounts?.from ?? '', mine ? to : '')) {
      console.warn('换了云存档账号，本机原来那份没另存下来：先不换、不同步');
      return false;
    }
    let cloudData: SaveData | null = null;
    if (text !== '') {
      try {
        cloudData = PlayerData.loadCloud(JSON.parse(text), eco);
      } catch {
        cloudData = null;
      }
    }
    let base = cloudData;
    let push = !cloudData;
    if (mine && (!cloudData || PlayerData.compareCloud(mine, cloudData) > 0)) {
      // 本机另存的更好：用它，云端那份里别处充的值带过来，推上去
      if (cloudData) carry(mine, cloudData, eco);
      base = mine;
      push = true;
    } else if (mine && cloudData) {
      // 云端的好：本机另存那份是这台设备自己记的这个账号的账，没传上去的充值带过来（带了就推）
      if (carry(cloudData, mine, eco, true)) push = true;
    }
    const next = PlayerData.adoptCloud(base ?? PlayerData.load(null, eco), local);
    // 写不进本机就不换（下次 tryRestore 再试）：没写成就认归属，杀掉重开时本机还是上一个账号的档，会推给新账号
    if (!this.tryWriteLocal(next)) return false;
    this.data = next;
    this.cloudBad = null;
    // 这个账号另存的已经并进本机这份了：不再留着（只删它的，别的账号的不动）
    if (mine) this.dropOthers(to);
    this.cloud?.cloudClaim?.();
    // 新账号云端没有档、或者用了本机另存的：推上去（原生那头认了归属以后才收）
    if (push) this.pushCloud(next);
    return true;
  }

  /** 另存的列表；读不出、格式不对是 null（这时不写，免得盖掉） */
  private readOthers(): OtherSave[] | null {
    let list: unknown;
    try {
      const raw = this.platform.loadData(OTHER_KEY);
      list = raw === '' ? [] : JSON.parse(raw);
    } catch {
      return null;
    }
    const ok = (x: unknown): x is OtherSave =>
      typeof x === 'string' || (isObject(x) && typeof x.account === 'string' && typeof x.data === 'string');
    return Array.isArray(list) && list.every(ok) ? list : null;
  }

  private writeOthers(list: OtherSave[]): boolean {
    try {
      this.platform.saveData(OTHER_KEY, JSON.stringify(list));
      return true;
    } catch (e) {
      console.error('另存上一个账号的存档失败', e);
      return false;
    }
  }

  /**
   * 另存上一个账号（account，不知道是空串）的本机存档；满了扔最早的。读不出原来的列表就不写（不盖掉）。
   * keep 是要切回去的账号：它另存的那几条不扔、也不占名额（并进本机以后 dropOthers 删），所以中间可能暂时多出几条
   */
  private keepOther(text: string, account: string, keep = ''): boolean {
    const list = this.readOthers();
    if (!list) return false;
    const entry: OtherSave = account === '' ? text : { account, data: text };
    const rest = [...list.filter((x) => (typeof x === 'string' ? x : x.data) !== text), entry];
    const kept = (x: OtherSave) => keep !== '' && typeof x !== 'string' && x.account === keep;
    let room = OTHER_MAX;
    const out: OtherSave[] = [];
    for (let i = rest.length - 1; i >= 0; i--) {
      if (kept(rest[i])) out.push(rest[i]);
      else if (room > 0) {
        out.push(rest[i]);
        room--;
      }
    }
    return this.writeOthers(out.reverse());
  }

  /** 这个账号另存过的、还读得懂的存档（账号不知道的不算） */
  private othersOf(account: string): SaveData[] {
    const eco = this.eco;
    if (!eco || account === '') return [];
    const out: SaveData[] = [];
    for (const x of this.readOthers() ?? []) {
      if (typeof x === 'string' || x.account !== account) continue;
      try {
        const d = PlayerData.loadCloud(JSON.parse(x.data), eco);
        if (d) out.push(d);
      } catch {
        // 读不懂的那份留着不动
      }
    }
    return out;
  }

  /** 删掉这个账号另存的（已经并进本机这份了）；写不进去就留着，下次切回来再比一遍也不会丢东西 */
  private dropOthers(account: string): void {
    const list = this.readOthers();
    if (!list) return;
    const rest = list.filter((x) => typeof x === 'string' || x.account !== account);
    if (rest.length !== list.length) this.writeOthers(rest);
  }

  /** 云端来了一份：好过本机的就换上（能换的时候），本机的更新就推上去 */
  offerCloud(text: string): void {
    if (!this.eco) return;
    // 正等着换账号：这时候来的（原生认归属之前不会再发）不算
    if (this.switchPending !== null) return;
    if (text === '') {
      // 原生确认云槽为空：重启后也能把已落盘的本机档补传，不写新时间、不拿试玩档填云。
      if (this.key !== KEY || this.pending || this.cloudPending) return;
      try {
        const raw = this.platform.loadData(KEY);
        const saved = raw ? PlayerData.loadCloud(JSON.parse(raw), this.eco) : null;
        if (saved && saved.savedAt > 0) this.pushCloud(saved);
      } catch {
        // 本机档读不了，不上传默认进度。
      }
      return;
    }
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
        if (carry(this.cloudPending, cloudData, this.eco)) this.pendingMerged = true;
        this.tryRestore();
        return;
      }
      merged = carry(cloudData, this.cloudPending, this.eco);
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
    if (this.eco && carry(this.realData, cloudData, this.eco)) {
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
    if (this.switchPending !== null) {
      if (!this.eco || this.real || this.holds > 0 || !this.canRestore()) return false;
      const text = this.switchPending;
      if (!this.applySwitch(text, this.switchAccounts)) return false;
      this.switchPending = null;
      this.switchAccounts = undefined;
      this.onRestore?.();
      return true;
    }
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
    if (carry(this.data, local, this.eco, true) || this.pendingMerged) this.commit();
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

  /** 本机存档有改动还没写进去（写失败、正等重试）：恢复购买这种要「写成了才算」的地方看它 */
  get unsaved(): boolean {
    return this.pending;
  }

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

  /** 写本机一次，不提示不重试 */
  private tryWriteLocal(target: SaveData): boolean {
    try {
      if (TestMode.saveBlocked()) throw new Error('test mode: the save pretends it cannot be written');
      this.platform.saveData(this.key, JSON.stringify(target));
      return true;
    } catch (e) {
      console.error('存档写入失败', e);
      return false;
    }
  }

  /** 写本机。失败时提示一次、几秒后重试（见 write） */
  private writeLocal(target: SaveData): boolean {
    try {
      if (TestMode.saveBlocked()) throw new Error('test mode: the save pretends it cannot be written');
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
