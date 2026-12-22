// 排行榜和成就在游戏这头的那一截（docs/01 第 4.14 节）：过关时记数、查成就、把分数和成就报给平台，新达成的弹一条提示。
// 规则在 core/meta/rank.ts、achievements.ts；平台那头在 platform/（上架包连 Play 游戏服务 / Game Center，别的包是示例数据）。
import { Node, tween, Vec3 } from 'cc';
import * as Avatar from '../core/meta/avatar';
import * as Achievements from '../core/meta/achievements';
import * as Rank from '../core/meta/rank';
import * as Home from '../core/meta/home';
import { App } from '../services/app';
import { sfx } from '../services/audio';
import * as fx from '../ui/fx';
import { tr } from '../ui/i18n';
import { at, COLOR, fit, img, opacity, slice, text } from '../ui/kit';
import { Screen } from '../ui/screen';
import { ui } from '../ui/shell';

/** 成就名字的文案键：ACH_<编号大写> */
export const achievementName = (id: string): string => tr(`ACH_${id.toUpperCase()}`);

/**
 * 这一局算不算数：机器人代打、试关的临时存档、加满资源的试玩都不记、不交
 * （临时存档回主页就扔了；真存档里不能留下代打刷出来的数）
 */
function counts(): boolean {
  return !(App.flags.boost || App.flags.autoplay || App.save.inSandbox);
}

/** 收集数：底座按收藏卡拿到了几张算；玩法有皮肤这类收藏的换成自己的数 */
export const facts = (): Achievements.Facts => ({ collection: Object.values(App.save.data.cards).filter((n) => n > 0).length });

/** 这个成就数到多少了、要多少（藏品页里成就送的那几款写进度）；没有这个成就返回 null */
export function progressOf(id: string): { now: number; need: number } | null {
  const d = App.config.home.achievements.list.find((x) => x.id === id);
  if (!d) return null;
  const s = App.save.data;
  const now = Achievements.has(s, id) ? d.need : Math.max(0, Math.min(d.need, Achievements.value(s, d.kind, facts(), App.config.home.achievements)));
  return { now, need: d.need };
}

/** Match the Home entry, including its preview-build shortcut. */
function canShowBanner(): boolean {
  const home = App.config.home;
  return home.side.includes('achievements') && (App.platform.testCheats() || Home.isOpen(home, App.save.data, 'achievements'));
}

/** Record new achievements for the caller to save, report them, and show available in-game notices. */
export function check(): boolean {
  if (!counts()) return false;
  const got = Achievements.check(App.save.data, App.config.home.achievements, facts());
  got.forEach((d, i) => {
    if (!d.local) App.platform.reportAchievement(d.id, 100);
    App.platform.track('achievement', { id: d.id });
    if (canShowBanner()) fx.delay(ui.toasts, i * 1.1, () => banner(achievementName(d.id)));
  });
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
  for (const [d, p] of Achievements.pending(s, App.config.home.achievements, facts())) {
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
  // The platform leaderboard displays the avatar encoded with the score.
  const avatar = Avatar.numberOf(App.config.home.avatars, Avatar.current(App.config.home.avatars, s));
  for (const b of Rank.BOARDS) App.platform.submitScore(b, Rank.score(s, b, now, App.config.home.rank), Rank.until(s, b, App.config.home.rank), avatar);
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
  Achievements.check(s, App.config.home.achievements, facts());
  if (!App.platform.hasCapability('leaderboard')) return;
  const local = new Set(App.config.home.achievements.list.filter((d) => d.local).map((d) => d.id));
  for (const id of s.home.achieved) if (!local.has(id)) App.platform.reportAchievement(id, 100);
  submitScores(false);
}

/** Retry platform reporting after sign-in. */
export function resync(): void {
  synced = null;
  sync();
}

/** Notice of an achievement: a cream strip near the top, cup left, two lines right ("Unlocked" + its name); stays a good two seconds, then leaves upwards */
function banner(name: string): void {
  const parent: Node = ui.toasts;
  if (!parent?.isValid) return;
  const w = Math.min(600, Screen.innerW - 48);
  const h = 116;
  const n = slice(parent, 'skin/f_board', w, h, 'honor');
  const y = Screen.top - 168 + Screen.lift;
  at(n, 0, y + 60);
  at(img(n, 'clay/ic_rank', 84, 84, 'cup'), -w / 2 + 64, 2);
  const head = text(n, tr('ACH_UNLOCKED'), 26, { align: 'left', color: COLOR.yellow });
  fit(head, w - 150, 26, 18);
  at(head.node, -w / 2 + 122, 24);
  const title = text(n, name, 36, { align: 'left' });
  fit(title, w - 150, 36, 22);
  at(title.node, -w / 2 + 122, -20);
  sfx('unlock');
  const op = opacity(n);
  op.opacity = 0;
  tween(op).to(0.2, { opacity: 255 }).delay(2.2).to(0.3, { opacity: 0 }).start();
  tween(n)
    .to(0.25, { position: new Vec3(0, y, 0) }, { easing: 'backOut' })
    .delay(2.15)
    .by(0.3, { position: new Vec3(0, 50, 0) })
    .call(() => n.destroy())
    .start();
}
