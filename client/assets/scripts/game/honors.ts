// Platform leaderboards and achievements, the game's side (docs/01 §4.14): what a won level counts, which achievements are done, and the
// report to the platform (Play Games, Game Center; other builds have neither and report nothing). There is no page for them in the game.
// Rules: core/meta/rank.ts, achievements.ts.
import * as Achievements from '../core/meta/achievements';
import * as Rank from '../core/meta/rank';
import { App } from '../services/app';

/**
 * 这一局算不算数：机器人代打、试关的临时存档、加满资源的试玩都不记、不交
 * （临时存档回主页就扔了；真存档里不能留下代打刷出来的数）
 */
function counts(): boolean {
  return !(App.flags.boost || App.flags.autoplay || App.save.inSandbox);
}

/** Record new achievements for the caller to save, and report them. */
export function check(): boolean {
  if (!counts()) return false;
  const got = Achievements.check(App.save.data, App.config.home.achievements);
  for (const d of got) {
    App.platform.reportAchievement(d.id, 100, true);
    App.platform.track('achievement', { id: d.id });
  }
  return got.length > 0;
}

/**
 * 过了一关（金币入账、进度加一以后，写存档之前调）：这一关的主计数记进累计和本周，一次没失误的记一回，
 * 查成就，两个榜交当前的分数，数得出进度的成就把进度报给平台。released：这一局的主计数（Animal Out 是放走了几只；不给金币的重玩传 0）
 */
export function afterWin(r: { level: number; released: number; mistakes: number; combo: number }): void {
  if (!counts()) return;
  const s = App.save.data;
  Rank.addReleased(s, r.released, Date.now(), App.config.home.rank);
  // 重玩不给金币的那一局（released 是 0）也不算「没失误就过关」：挑一关反复打就能拿
  if (r.released > 0) Achievements.cleanWin(s, App.config.home.achievements, r.level, r.mistakes);
  s.bestCombo = Math.max(s.bestCombo, r.combo);
  check();
  submit();
  for (const [d, p] of Achievements.pending(s, App.config.home.achievements)) {
    if (p > 0) App.platform.reportAchievement(d.id, Math.floor(p * 100));
  }
}

/** 用了一次道具（教学里那一次不算，调用方把关）：记一次、查成就。存档由调用方写 */
export function toolUsed(): void {
  if (!counts()) return;
  Achievements.toolUsed(App.save.data);
  check();
}

/** Report both current scores; persist a rollover during a genuine gameplay write. */
export function submit(): void {
  submitScores(true);
}

function submitScores(persistRollover: boolean): void {
  if (!counts() || !App.platform.hasCapability('leaderboard')) return;
  const s = App.save.data;
  const week = s.home.stats.week;
  const now = Date.now();
  for (const b of Rank.BOARDS) App.platform.submitScore(b, Rank.score(s, b, now, App.config.home.rank), Rank.until(s, b, App.config.home.rank));
  if (persistRollover && s.home.stats.week !== week) App.save.write();
}

let synced: typeof App.save.data | null = null;

/** Backfill and report honors once per active snapshot, including after cloud restore or an account switch. */
export function sync(): void {
  const s = App.save.data;
  if (synced === s || !counts()) return;
  synced = s;
  // This state is derived and can be recomputed. A Home visit or platform login must not advance
  // the save clock and make the local snapshot win over a newer cloud read that has not arrived yet.
  Achievements.check(s, App.config.home.achievements);
  if (!App.platform.hasCapability('leaderboard')) return;
  for (const id of s.home.achieved) App.platform.reportAchievement(id, 100);
  submitScores(false);
}
