// 音效、背景音乐、局内环境声与震动。音效短，启动时一起读；背景音乐、环境声用到时再读。开关在存档 settings 里（docs/01）。
// 「音乐」那一路：局外放背景音乐；局内背景音乐接着放、声音小一点（用户 2026-12-06），底下叠这一局的环境声（setAmbience，游戏给了才有；Animal Out 是农场的鸟叫、鸡叫），一样跟「音乐」开关走。
import { AudioClip, AudioSource, Input, Node, input, resources } from 'cc';
import { Ambience, AmbienceClock } from '../core/ambience';
import { Rng } from '../core/rng/rng';
import { App } from './app';

const clips = new Map<string, AudioClip>();
let fx: AudioSource | null = null;
/** 长的声音一条一路，都挂在这个节点下 */
let holder: Node | null = null;
/** 环境声里隔一阵响一声的（鸟叫、鸡叫）走这一路，不占音效那一路 */
let amb: AudioSource | null = null;
/** 背景音乐、环境声的底和零星的叫声：用到时再读，读过就留着 */
const longClips = new Map<string, AudioClip>();
const MUSIC_VOLUME = 0.45;
/** 现在是局内的环境声（非空）还是局外的背景音乐（空） */
let ambience: Ambience | null = null;
let clock: AmbienceClock | null = null;

/**
 * 长的声音（背景音乐、环境声的底）一条一路，建了就不拆：换着放只暂停、接着放，不 stop、不换 clip。
 *
 * 安卓上引擎按文件大小分两种放法：mp3 过 160 KB（wav 过 1 MB）的交给系统的播放器，一个声音一个，stop、换 clip 都是把它销毁。
 * 它开始放以后系统还在后台准备；这时候销毁，系统里两个线程互相等住，游戏线程从此卡死——画面不动、点不了，
 * 熄屏时系统报无响应（真机上放了以后 12.5 毫秒销毁，当场卡死）。冷启动直接进关正好落在这附近（背景音乐刚放上，
 * 一两帧后换成环境声），三四十次冷启动里一次（docs/12 第 8 节）。
 * 暂停不销毁，没有这个问题。所以：
 * - 这几路只叫引擎 play / pause；
 * - 同一路上两次叫引擎至少隔 HOLD_MS：引擎对「正在放的」再 play 是先 stop 再放（又是销毁），而它自己的状态要过一小会儿才跟上
 *   （还在读的时候把叫过的攒着、读完一口气补做；暂停排在上一个操作后面），连着叫就会被它当成重放。
 *   所以这里只记「要不要响」（want），隔够了才去叫引擎（sync）；等着停的那一小会儿先把音量关到 0，听不出来
 */
interface Track {
  src: AudioSource;
  /** 要它响着 */
  want: boolean;
  /** 响的时候多大声 */
  volume: number;
  /** 已经叫引擎做到哪一步：放着 / 暂停着（刚建的算暂停着） */
  playing: boolean;
  /** 上一次叫引擎放、暂停是什么时候（毫秒） */
  at: number;
}
const tracks = new Map<string, Track>();
/** 同一路上两次叫引擎放 / 暂停至少隔这么久（毫秒） */
const HOLD_MS = 300;
/** 叫它放了这么久还没在响，再叫一次（毫秒） */
const REPLAY_MS = 2000;
/** 已经约了过一会儿再对一次 */
let syncLater = false;

function nowMs(): number {
  return globalThis.performance?.now() ?? Date.now();
}

/** 名字 → 文件（assets/resources/audio） */
const MAP: Record<string, string> = {
  tap: 'tap',
  tab: 'tab',
  toggleOn: 'toggle_on',
  toggleOff: 'toggle_off',
  blocked: 'error',
  error: 'error',
  buffer: 'buffer',
  bowlDone: 'bowl_done',
  blow: 'blow',
  shuffle: 'shuffle',
  net: 'net',
  tier: 'tier_1',
  charge: 'wheel_charge',
  win: 'win',
  lose: 'lose',
  star: 'star',
  coin: 'coin',
  coins: 'coins',
  chest: 'chest',
  card: 'card',
  unlock: 'unlock',
  warn: 'warn',
  firework: 'firework',
  land: 'land',
  tick: 'tick',
  swell: 'swell',
  undo: 'undo',
  hint: 'hint',
};

