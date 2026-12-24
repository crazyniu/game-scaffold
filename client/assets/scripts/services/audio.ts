// Sounds, background music and vibration. The short sounds load behind the game in two batches (those of the first level first),
// a few at a time so that they do not take the network from the pictures; one that is not there yet loads when it is first
// wanted (silent that once). The switches are in the save's settings (docs/01).
import { AudioClip, AudioSource, Input, Node, input, resources } from 'cc';
import { LongTrack } from '../core/longTrack';
import { ALL_SOUNDS, FIRST_SOUNDS, MUSIC_FILE, soundFile } from '../core/sounds';
import { App } from './app';

const clips = new Map<string, AudioClip>();
let fx: AudioSource | null = null;
const MUSIC_VOLUME = 0.45;
/** AudioSource emits this on its node once the clip is loaded (engine 3.8.8 cocos/audio/audio-source.ts `_LOADED_EVENT`) */
const CLIP_LOADED = 'audiosource-loaded';

/** The background music keeps its one source for the whole session: it is only played and paused, by the track (core/longTrack.ts) */
let music: AudioSource | null = null;
let musicLoading = false;
const track = new LongTrack({
  now: () => globalThis.performance?.now() ?? Date.now(),
  later: (ms, fn) => void setTimeout(fn, ms),
});

/** So many sound files at a time */
const PARALLEL = 3;
/** A sound that could not be read is tried again when it is wanted after so long */
const RETRY_MS = 10_000;
const loading = new Set<string>();
const failedAt = new Map<string, number>();

/** Reads one sound (skipped: read already, being read, failed a moment ago) */
function loadClip(n: string): Promise<void> {
  if (clips.has(n) || loading.has(n)) return Promise.resolve();
  const last = failedAt.get(n);
  if (last !== undefined && Date.now() - last < RETRY_MS) return Promise.resolve();
  loading.add(n);
  return new Promise<void>((resolve) =>
    resources.load(`audio/${n}`, AudioClip, (err: Error | null, c: AudioClip) => {
      loading.delete(n);
      if (err) failedAt.set(n, Date.now());
      else {
        clips.set(n, c);
        failedAt.delete(n);
      }
      resolve();
    }),
  );
}

async function loadAll(names: string[]): Promise<void> {
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < names.length) await loadClip(names[next++]);
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
}

export async function initAudio(root: Node): Promise<void> {
  fx = root.addComponent(AudioSource);
  const node = new Node('music');
  root.addChild(node);
  music = node.addComponent(AudioSource);
  // The engine never starts a paused one by itself (node switched on again)
  music.playOnAwake = false;
  music.loop = true;
  music.volume = MUSIC_VOLUME;
  await loadAll(FIRST_SOUNDS);
  await loadAll(ALL_SOUNDS.filter((n) => !FIRST_SOUNDS.includes(n)));
}

/** Plays a sound by its name (core/sounds.ts). `n`: for `hit` the hit of the combo from 0, for `tier` the tier from 1 */
export function sfx(name: string, n = 0, volume = 1): void {
  if (!fx || !App.save?.data.settings.sound) return;
  const file = soundFile(name, n);
  if (!file) return;
  const c = clips.get(file);
  if (c) fx.playOneShot(c, volume);
  else void loadClip(file);
}

/** 震动（设置里能关）。轻：点一下、连击命中；中：升档；重：高档升档、过关、开箱 */
export function buzz(kind: 'light' | 'medium' | 'heavy'): void {
  if (!App.save?.data.settings.vibrate) return;
  App.platform.vibrate(kind);
}

/** Gives the source its clip, the only time it gets one, and hands it to the track once it is loaded */
function loadMusic(): void {
  const src = music;
  if (!src || src.clip || musicLoading) return;
  musicLoading = true;
  resources.load(`audio/${MUSIC_FILE}`, AudioClip, (err: Error | null, clip: AudioClip) => {
    musicLoading = false;
    if (err || !src.isValid || src.clip) return;
    src.node.once(CLIP_LOADED, () => track.ready(src));
    src.clip = clip;
  });
}

/** The background music goes on where it was paused (read at the first call) */
export function playMusic(): void {
  if (!App.save?.data.settings.music) return;
  track.set(true);
  loadMusic();
}

/**
 * 启动就放背景音乐（设置里开着的话）。浏览器要等玩家第一次碰屏幕才让出声，
 * 所以启动时先放一次，第一次触摸时没在响就再放一次
 */
export function startMusic(): void {
  playMusic();
  input.once(Input.EventType.TOUCH_START, playMusic);
  input.once(Input.EventType.TOUCH_END, playMusic);
}

/**
 * After a full-screen ad or back from the background the system may have taken the sound away while the player still says
 * "playing": pause it and play it again on the same player, never stop it
 */
export function resumeMusic(): void {
  if (!App.save?.data.settings.music) return;
  if (music?.clip) track.restart();
  else playMusic();
}

export function applySettings(): void {
  if (App.save.data.settings.music) playMusic();
  else track.set(false);
}
