// 局内的环境声排在什么时候（纯逻辑）：一条循环的底，加几种「隔一阵随机响一声」的（鸟叫、母鸡、公鸡）。
// 局内背景音乐照放、声音小一点，底下叠农场的声音（游戏自己的配置给；services/audio.ts 播）。Animal Out 是农场：鸟叫、母鸡、公鸡。
import { Rng } from './rng/rng';

export interface AmbienceShot {
  /** 文件名前缀：name_0 … name_{count-1}，随机挑一个 */
  name: string;
  count: number;
  /** 两声之间隔几秒：[最少, 最多] */
  every: [number, number];
  /** 开局后第一声隔几秒（不写就按 every） */
  first?: [number, number];
  volume: number;
}

export interface Ambience {
  /** 循环的底（文件名）和音量 */
  bed: string;
  bedVolume: number;
  /** 局内背景音乐的音量（局外是 services/audio.ts 的 MUSIC_VOLUME）；0 = 局内不放音乐 */
  musicVolume: number;
  shots: AmbienceShot[];
}

export interface AmbienceSound {
  file: string;
  volume: number;
}

/** 每种声音各自倒计时，到了就响一声、再随机定下一次 */
export class AmbienceClock {
  private left: number[];

  constructor(
    private a: Ambience,
    private rng: Rng,
  ) {
    this.left = a.shots.map((s) => this.span(s.first ?? s.every));
  }

  /** 过了 dt 秒：这一下该响的声音（一般是零个或一个） */
  tick(dt: number): AmbienceSound[] {
    const out: AmbienceSound[] = [];
    this.a.shots.forEach((s, i) => {
      this.left[i] -= dt;
      if (this.left[i] > 0) return;
      this.left[i] = this.span(s.every);
      out.push({ file: `${s.name}_${this.rng.rangeI(0, s.count - 1)}`, volume: s.volume });
    });
    return out;
  }

  private span([lo, hi]: [number, number]): number {
    return lo + (hi - lo) * this.rng.randf();
  }
}
