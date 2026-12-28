// 局内流程（底座）：开局说明、第一步、技能、暂停 / 离开、复活 / 失败、过关结算。
// 界面只调这里，这里调 core；存档在关键节点立即写。换玩法时只改标了「玩法」的几处（技能效果、失败原因）。
import { Game, Node, Sprite, Vec3, game, tween } from 'cc';
import { type LeadHost, leadIn } from '../core/leadIn';
import * as Meta from '../core/meta/meta';
import * as PlayerData from '../core/meta/playerData';
import * as Review from '../core/meta/review';
import * as Skills from '../core/meta/skills';
import { LoseReason, Status } from '../core/demo/rules';
import * as Rules from '../core/demo/rules';
import * as Round from '../core/play/round';
import { settleWin as settle, type WinData } from '../core/play/settlement';
import { Rng } from '../core/rng/rng';
import type { InterstitialResult } from '../platform/platformBase';
import { App } from '../services/app';
import { askCloudSignIn } from '../services/cloudAsk';
import { playMusic, resumeMusic, sfx } from '../services/audio';
import { adNow, today } from '../services/clock';
import { BANNER_GAP, bannerTop, hideBanner, loadBanner, showBanner } from '../ui/banner';
import * as fx from '../ui/fx';
import { tr } from '../ui/i18n';
import { at, button, evenLines, img, text } from '../ui/kit';
import { closeAllPopups, openPopup, popupCount, popupSink } from '../ui/popup';
import { PAUSE_H, giftPopup, lastAdAt, noteAd, offerAd, settingsPopup, skillName, spend, trackAd, watchAd } from '../ui/popups';
import { ui } from '../ui/shell';
import * as Honors from './honors';
import * as TestMode from '../devtools/testMode';
import type { GamePage } from './gameView';

export type { WinData };

const rng = new Rng(Date.now() >>> 0);

// ---------------------------------------------------------------- 开始

/** 从主页 / 选关开始一关 */
export function startLevel(level: number): void {
  ui.go('game', { level });
}

/** 难度调试页：电脑按参考解替玩家打一遍（能打完就证明这一关一定过得去）。不记成绩，打完回调试页；画面上不出字，结果写控制台 */
export function startDemo(level: number): void {
  ui.go('game', { level, demo: 'route' });
}

function demoDone(g: GamePage, msg: string): void {
  g.ended = true;
  closeAllPopups();
  // 画面上不出字（录屏、直播用），结果只写控制台
  console.info(`[演示] 第 ${g.arg.level} 关：${msg}`);
  ui.go('lab');
}

export function demoStuck(g: GamePage): void {
  demoDone(g, `演示第 ${g.demoStep} 步点不下去（参考解和局面对不上），截图告诉开发`);
}

export function onLevelStart(g: GamePage): void {
  playMusic();
  const s = App.save.data;
  if (g.arg.demo) return;
  // 横幅在后台拉好，打完、暂停时才有（没拉到那一次就不放，ui/banner.ts）
  loadBanner(g.arg.level);
  track(g, g.resumed ? 'level_resume' : 'level_start');
  if (App.flags.autoplay) {
    g.showIntro();
    return;
  }
  const lvl = g.arg.level;
  // 这一关要弹的说明（game_ui.json 的 tips：关卡号 → 文案键，逗号隔开）
  const tips: string[] = [];
  const extra = App.config.ui.tips[String(lvl)];
  if (extra) for (const key of extra.split(',')) tips.push(key);
  // 解锁关的新技能：不弹窗，等第一次能用上时压暗全屏强制教（checkTutorial）
  g.tutor = '';
  for (const id of Skills.ids(App.config.eco)) {
    if (Skills.unlockLevel(App.config.eco, id) === lvl && !PlayerData.tipSeen(s, `skill_${id}`)) g.tutor = id;
  }
  if (g.resumed) {
    // Closed on the lost board: the choice is still open
    if (g.s.status === Status.LOST) lose(g);
    return;
  }
  const show = (i: number) => {
    const key = tips[i];
    // 说明都看完了：难关、超难关出开局横幅
    if (key === undefined) return g.showIntro();
    if (PlayerData.tipSeen(s, key)) return show(i + 1);
    PlayerData.markTip(s, key);
    App.save.write();
    g.paused = true;
    tipPopup(key, () => {
      g.paused = false;
      show(i + 1);
    });
  };
  fx.delay(g.node, App.config.ui.tutorial.delay, () => show(0));
}

