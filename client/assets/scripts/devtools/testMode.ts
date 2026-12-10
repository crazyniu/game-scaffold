// 测试模式（底座，换游戏照用；docs/10 第 9 节）：网页试玩、APK、Xcode 工程这些测试用的包能打开；上架包（IPA、AAB）没有
// （Boot 按 platform.json 的 release 决定：上架包不留隐藏功能，代打也不能在真广告位上刷展示）。
// 设置弹窗的标题「设置」10 秒内连点 10 下（必须 10 下）打开；打开后设置里才出隐藏的按钮（难度调试页：挑题、看路线、机器人代打、作弊键；广告测试）。
// 存在本机，重开游戏还在；再连点 10 下关掉（不出任何按钮、不弹任何字，录屏、直播用）。
// 测试包里默认开着（用户 2026-12-06：测试、加金币、机器人代打都要一打开就找得到）；关掉存 '0'，以后还是关着。
// 调试用，字直接写、不进翻译表。
import type { PlatformBase } from '../platform/platformBase';

const KEY = 'test_mode';
/** 连点几下、几秒内 */
const TAPS = 10;
const WINDOW_MS = 10_000;

let on = false;
/** 这个包能不能开测试模式（上架包不能；Boot 读完 platform.json 才定，之前一律不能） */
let allowed = false;
let platform: PlatformBase | null = null;
const taps: number[] = [];

/** 启动时读一次（Boot）。can = false（上架包）：连点标题没反应，本机存着的「开着」也不认 */
export function init(p: PlatformBase, can: boolean): void {
  platform = p;
  allowed = can;
  on = can && p.loadData(KEY) !== '0';
}

/** 这个包有没有测试模式（设置标题的连点只在有的时候接） */
export function available(): boolean {
  return allowed;
}

export function isOn(): boolean {
  return on;
}

export function set(v: boolean): void {
  if (!allowed) return;
  on = v;
  platform?.saveData(KEY, v ? '1' : '0');
}

/** 点了一下设置标题（now 毫秒）：10 秒内凑够 10 下返回 true（同时清零重数）；没有测试模式的包一律 false */
export function tap(now: number): boolean {
  if (!allowed) return false;
  taps.push(now);
  while (taps.length > 0 && now - taps[0] > WINDOW_MS) taps.shift();
  if (taps.length < TAPS) return false;
  taps.length = 0;
  return true;
}
