// 等一件事做完，多久没动静就当它卡住（docs/04 第 3、7 节）：加载页的每一步（Boot）、进关读关卡和读图（gameView）都用它。
// 读资源的回调万一不回来，等的地方不能一直等着——加载页的进度条停着不动、进关时全屏压暗什么都点不了（2026-11-30）。
// 只算游戏在前台、在跑的时间：切到后台时定时器不走，回来的那一下会把攒下的时间一次算上，人不在的那一段不能当成卡住。

/** 多久看一次（毫秒） */
const BEAT_MS = 1000;
/** 两次之间隔了这么多拍还多：游戏没在跑（切到后台、整个卡住了一下），这一段不算 */
const BEAT_GAP = 3;
/** withStall 等到头了抛的错 */
const STALLED = 'timeout';

/** 一块「多久没动静」的表：alive 重新计时，stop 停表 */
export interface StallWatch {
  alive(): void;
  stop(): void;
}

/** 正开着的表：别处有进展（stallAlive）时一起重新计时 */
const watches = new Set<StallWatch>();

/**
 * seconds 秒（只算在前台跑着的时间）没人调 alive 就调 onStall，只调一次、调完自己停。beatMs：多久看一次，单测里调小
 */
export function stallWatch(seconds: number, onStall: () => void, beatMs = BEAT_MS): StallWatch {
  let quiet = 0;
  let last = Date.now();
  let timer: ReturnType<typeof setInterval> | null = null;
  const watch: StallWatch = {
    alive: () => {
      quiet = 0;
    },
    stop: () => {
      if (timer) clearInterval(timer);
      timer = null;
      watches.delete(watch);
    },
  };
  timer = setInterval(() => {
    const now = Date.now();
    const gap = Math.max(0, now - last);
    last = now;
    if (gap <= beatMs * BEAT_GAP) quiet += gap;
    if (quiet < seconds * 1000) return;
    watch.stop();
    onStall();
  }, beatMs);
  watches.add(watch);
  return watch;
}

/**
 * 别处有进展了：正开着的表都重新计时。读图时用（ui/res.ts 每读完一张调一次）——同一张图别的批次已经在读时，
 * 这一批只是等着、自己没有进度回调：首页出来后后台正读着局内图，这时点「开始」等的就是那一批，不这样算，网慢时会把还在往下读的当成卡住
 */
export function stallAlive(): void {
  for (const w of Array.from(watches)) w.alive();
}

/**
 * 等 run 做完；seconds 秒没有一点动静就当它卡住了，抛错（run 每有进展调一次 alive，重新计时；stallAlive 也算）
 */
export function withStall<T>(seconds: number, run: (alive: () => void) => Promise<T>, beatMs = BEAT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const watch = stallWatch(seconds, () => reject(new Error(STALLED)), beatMs);
    run(watch.alive).then(
      (v) => {
        watch.stop();
        resolve(v);
      },
      (e: unknown) => {
        watch.stop();
        reject(e);
      },
    );
  });
}

/** 是不是 withStall 等到头了（卡住），不是做的时候报的错 */
export function isStall(e: unknown): boolean {
  return e instanceof Error && e.message === STALLED;
}