/** 一条说明：上面一张图（技能是技能图标，其它是 icon/tip_<键> 没有就用星星），下面一句话，「知道了」 */
function tipPopup(key: string, done: () => void): void {
  const isSkill = key.startsWith('skill_');
  const id = key.slice(6);
  const p = openPopup({ w: 600, h: 580, title: tr('MECH_TITLE'), onClose: done });
  const icon = img(p.body, isSkill ? `icon/skill_${id}` : 'icon/task_win', 190, 190, 'icon');
  at(icon, 0, 110);
  fx.breathe(icon, 0.06, 1.2);
  const msg = isSkill ? tr('UI_SKILL_TRY', skillName(id)) : tr(key);
  const l = evenLines(text(p.body, msg, 32, { width: 520 }), 520);
  at(l.node, 0, -72);
  const ok = button(p.body, { color: 'green', w: 340, h: 96, label: tr('GOT_IT'), onTap: () => p.close() });
  at(ok.node, 0, -202);
}

/** 新技能的强制教学：这一关第一次能用上它（有效果）时才开始 */
export function checkTutorial(g: GamePage): void {
  const id = g.tutor;
  if (!id || g.ended || g.paused || g.s.status !== Status.PLAYING || popupCount() > 0 || App.flags.autoplay || g.arg.demo) return;
  // The board is seen first: not while its pieces still come in or fly
  if (g.moving) return;
  if ((g.used[id] ?? 0) > 0) {
    g.tutor = '';
    return;
  }
  if (hasEffect(g, id)) return;
  const s = App.save.data;
  PlayerData.markTip(s, `skill_${id}`);
  App.save.write();
  g.startTutorial(id, () => useSkill(g, id, true));
}

// ---------------------------------------------------------------- 技能

/** 玩法：当前没有效果的技能不扣数量，返回提示的文案键；有效果返回 null */
export function hasEffect(g: GamePage, id: string): string | null {
  if (id === 'undo') return g.canUndo ? null : 'UI_UNDO_EMPTY';
  if (id === 'hint') return Rules.hint(g.s) >= 0 ? null : 'UI_HINT_EMPTY';
  if (id === 'shuffle') return g.s.left() >= 2 ? null : 'UI_SHUFFLE_EMPTY';
  return null;
}

/**
 * 点技能键：没解锁响错误音；没效果提示一句；次数用完提示；没库存弹购买；能用就扣、调规则。
 * tutorial：新技能的强制教学那一次，扣解锁时送的那一个、不占当天的免费次（Skills.useForTutorial）
 */
export function useSkill(g: GamePage, id: string, tutorial = false): void {
  if (g.ended || g.paused || g.s.status !== Status.PLAYING) return;
  const s = App.save.data;
  const eco = App.config.eco;
  const lvl = Math.max(s.level, g.arg.level);
  if (!Skills.isUnlocked(eco, id, lvl)) {
    sfx('error');
    return;
  }
  const none = hasEffect(g, id);
  if (none) {
    ui.toast(tr(none));
    return;
  }
  const used = g.used[id] ?? 0;
  const r = tutorial ? tutorialUse(g, id) : Skills.tryUse(s, eco, id, used, today(), g.arg.level, g.usedAll);
  if (!r.ok) {
    if (r.reason === 'limit') ui.toast(tr('UI_TOOL_LIMIT'));
    else if (r.reason === 'empty') buySkill(g, id);
    return;
  }
  g.used[id] = used + 1;
  // 用道具的成就（教学里送的那一次不算）
  if (!tutorial) Honors.toolUsed();
  g.refreshSkills();
  sfx(id);
  // 玩法：各技能的效果
  if (id === 'undo') {
    g.undo();
    g.refreshSkills();
  } else if (id === 'hint') g.showSkillHint();
  else if (id === 'shuffle') g.act(() => Rules.useShuffle(g.s, rng.nextU32()));
  // The board, the count and the attempt in one write
  g.keep(true);
}

function tutorialUse(g: GamePage, id: string): { ok: boolean; reason: string } {
  Skills.useForTutorial(App.save.data, App.config.eco, id, today(), g.arg.level, g.usedAll);
  return { ok: true, reason: '' };
}