/**
 * 有几个音高略不同的版本、播放时随机挑一个的音效（文件名 名字_0 … 名字_N-1；client/tools/audio/prepare.py）：
 * 点中、落位、消除这类高频音，还有界面的点击（tap：敲木牌的一声，client/tools/audio/ui_wood.py）。连着响的时候不单调
 */
const VARIANTS: Record<string, number> = { bo: 3, bowl: 3, splash: 3, pop: 3, moo: 3, bump: 2, tap: 3, thump: 2, baa: 2, meh: 2, oink: 2, quack: 2, neigh: 2, cluck: 2, bray: 2, hum: 2, ram: 2, honk: 2, peep: 1, growl: 1, woof: 2, meow: 2 };
/** 连击命中音的个数：hit_0 … hit_10，沿五声音阶逐级升调，到顶后停在最高的一个 */
const HITS = 11;

export async function initAudio(root: Node): Promise<void> {
  fx = root.addComponent(AudioSource);
  holder = root;
  const ambNode = new Node('ambience');
  root.addChild(ambNode);
  amb = ambNode.addComponent(AudioSource);
  const names = Array.from(new Set(Object.values(MAP))).concat(
    Array.from({ length: HITS }, (_, i) => `hit_${i}`),
    Array.from({ length: 4 }, (_, i) => `tier_${i + 1}`),
    Object.entries(VARIANTS).flatMap(([k, n]) => Array.from({ length: n }, (_, i) => `${k}_${i}`)),
  );
  await Promise.all(
    names.map(
      (n) =>
        new Promise<void>((resolve) =>
          resources.load(`audio/${n}`, AudioClip, (err: Error | null, c: AudioClip) => {
            if (!err) clips.set(n, c);
            resolve();
          }),
        ),
    ),
  );
}

/**
 * 播一个音效。
 * - hit 带「连击起算后的第几击」（0 起）：沿五声音阶逐级上行
 * - tier 带档位（1–4）：档位越高越长、越亮
 * - bo / bowl / splash / pop：随机挑一个音高版本
 */
export function sfx(name: string, n = 0, volume = 1): void {
  if (!fx || !App.save?.data.settings.sound) return;
  let file = MAP[name] ?? name;
  if (name === 'hit') file = `hit_${Math.min(HITS - 1, Math.max(0, n))}`;
  else if (name === 'tier' && n > 0) file = `tier_${Math.min(4, n)}`;
  else if (VARIANTS[name]) file = `${name}_${Math.floor(Math.random() * VARIANTS[name])}`;
  const c = clips.get(file);
  if (c) fx.playOneShot(c, volume);
}

/** 震动（设置里能关）。轻：点一下、连击命中；中：升档、满缸；重：高档升档、过关、开箱 */
export function buzz(kind: 'light' | 'medium' | 'heavy'): void {
  if (!App.save?.data.settings.vibrate) return;
  App.platform.vibrate(kind);
}

function loadLong(name: string, done: (c: AudioClip) => void): void {
  const c = longClips.get(name);
  if (c) {
    done(c);
    return;
  }
  resources.load(`audio/${name}`, AudioClip, (err: Error | null, clip: AudioClip) => {
    if (err) return;
    longClips.set(name, clip);
    done(clip);
  });
}

/** 「音乐」那一路现在该放哪几条、各多大声：局外只有背景音乐；局内是小声的背景音乐加环境声的底 */
function wanted(): Map<string, number> {
  const out = new Map<string, number>();
  if (!ambience) {
    out.set('bgm', MUSIC_VOLUME);
    return out;
  }
  if (ambience.musicVolume > 0) out.set('bgm', ambience.musicVolume);
  out.set(ambience.bed, ambience.bedVolume);
  return out;
}

