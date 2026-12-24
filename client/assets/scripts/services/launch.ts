// 调试开关：网页地址参数，由 ./run.sh 的试玩参数拼出来（./run.sh level 65 → ?level=65&play=1）。只在调试构建里生效。
//   ?level=65     跳到第 65 关
//   ?play=1       直接进关（不带就停在主页）；没给 level 就进当前关
//   ?autoplay=1   直接进关，由机器人代打：过关自动进下一关、输了自动重打，一直打到最后一关（看连击、结算等画面用）
//   ?autoTo=30    代打到第几关为止，不给 = 打到最后一关
//   ?fast=1       代打点得快（每步停 game_ui.json 的 demo.fastPause 秒、不想久），录广告视频用（./run.sh record）
//   ?page=levels  启动后直接打开这一页（截图用）
//   ?pageAt=8     with page: start on home and open the page this many seconds later (the way a player gets there)
//   ?lang=es      start in this language, over the saved choice (not written to the save)
//   ?real=1       按真实存档进度玩；不带时是试玩模式，金币和技能加满
//   ?real=1&open=1  real progress with everything open, as in a device test build with its switch on (core/meta/testOpen.ts)
//   ?fail=boot    fails once on purpose, to see the way out: boot = while the pages are built (retry on the loading page), level = while a
//                 level is read (a line, then home), hang = the step that reads the pictures does not come back the first time
//   ?shot=3       native test packages: 3 s after the first page opened the screen is written to <writable>/shot_<w>x<h>.rgba (services/shot.ts)
// A native test package takes the same flags once from its save, key `launch` (platformNative.launchQuery)
import { DEBUG } from 'cc/env';

export interface LaunchFlags {
  /** 试玩模式：金币、技能加满 */
  boost: boolean;
  /** 跳到第几关，0 = 不跳 */
  level: number;
  autoplay: boolean;
  /** 代打到第几关为止，0 = 最后一关 */
  autoTo: number;
  /** 代打点得快（录屏用） */
  fast: boolean;
  /** 直接进关 */
  play: boolean;
  /** 启动后直接打开的页面名，空 = 主页 */
  page: string;
  /** With page: seconds on home before it opens, 0 = at once */
  pageAt: number;
  /** Start in this language, '' = the saved choice or the system's */
  lang: string;
  /** With real=1: everything open, as in a test build with the switch on */
  open: boolean;
  /** Where to fail once on purpose (boot / level / hang), '' = nowhere */
  fail: string;
  /** Seconds after the first page until the screen is written to a file (native test packages), 0 = never */
  shot: number;
}

export function parseLaunch(query: Record<string, string>, debug: boolean = DEBUG): LaunchFlags {
  if (!debug)
    return { boost: false, level: 0, autoplay: false, autoTo: 0, fast: false, play: false, page: '', pageAt: 0, lang: '', open: false, fail: '', shot: 0 };
  const int = (v: string | undefined) => Math.max(0, Math.trunc(Number(v ?? 0)) || 0);
  const level = int(query.level);
  return {
    boost: query.real !== '1',
    level,
    autoplay: query.autoplay === '1',
    autoTo: int(query.autoTo),
    fast: query.fast === '1',
    play: query.play === '1' || query.autoplay === '1',
    page: query.page ?? '',
    pageAt: int(query.pageAt),
    lang: query.lang ?? '',
    open: query.open === '1',
    fail: query.fail ?? '',
    shot: int(query.shot),
  };
}