/** 数量为 0：金币买，金币不够则看广告得 1 个（docs/01）；这一版没有广告时只有金币买，弹窗矮一截 */
function buySkill(g: GamePage, id: string): void {
  const eco = App.config.eco;
  // 看广告的那一行：这一版有广告、而且现在拉到了才有；拉不到整行不出现、弹窗矮一截
  const hasAds = offerAd('rv_tool');
  const dy = hasAds ? 0 : -55;
  const name = skillName(id);
  const p = openPopup({ w: 600, h: hasAds ? 560 : 450, title: tr('SKILL_BUY_TITLE', name), mascot: null });
  const icon = img(p.body, `icon/skill_${id}`, 180, 180, 'icon');
  at(icon, 0, 100 + dy);
  const price = Skills.price(eco, id);
  const buy = button(p.body, {
    color: 'green',
    w: 420,
    h: 100,
    icon: 'icon/coin',
    label: String(price),
    onTap: () => {
      const grant = () => {
        Skills.add(App.save.data, id);
        App.save.write();
        p.close();
        g.refreshSkills();
      };
      // 金币不够：看广告直接领 1 个（docs/01 第 7 节）
      if (!spend(price, { icon: `icon/skill_${id}`, placement: 'rv_tool', grant })) return;
      Skills.buy(App.save.data, eco, id);
      App.save.write();
      sfx('coin');
      p.close();
      g.refreshSkills();
    },
  });
  at(buy.node, 0, -60 + dy);
  if (!hasAds) return;
  const ad = button(p.body, {
    color: 'yellow',
    w: 420,
    h: 92,
    icon: 'kit/ic_video',
    label: tr('SKILL_AD'),
    onTap: async () => {
      if (!(await watchAd('rv_tool'))) return;
      Skills.add(App.save.data, id);
      App.save.write();
      p.close();
      g.refreshSkills();
    },
  });
  at(ad.node, 0, -170);
}

// ---------------------------------------------------------------- 暂停、离开

export function pause(g: GamePage): void {
  if (g.ended) return;
  g.paused = true;
  settingsPopup('pause', {
    onClose: () => {
      g.paused = false;
      g.afterRelayout = null;
      hideBanner();
    },
    onHome: () => {
      // 机器人代打：暂停 → 回主页就停
      App.flags.autoplay = false;
      leave(g);
      ui.go(g.arg.demo ? 'lab' : 'home');
    },
    onRetry: () => {
      endRun(g, 'quit');
      restart(g);
    },
  });
  // 暂停弹窗底下放横幅（docs/01 第 7 节；前几关不出）。没拉到、会挨着弹窗的不放. After a window change the room is another one
  const banner = (): void => {
    const top = bannerTop(g.arg.level);
    if (top !== null && top + BANNER_GAP <= -PAUSE_H / 2 - popupSink()) showBanner('bn_result', 1);
    else hideBanner();
  };
  banner();
  g.afterRelayout = banner;
}

/** Home: the level stays in the save as it stands, Play on home goes on with it */
function leave(g: GamePage): void {
  if (g.arg.demo) return;
  g.keep();
  endRun(g, 'quit');
  App.save.write();
}

/** Again from the start: a level with moves made in it counts as a failed try (GamePage.start) */
function restart(g: GamePage): void {
  if (g.arg.demo) startDemo(g.arg.level);
  else ui.go('game', { level: g.arg.level, restart: true });
}

/**
 * 一局的统计（Firebase Analytics 推荐的 level_start、level_end，docs/05 第 7 节）：level_name 是关卡号；
 * coins 是这时手里的金币。level_resume：接着打上次没打完的。演示、机器人代打、测试模式不记
 */
function track(g: GamePage, event: string, params: Record<string, string | number | boolean> = {}): void {
  if (g.arg.demo || App.flags.autoplay || TestMode.isOn()) return;
  const { level } = g.arg;
  App.platform.track(event, { level_name: String(level), level, replay: g.replay, coins: App.save.data.coins, ...params });
}

/** 一局结束（过关、失败、离开）都要做的：最高连击记进存档、统计 */
function endRun(g: GamePage, result: 'win' | 'lose' | 'quit'): void {
  const s = App.save.data;
  s.bestCombo = Math.max(s.bestCombo, g.combo.best);
  // 一局只记一次
  if (g.tallied) return;
  g.tallied = true;
  // seconds：这局玩了几秒（局内时钟）。过关奖励还没发，coins 是发之前的
  track(g, 'level_end', { success: result === 'win', result, moved: g.moved, seconds: Math.round(g.clock) });
}

// ---------------------------------------------------------------- 失败、复活