/** 每一路按「要不要响」去叫引擎；刚叫过的等够 HOLD_MS 再叫（约一次稍后再对） */
function sync(): void {
  const now = nowMs();
  let wait = 0;
  for (const t of tracks.values()) {
    if (t.want === t.playing) {
      if (!t.want) continue;
      t.src.volume = t.volume;
      // 该响着却没在响（浏览器要等第一次触摸才让出声；同时响的声音太多时引擎会掐掉最早的那个）：再叫一次。没在响的再 play 不会被当成重放
      if (!t.src.playing && now - t.at >= REPLAY_MS) {
        t.at = now;
        t.src.play();
      }
      continue;
    }
    const left = t.at + HOLD_MS - now;
    if (left > 0) {
      if (!t.want) t.src.volume = 0;
      wait = Math.max(wait, left);
      continue;
    }
    t.playing = t.want;
    t.at = now;
    if (t.want) {
      t.src.volume = t.volume;
      t.src.play();
    } else {
      t.src.pause();
    }
  }
  if (wait > 0 && !syncLater) {
    syncLater = true;
    setTimeout(() => {
      syncLater = false;
      sync();
    }, wait);
  }
}

/** 按现在该放的定下每一路要不要响（设置里关着就都不响），再去对 */
function retarget(): void {
  const on = App.save.data.settings.music;
  const want = wanted();
  for (const [n, t] of tracks) {
    t.want = on && want.has(n);
    if (t.want) t.volume = want.get(n) ?? 0;
  }
  sync();
}

/** 「音乐」那一路放现在该放的：别的几条暂停，要放的接着放（第一次用到时建）。局外、局内都有的背景音乐一直放着，只换音量 */
export function playMusic(): void {
  if (!holder || !App.save.data.settings.music) return;
  retarget();
  for (const name of wanted().keys()) if (!tracks.has(name)) addTrack(name);
}

function addTrack(name: string): void {
  loadLong(name, (c) => {
    if (!holder) return;
    if (!tracks.has(name)) {
      const node = new Node(`track_${name}`);
      holder.addChild(node);
      const src = node.addComponent(AudioSource);
      // 节点哪天被关掉再打开，引擎不要自己把暂停着的放起来
      src.playOnAwake = false;
      src.loop = true;
      src.clip = c;
      tracks.set(name, { src, want: false, volume: 0, playing: false, at: Number.NEGATIVE_INFINITY });
    }
    // 读的这一会儿可能换了要放的、关了音乐：按现在的来
    retarget();
  });
}

/**
 * 进局：背景音乐转小声、叠上环境声（a 来自游戏自己的配置）；出局：传 null，只剩背景音乐、音量回来。
 * 零星的叫声要调用方每秒调一次 ambienceTick
 */
export function setAmbience(a: Ambience | null): void {
  if (a === ambience) return;
  ambience = a;
  clock = a ? new AmbienceClock(a, new Rng(Date.now() >>> 0)) : null;
  if (a) for (const s of a.shots) for (let i = 0; i < s.count; i++) loadLong(`${s.name}_${i}`, () => undefined);
  if (App.save.data.settings.music) playMusic();
  else stopMusic();
}

/** 局内每秒调一次：到点的鸟叫、鸡叫响一声（「音乐」关着就不响） */
export function ambienceTick(dt: number): void {
  if (!clock || !amb) return;
  const due = clock.tick(dt);
  if (!App.save.data.settings.music) return;
  for (const d of due) {
    const c = longClips.get(d.file);
    if (c) amb.playOneShot(c, d.volume);
  }
}

/**
 * 启动就放背景音乐（设置里开着的话）。浏览器和小游戏都要等玩家第一次碰屏幕才让出声，
 * 所以启动时先放一次，第一次触摸时没在响就再放一次
 */
export function startMusic(): void {
  playMusic();
  const kick = (): void => playMusic();
  input.once(Input.EventType.TOUCH_START, kick);
  input.once(Input.EventType.TOUCH_END, kick);
}

/** 「音乐」那一路全停（暂停着，再开时接着放） */
export function stopMusic(): void {
  for (const t of tracks.values()) t.want = false;
  sync();
}

export function applySettings(): void {
  if (App.save.data.settings.music) playMusic();
  else stopMusic();
}