/** 玩法：失败原因 → 失败页、复活页的文案 */
const LOSE_KEY: Record<number, string> = {
  [LoseReason.TRAY_FULL]: 'UI_LOSE_TRAY',
  [LoseReason.CLOCK]: 'UI_LOSE_TIMEOUT',
};
const REVIVE_KEY: Record<number, string> = {
  [LoseReason.TRAY_FULL]: 'REVIVE_TRAY',
  [LoseReason.CLOCK]: 'REVIVE_CLOCK',
};

export function lose(g: GamePage): void {
  if (g.s.status !== Status.LOST) return;
  if (g.arg.demo) {
    demoDone(g, `电脑按参考解没过（第 ${g.demoStep} 步），不该发生，截图告诉开发`);
    return;
  }
  sfx('lose');
  if (App.flags.autoplay) {
    autoRetry(g);
    return;
  }
  // 每关一次复活（看广告）；没有广告直接失败
  if (!g.s.revived && offerAd('rv_revive')) revivePopup(g);
  else failPopup(g);
}

/**
 * 复活：按失败原因写效果，每关一次，看广告。弹窗只放用得上的按钮（docs/09 第 9 节）：一个「看广告复活」，
 * 不想复活点右上角的叉，接着是失败窗
 */
function revivePopup(g: GamePage): void {
  g.paused = true;
  const reason = g.s.loseReason;
  const p = openPopup({ w: 600, h: 480, title: tr('REVIVE_TITLE'), mascot: null, onX: () => failPopup(g) });
  const orb = img(p.body, 'kit/orb', 220, 220, 'orb');
  at(orb, 0, 108);
  const hero = img(orb, 'icon/heart', 132, 132, 'hero');
  fx.bob(hero, 8, 1.6);
  const line = evenLines(text(p.body, tr(REVIVE_KEY[reason] ?? 'H_REVIVE_LINE'), 34, { width: 520 }), 520);
  at(line.node, 0, -48);
  // 只复活一次：窗收起的那一小会儿里再点一下，不再放一次广告、不再多记一样道具
  let done = false;
  const ad = button(p.body, {
    color: 'yellow',
    w: 420,
    h: 104,
    icon: 'kit/ic_video',
    label: tr('H_REVIVE_AD'),
    onTap: async () => {
      if (done || !(await watchAd('rv_revive')) || done) return;
      done = true;
      p.close();
      g.paused = false;
      Rules.revive(g.s);
      g.resync();
    },
  });
  at(ad.node, 0, -160);
}

/** 失败：原因、重试 / 回主页 */
function failPopup(g: GamePage): void {
  g.ended = true;
  g.paused = true;
  endRun(g, 'lose');
  const s = App.save.data;
  const eco = App.config.eco;
  Meta.failProgress(s, eco, g.arg.level);
  Round.clear(s);
  App.save.write();
  const p = openPopup({ w: 640, h: 640, title: tr('UI_LOSE'), noClose: true });
  const sad = img(p.body, 'icon/heart', 200, 200, 'sad');
  (sad.getComponent(Sprite) as Sprite).grayscale = true;
  at(sad, 0, 170);
  sad.angle = -8;
  fx.bob(sad, 6, 2);
  const why = text(p.body, tr(LOSE_KEY[g.s.loseReason] ?? 'UI_LOSE'), 40);
  at(why.node, 0, 20);
  const retry = button(p.body, {
    color: 'green',
    w: 480,
    h: 112,
    fontSize: 44,
    label: tr('H_RETRY'),
    onTap: () => {
      p.close();
      restart(g);
    },
  });
  at(retry.node, 0, -118);
  const home = button(p.body, {
    color: 'cream',
    w: 440,
    h: 92,
    fontSize: 36,
    label: tr('H_TO_HOME'),
    onTap: () => {
      p.close();
      ui.go('home');
    },
  });
  at(home.node, 0, -232);
}

// ---------------------------------------------------------------- 过关

/**
 * 过关分两步：最后一步一落定就结算、写存档，欢呼演完才换页（调返回的函数）。
 * 结算放在动画后面的话，欢呼那一两秒里划掉游戏，这一关白打
 */
export function settleWin(g: GamePage): () => void {
  if (g.arg.demo) return () => demoDone(g, g.arg.demo === 'route' ? `电脑按路线过了：${g.demoStep} 步，没用道具` : `正常打法这局过了（${g.demoStep} 步）`);
  endRun(g, 'win');
  const run = g.run;
  const paid = (): WinData | null => {
    if (!run) return null;
    // What the settlement pays for lies in the attempt
    run.status = 'won';
    run.combo = g.combo.save();
    // The stars count boosters as mistakes here (economy.json `stars`, off by default); a game passes its own
    return settle(App.save.data, App.config.eco, g.lv, run, today(), g.usedAll);
  };
  const data = paid();
  if (!data) {
    // Can't be: every level that is no demo has its attempt. But if it is, the player must not be stuck on an empty board
    App.trackError('settle', new Error('no open attempt'));
    return () => ui.go('home');
  }
  const { result } = data;
  // 排行榜、成就（game/honors.ts，docs/01 第 4.14 节）：released 是这一局的主计数（示例玩法是消了几个；不给金币的重玩传 0），
  // mistakes 是这一局的失误（示例玩法把用了几次道具当失误，「一次没失误就过关」= 没用道具过关；换玩法时传自己的，Animal Out 是撞了几次）
  Honors.afterWin({
    level: g.arg.level,
    released: result.replay ? 0 : g.cleared,
    mistakes: Object.values(g.used).reduce((a, b) => a + b, 0),
    combo: g.combo.best,
  });
  App.save.write();
  App.reportMaxLevel();
  return () => {
    closeAllPopups();
    ui.go('result', data);
  };
}

/** 正在离开的那一页结算（等插屏的时候）：再点「下一关」「回主页」、按返回键都不再走第二遍 */
let leaving: WinData | null = null;

const appEvent = (type: string) => (fn: () => void): (() => void) => {
  game.on(type, fn);
  return () => game.off(type, fn);
};
/** The engine's timer and background / foreground events for the moment before an interstitial (core/leadIn.ts) */
const leadHost: LeadHost = {
  timer: (seconds, fn) => {
    const t = setTimeout(fn, seconds * 1000);
    return () => clearTimeout(t);
  },
  onHide: appEvent(Game.EVENT_HIDE),
  onShow: appEvent(Game.EVENT_SHOW),
};

/** 弹插屏。没有拉好的马上往下走，不出遮罩干等（顺手催一次，下一次用）；late：等太久先往下走了，后来才知道播出来了 */
async function playInterstitial(late: () => void): Promise<InterstitialResult> {
  if (!App.platform.interstitialReady()) return App.platform.showInterstitial('int_level_end', late);
  // It looks like the usual change of page (owner 2026-12-23: no spinner): the result fades out, taps are locked, the ad comes
  const lead = App.config.ads.interstitial.leadSeconds ?? 0.6;
  ui.busy(true, false, 0);
  ui.fadePage(true, lead);
  try {
    // Never put the ad under a finger that is still tapping "Next": that click is an accident, and Google counts it
    // The player who leaves meanwhile gets no ad, and the next level (with its music) waits until they are back
    if (!(await leadIn(lead, leadHost))) return 'none';
    const shown = await App.platform.showInterstitial('int_level_end', late);
    resumeMusic();
    return shown;
  } catch (e) {
    // 广告出错按没播处理，照常往下走（不能卡在结算页）
    console.warn('插屏出错', e);
    return 'failed';
  } finally {
    ui.busy(false);
  }
}

/**
 * 结算页关掉时：按插屏频控弹插屏（docs/01）。
 * 「下一关」接着刚打的那一关往后走（重玩旧关时不跳回最高进度，docs/01）。
 */
export async function afterResult(d: WinData, next: boolean, told = false): Promise<void> {
  if (leaving === d) return;
  const s = App.save.data;
  // 道具礼包（第一次过了礼包关）：先弹出来说清楚，关掉再往下走（docs/01）
  const gift = d.result.gift;
  if (gift && gift.length > 0) {
    d.result.gift = undefined;
    giftPopup(gift, App.config.eco.skills.gift?.count ?? 1, () => void afterResult(d, next, true));
    return;
  }
  // 这一次走完之前不再走第二遍：原来等插屏时连点两个键，两次都会跳转，广告关掉后又被带去先点的那页
  leaving = d;
  try {
    // 真播出来了才记频控（没拉到广告不算一次）
    // Only on "Next", never on Home (owner 2026-12-11); every other level via ads.json minLevelsBetween
    // (not after a level played again, nor after the booster pack (`told`) or the rating card came up on this very page: one interruption is enough)
    if (next && !told && reviewed !== d && !d.result.replay && Meta.shouldShowInterstitial(s, App.config.ads, d.level, adNow(s.ads))) {
      const mark = () => {
        // 等太久才知道播出来的：这会儿换了存档（试玩回主页、云存档换上）就不记了
        if (App.save.data !== s) return;
        Meta.markInterstitial(s, d.level, adNow());
        noteAd();
        App.save.write();
      };
      const result = await playInterstitial(mark);
      // 到了该弹的时候记一笔：播出来了 shown / 没有拉好的 none / 有拉好的但没播成 failed / 等太久先往下走了 timeout。
      // 这是「机会」，不是向 SDK 发的请求数，算填充率要用广告后台的请求数（docs/05 第 7 节）
      trackAd('ad_interstitial', { level_name: String(d.level), shown: result === 'shown', result });
      if (result === 'shown') mark();
    }
    if (next) startLevel(Math.min(d.level + 1, Math.max(s.level, App.flags.boost ? App.config.levelCount : 0)));
    else ui.go('home');
  } finally {
    // 没离开结算页：放开，还能再点「下一关」「回主页」
    if (ui.currentName === 'result') {
      leaving = null;
      ui.fadePage(false);
    }
  }
}

// ---------------------------------------------------------------- asked on the result page

/** The win whose page is asking for the cloud sign-in (no answer yet) */
let asking: WinData | null = null;
/** The win whose page asked for the rating card */
let reviewed: WinData | null = null;

/** The result page stands and nothing lies over it; robot play, tried levels and the playtest are never asked anything */
function calm(d: WinData): boolean {
  return ui.currentName === 'result' && leaving !== d && popupCount() === 0 && !App.flags.autoplay && !App.flags.boost && !App.save.inSandbox && !TestMode.isOn();
}

/**
 * Android: once in a player's life, after a won level, the Play Games sign-in for the cloud save (services/cloudAsk.ts). Signed in, native
 * code reads the cloud copy; a further one is taken on home
 */
export function askCloud(d: WinData): void {
  if (!App.platform.hasCapability('cloud_signin') || !calm(d)) return;
  asking = d;
  askCloudSignIn(App.platform, d.level, App.config.ui.cloudAsk.afterLevel)
    .then((r) => {
      if (r) App.track('cloud_signin', { level_name: String(d.level), result: r });
    })
    .catch((e: unknown) => console.warn('The cloud sign-in could not be asked', e))
    .finally(() => {
      if (asking === d) asking = null;
    });
}

/** The store's own rating card, seldom (rules: core/meta/review.ts, ads.json `review`). No question before it, no reward for it */
export function askReview(d: WinData): void {
  if (!App.platform.hasCapability('review') || !calm(d) || asking === d) return;
  const save = App.save.data;
  const now = adNow(save.ads);
  if (Review.check(save, App.config.ads.review, { level: d.level, launchDay: App.launchDay, now, lastAd: lastAdAt() }) !== '') return;
  const n = Review.mark(save, now);
  App.save.write();
  reviewed = d;
  App.track('review_prompt', { ask_index: String(n), level_name: String(d.level) });
  App.platform.requestReview();
}

// ---------------------------------------------------------------- 机器人代打（调试，./run.sh auto）

/** 代打打到第几关为止 */
function autoLast(): number {
  const to = App.flags.autoTo;
  return to > 0 ? Math.min(to, App.config.levelCount) : App.config.levelCount;
}

/** 代打进第 level 关：换关的间隙不弹东西 */
function autoStart(level: number): void {
  closeAllPopups();
  ui.go('game', { level });
}

/** The robot waits before taking the same Next path as a player or returning Home. */
export function autoNext(d: WinData, current: () => boolean): void {
  if (!App.flags.autoplay || !current()) return;
  fx.delay(ui.fx, 1.6, () => {
    // A new visit to the same page must not inherit the previous visit's action.
    if (!App.flags.autoplay || !current() || ui.pageName !== 'result') return;
    if (d.level >= autoLast()) {
      App.flags.autoplay = false;
      ui.go('home');
      return;
    }
    void afterResult(d, true);
  });
}

/** 代打输了：不弹复活和失败窗，记一次失败后重打这一关 */
function autoRetry(g: GamePage): void {
  g.ended = true;
  g.paused = true;
  endRun(g, 'lose');
  Meta.failProgress(App.save.data, App.config.eco, g.arg.level);
  Round.clear(App.save.data);
  App.save.write();
  const level = g.arg.level;
  fx.delay(g.node, 1.2, () => autoStart(level));
}

export function nudge(n: Node): void {
  tween(n).to(0.1, { scale: new Vec3(1.1, 1.1, 1) }).to(0.1, { scale: new Vec3(1, 1, 1) }).start();
}
