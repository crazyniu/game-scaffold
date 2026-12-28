// 局内页面（底座，换玩法时只改标了「玩法」的几处，见 docs/02）。
// Layout (docs/09 section 8): top row (coins, +N, level number or clock, Settings), under it the combo strip and the counters -> board (as
// large as possible) -> tray -> booster bar.
// 逻辑在 core 里立即结算，这里按事件播表现（动画不挡操作）。连击的「满屏」：四边光框、放射光、往上冒的光点、升档夸奖、过关庆祝。
import { Color, Label, Node, Sprite, Tween, UITransform, Vec3, director, game, tween } from 'cc';
import { boosterRow, levelTop, type Room } from '../core/meta/uiLayout';
import { Combo } from '../core/meta/combo';
import * as Skills from '../core/meta/skills';
import * as Meta from '../core/meta/meta';
import * as Chapters from '../core/meta/chapters';
import type { DemoLevel } from '../core/demo/level';
import * as Rules from '../core/demo/rules';
import { GameState, Status } from '../core/demo/rules';
import * as Snapshot from '../core/demo/snapshot';
import * as Round from '../core/play/round';
import type { GameEvent } from '../core/demo/rules';
import { levelMayRelayout } from '../core/relayout';
import { App } from '../services/app';
import { pendingRun } from '../services/run';
import { buzz, sfx } from '../services/audio';
import * as fx from '../ui/fx';
import { tr } from '../ui/i18n';
import { coinPill, settingsKey } from '../ui/keys';
import { BoosterKey, boosterKey, ComboChip, outlined, plusChip, type PlusChip } from '../ui/parts';
import { at, blockInput, box, Capsule, capsule, COLOR, evenLines, fit, fmtCoins, fxImg, img, INK, lazyImg, opacity, recycleFx, setSlice, size, sizeOf, slice, text, tint } from '../ui/kit';
import { Screen } from '../ui/screen';
import { gameFrames, loadFrames } from '../ui/res';
import { WIN_FRAMES } from './winTitle';
import { popupCount } from '../ui/popup';
import { skillName } from '../ui/popups';
import { Page, ui } from '../ui/shell';
import { Board } from './board';
import * as Flow from './flow';
import { labTray } from './labHooks';
import { kindBanner, kindTag, levelKind } from './levelKind';

export interface GameArg {
  level: number;
  /** 难度调试页的演示：电脑按参考解替玩家点，不记成绩 */
  demo?: 'route';
  /** Start anew, although the save may hold this level unfinished */
  restart?: boolean;
}

/** 连击四档的颜色（蓝、金、红、紫） */
const COMBO_COLORS = [new Color(110, 215, 255), new Color(255, 214, 64), new Color(255, 110, 80), new Color(214, 130, 255)];
/** 升档夸奖词的字色 */
const PRAISE_FILL = [new Color(150, 240, 255), new Color(255, 222, 70), new Color(255, 150, 120), new Color(235, 170, 255)];
/** 连击「满屏」的强度，按档位：四边光框亮度、放射光亮度和转一圈的秒数、每秒冒几个光点 */
const FEVER = [
  { frame: 150, rays: 60, turn: 16, rise: 6 },
  { frame: 180, rays: 85, turn: 11, rise: 10 },
  { frame: 210, rays: 110, turn: 8, rise: 14 },
  { frame: 240, rays: 135, turn: 5.5, rise: 18 },
];
/** The level's name in the top row */
const TITLE = 46;
const TITLE_LEAST = 24;
/** 暂存格的高 */
const SLOT_H = 96;
/** 一次推进最多算多少秒（切到后台、读图卡住的那一下不全补上） */
const MAX_TICK = 0.25;

function mmss(sec: number): string {
  const t = Math.max(0, Math.ceil(sec));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

/** The engine's time in seconds; animations run on it, also under a popup */
function seconds(): number {
  return director.getTotalTime() / 1000;
}

/** Middle of something w wide: the middle of the screen, or as near to it as the room from..to allows */
function midIn(room: Room, w: number): number {
  return Math.min(room.to - w / 2, Math.max(0, room.from + w / 2));
}

export class GamePage extends Page {
  // ---- 一局的状态
  lv!: DemoLevel;
  s!: GameState;
  arg!: GameArg;
  combo = new Combo();
  /** The attempt as it lies in the save (core/play/round.ts); the fields below are written into it by keep() */
  run: Round.Round | null = null;
  /** This attempt was begun earlier and goes on */
  resumed = false;
  /** 局内时钟（秒），连击窗口用 */
  clock = 0;
  moved = false;
  /** 这一局的 level_end 记过了没有（Flow.endRun） */
  tallied = false;
  /** 重打已经过了的主线关（演示不算） */
  replay = false;
  ended = false;
  paused = false;
  /** 本关各技能用了几次 */
  used: Record<string, number> = {};
  /** 这一关要强制教的新技能（解锁关第一次能用上时压暗全屏只让点它）；"" = 没有 */
  tutor = '';
  demoStep = 0;
  /** 玩法：图案号 → 图（game_ui.json 的 pieces，换玩法时换成自己的图） */
  private frames: string[] = [];
  private undoSnap: GameState | null = null;

  // ---- 画面
  private bg!: Node;
  /** 场景和玩法之间的一层：连击时的放射光、往上冒的光点 */
  private under!: Node;
  private stage!: Node;
  private fly!: Node;
  private board!: Board;
  private coins!: Capsule;
  private plus!: PlusChip;
  /** "Level N"; null on a timed level, where the clock stands in its place */
  private title: Label | null = null;
  private strip!: ComboChip;
  private progress!: Capsule;
  private clockCap: Capsule | null = null;
  private clockSecond = -1;
  private clockWarn = false;
  private trayY = 0;
  private traySlots: Node[] = [];
  /** 块号 → 暂存槽里那块的节点 */
  private trayNodes = new Map<number, Node>();
  private boosters = new Map<string, { key: BoosterKey; locked: boolean }>();
  private frame!: Node;
  private frameHi = 0;
  private feverRays!: Node;
  private comboTier = -1;
  private comboColor = COLOR.white;
  private riseT = 0;
  private praiseNode: Node | null = null;
  private hintNode: Node | null = null;
  private tutorNode: Node | null = null;
  private kindTagNode: Node | null = null;
  private kindBannerNode: Node | null = null;
  private pointedNode: Node | null = null;
  private nudged = new Set<string>();
  private idle = 0;
  private autoT = 0;
  /** 机器人代打下一步前还要停几秒（随机，humanPause） */
  private autoWait = 1;
  private fieldTop = 0;
  private fieldBottom = 0;
  private total = 0;
  /** When everything now flying or vanishing has landed, in the engine's time: it goes on under a popup, the level's clock does not */
  private settleAt = 0;
  override readonly relayoutUnderPopups = true;
  /** What an open popup does again after a window change (pause: its banner) */
  afterRelayout: (() => void) | null = null;

  get usedAll(): number {
    return Object.values(this.used).reduce((a, b) => a + b, 0);
  }

  get canUndo(): boolean {
    return this.undoSnap !== null;
  }

  /** 这一局的主计数：消掉了几组（排行榜、成就用，game/honors.ts） */
  get cleared(): number {
    return this.s ? this.s.cleared : 0;
  }

  skillFree(id: string): boolean {
    const eco = App.config.eco;
    return Skills.levelFree(eco, this.arg.level, this.usedAll) || Skills.freeAvailable(App.save.data, id, eco);
  }

  build(root: Node): void {
    this.bg = box('bg', root, Screen.W, Screen.H);
    this.under = box('under', root, Screen.W, Screen.H);
    this.stage = box('stage', root, Screen.W, Screen.H);
    this.fly = box('fly', root, Screen.W, Screen.H);
    // 每帧推进：倒计时、连击窗口、提示、代打。一秒大约 30 次，帧率更低的手机每帧一次
    const ticker = box('ticker', root);
    tween(ticker)
      .repeatForever(tween(ticker).delay(1 / 30).call(() => this.tick()))
      .start();
  }

  /** 上一次推进的时刻（毫秒）；0 = 这一局还没推进过 */
  private lastTick = 0;

  /**
   * 隔了多久按真实时间算：每次固定算 1/30 秒的话，跑不到 30 帧的手机上连击窗口、限时、对局耗时都变长
   * （24 帧的手机 10 秒只算 8 秒）。切到后台、读图卡了一下的，最多算 MAX_TICK 秒，不一次补扣；
   * 暂停、弹窗开着的时候 update 自己不走，这里照样记时刻，所以那段时间不算
   */
  private tick(): void {
    const t = game.totalTime;
    const dt = this.lastTick > 0 ? Math.min(MAX_TICK, (t - this.lastTick) / 1000) : 1 / 30;
    this.lastTick = t;
    this.update(dt);
  }

  override show(arg?: unknown): void {
    this.arg = arg as GameArg;
    this.opening = this.start();
  }

  private opening: Promise<void> = Promise.resolve();

  /** The level stands on the screen, or could not be read and home is open instead */
  override ready(): Promise<void> {
    return this.opening;
  }

  override back(): boolean {
    Flow.pause(this);
    return false;
  }

  /** 第几次开局：读关卡要等，等的时候又开了一局（或者离开了），读完先对一下是不是还是这一局 */
  private loadGen = 0;

  /** This page is the open one. Not enough to ask for the name: home takes pages down, and the next level is played on a new one */
  private get stands(): boolean {
    return ui.currentName === 'game' && this.node.isValid;
  }

  private async start(): Promise<void> {
    const gen = ++this.loadGen;
    // No shade over the loading page: a new player's first level is read under it, and the page went dark for a moment
    ui.busy(true, false, ui.covered ? 0 : undefined);
    this.ended = true;
    this.under.destroyAllChildren();
    this.stage.destroyAllChildren();
    this.fly.destroyAllChildren();
    const { config, save } = App;
    const id = this.arg.level;
    const file = Meta.levelFile(id, config.levelCount);
    const old = this.arg.demo || !this.arg.restart ? null : pendingRun();
    if (old && old.level === id) {
      // Started again in the middle: a level with moves made in it is a failed try, so an easier one can come
      if (old.moved) Meta.failProgress(save.data, config.eco, id);
      Round.clear(save.data);
    }
    const ease = this.arg.demo ? 0 : Meta.easeFor(save.data, config.eco, id);
    try {
      // 玩法：读关卡。读不下来就提示、回主页。
      // 读到的先放在局部变量里：等的时候又开了一局的话，旧的那次什么都不能写到页面上
      if (App.flags.fail === 'level') {
        App.flags = { ...App.flags, fail: '' };
        throw new Error('fail=level');
      }
      const lv = await config.loadLevel(file, ease, this.arg.demo ? 0 : labTray());
      const frames = config.ui.pieces.slice(0, lv.kinds);
      await loadFrames([...frames, ...gameFrames()]).catch(() => loadFrames(frames));
      if (gen !== this.loadGen) return;
      // result page pictures load in the background now, so the win doesn't wait for them
      void loadFrames([...WIN_FRAMES]).catch(() => undefined);
      this.lv = lv;
      this.frames = frames;
    } catch (e) {
      console.warn('关卡读不出来', e);
      App.trackError('level', e);
      // 已经换成了别的一局（遮罩归它管）：这次的失败不用管
      if (gen !== this.loadGen) return;
      ui.busy(false);
      if (!this.stands) return;
      ui.toast(tr('BOOT_FAIL'));
      ui.go('home');
      return;
    }
    ui.busy(false);
    // Left while it was read (back key, another page)
    if (!this.stands) return;
    if (this.arg.demo) this.run = null;
    this.resumed = false;
    this.s = (this.arg.demo ? null : this.openRun()) ?? GameState.fromLevel(this.lv);
    if (this.arg.demo) this.s.clock = Infinity;
    const run = this.run;
    this.combo = Combo.load(run?.combo ?? {});
    this.comboTier = -1;
    this.clock = run?.clock ?? 0;
    this.settleAt = 0;
    this.moved = run?.moved ?? false;
    this.tallied = false;
    this.replay = !this.arg.demo && id < save.data.level;
    this.ended = false;
    this.paused = false;
    this.used = run?.used ?? {};
    this.undoSnap = null;
    this.keep();
    this.demoStep = 0;
    this.autoT = 0;
    this.autoWait = 1;
    this.idle = 0;
    this.total = this.lv.tiles.length;
    const covered = ui.covered;
    if (covered) {
      // First start: the level is built under the loading page (pictures, letters, everything the first drawing costs), and begins when that fades
      this.layout(false);
      this.paused = true;
      void covered.then(() => {
        if (gen !== this.loadGen || !this.stands) return;
        this.paused = false;
        this.begin();
      });
      return;
    }
    this.begin();
  }

  /**
   * The attempt this level is played in: the unfinished one of the save when it is this very level, else a new one. Returns the board as it
   * was left, null = as the level begins. Another level that was unfinished ends here; with moves made in it, it is a failed try
   */
  private openRun(): GameState | null {
    const save = App.save.data;
    const { level } = this.arg;
    const old = pendingRun();
    if (old && old.level === level) {
      const board = Round.fits(old, this.lv) ? Snapshot.open(this.lv, old.board) : null;
      if (board) {
        this.run = old;
        this.resumed = true;
        return board;
      }
      Round.giveUp(save, old);
    } else if (old?.moved) Meta.failProgress(save, App.config.eco, old.level);
    this.run = Round.begin(level, this.lv, `${Date.now().toString(36)}-${this.loadGen}`);
    save.round = this.run;
    save.playing = level;
    return null;
  }

  /**
   * Writes the attempt as it stands now: after every move to this device only, so a kill loses nothing; paid = coins or boosters changed
   * too, then the cloud gets the save as well
   */
  keep(paid = false): void {
    const r = this.run;
    if (!r || App.save.data.round !== r || this.s.status === Status.WON) return;
    r.used = this.used;
    r.combo = this.combo.save();
    r.clock = Math.round(this.clock * 10) / 10;
    r.moved = this.moved;
    r.board = Snapshot.keep(this.s);
    App.save.write(!paid);
  }

  override hidden(): void {
    if (this.s && !this.ended) this.keep();
  }

  /** The pieces come in, the level starts */
  private begin(): void {
    this.layout(!this.resumed);
    Flow.onLevelStart(this);
  }

  // ---------------------------------------------------------------- 版式

  /** Pieces come in, fly or vanish */
  get moving(): boolean {
    return seconds() < this.settleAt;
  }

  /** The window changed: can the level be drawn again now (core/relayout.ts) */
  override canRelayout(): boolean {
    if (!this.s) return false;
    const { status } = this.s;
    return levelMayRelayout({
      status: status === Status.PLAYING ? 'playing' : status === Status.LOST ? 'lost' : 'won',
      covered: popupCount() > 0,
      moving: this.moving,
      ended: this.ended,
      paused: this.paused,
      showing: !!this.tutorNode || !!this.kindBannerNode,
    });
  }

  /** 窗口变了（折叠屏开合、分屏、电脑上拉窗口）：按现在的局面重画，这一局照旧，能撤销的那一步也留着（连击当场断）。Popups open over it stay as they are */
  override relayout(): boolean {
    for (const n of [this.bg, this.under, this.stage, this.fly]) size(n, Screen.W, Screen.H);
    this.combo.miss();
    this.setFever(-1, COLOR.white);
    this.layout(false);
    this.afterRelayout?.();
    return true;
  }

  /** 整个重画（开局、撤销、复活、窗口变了）；intro = 开局的进场动画 */
  private layout(intro: boolean): void {
    this.bg.destroyAllChildren();
    this.under.destroyAllChildren();
    this.stage.destroyAllChildren();
    this.fly.destroyAllChildren();
    this.trayNodes.clear();
    this.traySlots = [];
    this.boosters.clear();
    this.nudged.clear();
    this.pointedNode = null;
    this.hintNode = null;
    this.tutorNode = null;
    this.praiseNode = null;
    this.kindBannerNode = null;
    const eco = App.config.eco;
    // Background: the picture of the level's chapter, the same one its card shows in the level select (docs/09 §7);
    // no chapters configured: the home background
    const ch = Chapters.list(eco).length ? `bg/chapter_${Chapters.pictureOf(Chapters.forLevel(eco, this.arg.level), App.config.ui.chapterPictures)}` : 'bg/home';
    const bgH = Math.max(Screen.H, Screen.W * 1.5);
    lazyImg(this.bg, ch, (bgH * 1024) / 1536, bgH);

    // ---- Top, the same in every game (uiLayout.levelTop, docs/09 section 8): coins and Settings exactly as on home, the combo strip under
    // the coins, the +N chip beside them, the level's number (timed levels: the clock) in the exact middle, counters under it
    settingsKey(this.stage, () => Flow.pause(this));
    const under = box('under', this.stage);
    this.coins = coinPill(this.stage, fmtCoins(App.save.data.coins));
    const top = levelTop(App.config.layout, Screen, sizeOf(this.coins.node).w);
    this.strip = new ComboChip(under, top.combo, top.top.y, eco.combo.tiers.length, tr('UI_COMBO_WORD'));
    this.plus = plusChip(this.stage);
    const timed = this.s.clock !== Infinity;
    this.clockCap = null;
    this.title = null;
    this.clockSecond = -1;
    this.clockWarn = false;
    if (timed) {
      this.clockSecond = Math.ceil(this.s.clock);
      const h = App.config.layout.coins.h;
      // As wide as its longest form, no wider: a "+12" beside 9999 coins just clears it
      this.clockCap = capsule(this.stage, 0, h, null, mmss(this.s.clock), 34, 'skin/f_hud', this.s.clock < 600 ? '0:00' : '00:00');
      at(this.clockCap.node, 0, top.name.y);
    } else {
      this.title = outlined(this.stage, tr('UI_LEVEL', this.arg.level), TITLE, top.name.to - top.name.from, 'center', TITLE_LEAST);
      at(this.title.node, 0, top.name.y);
    }
    this.plus.set(this.combo.coins);
    this.fitTop();
    this.counters(top.goals);

    // ---- Booster bar at the bottom, the same in every game (ui/parts.ts boosterKey, docs/09 section 6)
    const ids = Skills.ids(eco);
    const places = boosterRow(App.config.layout, Screen, ids.length);
    ids.forEach((id, i) => {
      const at0 = places[i];
      const key = boosterKey(this.stage, `icon/skill_${id}`, skillName(id), at0.w, () => Flow.useSkill(this, id), id);
      at(key.node, at0.x, at0.y);
      this.boosters.set(id, { key, locked: false });
    });
    const barTop = places.length ? places[0].y + places[0].h / 2 : Screen.bottom;

    // ---- 暂存槽：技能栏上面
    this.trayY = barTop + 18 + SLOT_H / 2;
    const cap = this.s.trayCap;
    const sw = this.slotW();
    for (let i = 0; i < cap; i++) {
      const sl = slice(this.stage, 'kit/slot', sw, SLOT_H, `slot${i}`);
      at(sl, this.slotX(i), this.trayY);
      this.traySlots.push(sl);
    }

    // 连击光框（四边柔光）和放射光（垫在玩法后面）
    this.frame = box('frame', this.under, Screen.W, Screen.H);
    for (const sx of [-1, 1]) at(img(this.frame, 'kit/fx_glow', 300, Screen.H * 1.2, 'side'), (sx * Screen.W) / 2, 0);
    for (const sy of [-1, 1]) at(img(this.frame, 'kit/fx_glow', Screen.W * 1.2, 280, 'cap'), 0, (sy * Screen.H) / 2);
    opacity(this.frame).opacity = 0;
    const raysS = Math.hypot(Screen.W, Screen.H) * 1.15;
    this.feverRays = img(this.under, 'kit/fx_rays', raysS, raysS, 'rays');
    opacity(this.feverRays).opacity = 0;

    // ---- 场地：顶栏和暂存槽之间的全部高度（玩法）
    this.fieldTop = top.board;
    this.fieldBottom = this.trayY + SLOT_H / 2 + 20;
    const fh = this.fieldTop - this.fieldBottom;
    at(this.feverRays, 0, (this.fieldTop + this.fieldBottom) / 2);
    const holder = box('fieldHolder', this.stage, Screen.W, fh);
    at(holder, 0, (this.fieldTop + this.fieldBottom) / 2);
    this.board = new Board(holder, Screen.innerW - 24, fh, this.lv, this.frames, (i) => this.tapTile(i));
    this.settleAt = seconds() + this.board.build(this.s, intro);
    // 暂存槽里已经有的块（撤销、复活后重画）
    for (const t of this.s.tray) this.trayNodes.set(t, this.trayTile(t));
    this.layoutTray(0, -1, true);
    this.refreshHud();
    this.refreshSkills();
  }

  /** Pill and "+N" are as wide as their numbers: after a new one the chip moves along and the level's number keeps what is free in the middle */
  private fitTop(): void {
    const top = levelTop(App.config.layout, Screen, sizeOf(this.coins.node).w, this.plus.width());
    this.plus.place(top.plus);
    if (this.title) fit(this.title, top.name.to - top.name.from, TITLE * 2, TITLE_LEAST * 2);
  }

  private slotW(): number {
    return Math.min(96, (Screen.innerW - 40) / this.s.trayCap - 8);
  }

  private slotX(i: number): number {
    const cap = this.s.trayCap;
    const step = Math.min(104, (Screen.innerW - 40) / cap);
    return -((cap - 1) * step) / 2 + i * step;
  }

  /** 暂存槽里的一块（玩法：长得和场上的块一样） */
  private trayTile(t: number): Node {
    const S = this.slotW() - 6;
    const n = slice(this.fly, 'kit/panel_glass', S, S, `tray${t}`);
    img(n, this.frames[this.s.tiles[t].kind] ?? 'icon/gift', S * 0.74, S * 0.74, 'art');
    at(n, 0, this.trayY);
    return n;
  }

  /** 暂存槽里的块排到各自的格子上（skip = 正在飞进来的那块，它自己飞；instant = 重画时直接摆好） */
  private layoutTray(delay: number, skip = -1, instant = false): void {
    this.s.tray.forEach((t, i) => {
      if (t === skip) return;
      const n = this.trayNodes.get(t);
      if (!n || !n.isValid) return;
      const to = new Vec3(this.slotX(i), this.trayY, 0);
      Tween.stopAllByTarget(n);
      if (instant) n.setPosition(to);
      else tween(n).delay(delay).to(0.14, { position: to }, { easing: 'quadOut' }).start();
    });
  }

  /** Booster keys: not open yet = padlock and its level; the count, or "FREE"; used up = a green plus (a tap buys) */
  refreshSkills(): void {
    const save = App.save.data;
    const eco = App.config.eco;
    const lvl = Math.max(save.level, this.arg.level);
    this.coins.set(fmtCoins(save.coins));
    this.fitTop();
    this.boosters.forEach((v, id) => {
      v.locked = !Skills.isUnlocked(eco, id, lvl);
      v.key.lock(v.locked ? tr('UI_LEVEL', Skills.unlockLevel(eco, id)) : null);
      const n = Skills.count(save, id);
      v.key.set(this.skillFree(id) ? tr('UI_SKILL_FREE') : n > 0 ? String(Math.min(n, App.config.ui.badgeCap)) : '');
      // Undo with nothing to undo
      v.key.dim(id === 'undo' && !v.locked && !this.undoSnap);
    });
  }

  /** 进度、暂存槽告急（剩 warnFree 格变红闪）、该用道具时技能键发光 + 小手 */
  refreshHud(): void {
    this.progress.set(`${this.total - this.s.left() - this.s.tray.length}/${this.total}`);
    const cfg = App.config.ui.tray;
    const free = this.s.trayCap - this.s.tray.length;
    const playing = this.s.status === Status.PLAYING;
    const warn = playing && free <= cfg.warnFree;
    this.traySlots.forEach((sl, i) => {
      const on = warn && i >= this.s.tray.length;
      setSlice(sl, on ? 'kit/slot_warn' : 'kit/slot');
    });
    const nudge = playing && this.moved && free <= cfg.skillNudgeFree;
    const hand = nudge ? (cfg.nudgeHand.find((id) => this.skillUsable(id)) ?? null) : null;
    this.pointSkill(hand);
    this.boosters.forEach((v, id) => {
      const on = nudge && !v.locked && cfg.rescueSkills.includes(id);
      if (on === this.nudged.has(id)) return;
      if (on) {
        this.nudged.add(id);
        fx.breathe(v.key.icon, 0.12, 0.6);
      } else {
        this.nudged.delete(id);
        Tween.stopAllByTarget(v.key.icon);
        v.key.icon.setScale(1, 1, 1);
      }
    });
  }

  private skillUsable(id: string): boolean {
    const v = this.boosters.get(id);
    if (!v || v.locked) return false;
    const why = Skills.canUse(App.save.data, App.config.eco, id, this.used[id] ?? 0, this.arg.level, this.usedAll);
    return (why === '' || why === 'empty') && Flow.hasEffect(this, id) === null;
  }

  private pointSkill(id: string | null): void {
    const node = id === null ? null : (this.boosters.get(id)?.key.node ?? null);
    if (this.pointedNode === node) return;
    this.pointedNode?.getChildByName('finger')?.destroy();
    this.pointedNode = node;
    if (node) addFinger(node);
  }

  // ---------------------------------------------------------------- 输入（玩法）

  private tapTile(i: number): void {
    if (this.arg.demo) return;
    this.doTap(i);
  }

  private doTap(i: number): void {
    if (this.ended || this.paused || this.s.status !== Status.PLAYING) return;
    if (this.kindBannerNode) this.dismissKindBanner();
    if (!this.s.free(i)) {
      this.board.blocked(i);
      sfx('error');
      buzz('medium');
      return;
    }
    const snap = this.s.clone();
    const ev = Rules.tap(this.s, i);
    if (ev.length === 0) return;
    this.undoSnap = snap;
    this.clearHint();
    if (!this.moved) {
      this.moved = true;
    }
    this.play(ev);
    this.keep();
    this.refreshSkills();
  }

  /** 用道具等改了局面的操作：算出事件并播（道具不能撤销） */
  act(step: () => GameEvent[]): void {
    const ev = step();
    this.undoSnap = null;
    this.play(ev);
    this.refreshSkills();
  }

  /** 玩法：按事件播表现（换玩法时按自己的事件改；命中时调 hitCombo，赢了先 Flow.settleWin 结算、celebrate 后换页，输了 Flow.lose） */
  play(events: GameEvent[]): void {
    const fly = App.config.ui.fly;
    const settle = (sec: number) => (this.settleAt = Math.max(this.settleAt, seconds() + sec));
    for (const e of events) {
      if (e.type === 'move') settle(fly.seconds + 0.1);
      else if (e.type === 'clear' || e.type === 'shift') settle(fly.seconds + fly.clearDelay + 0.4);
      else if (e.type === 'shuffle') settle(0.3);
      if (e.type === 'move') {
        const v = this.board.views[e.tile];
        const n = this.trayTile(e.tile);
        if (v) {
          // 从场上那块的位置飞过去
          const p = v.node.worldPosition;
          const local = new Vec3();
          (this.fly.getComponent(UITransform) as UITransform).convertToNodeSpaceAR(p, local);
          n.setPosition(local);
          v.node.active = false;
        }
        this.trayNodes.set(e.tile, n);
        // 插在同图案后面：后面的块往右让一格
        this.layoutTray(0, e.tile);
        sfx('tap');
        tween(n)
          .to(fly.seconds, { position: new Vec3(this.slotX(e.slot), this.trayY, 0) }, { easing: 'quadOut' })
          .call(() => buzz('light'))
          .start();
      } else if (e.type === 'clear') {
        const nodes = e.tiles.map((t) => this.trayNodes.get(t)).filter((n): n is Node => !!n);
        for (const t of e.tiles) this.trayNodes.delete(t);
        fx.delay(this.fly, fly.seconds + fly.clearDelay, () => {
          const mx = nodes.reduce((a, n) => a + n.position.x, 0) / Math.max(1, nodes.length);
          for (const n of nodes) {
            tween(n)
              .to(0.12, { position: new Vec3(mx, this.trayY, 0), scale: new Vec3(1.15, 1.15, 1) })
              .call(() => n.destroy())
              .start();
          }
          fx.sparkle(this.fly, mx, this.trayY, 12, 120, COLOR.yellow, 30);
          sfx('pop');
          this.hitCombo(mx);
        });
      } else if (e.type === 'shift') {
        this.layoutTray(fly.seconds + fly.clearDelay + 0.12);
      } else if (e.type === 'shuffle') {
        this.board.reskin(this.s);
      } else if (e.type === 'win') {
        this.ended = true;
        // 最后一下停半拍 → 庆祝（闪白、两边彩纸炮、三发烟花）→ 结算页（docs/09 第 8 节）。
        // 最后一组一消掉（连击记上了）就结算写存档，后面的动画演完只换页
        fx.delay(this.fly, fly.seconds + fly.clearDelay, () => {
          const show = Flow.settleWin(this);
          fx.delay(this.fly, 0.3, () => {
            this.celebrate();
            fx.delay(this.fly, App.config.ui.win.celebrate, show);
          });
        });
      } else if (e.type === 'lose') {
        fx.delay(this.fly, fly.seconds + 0.2, () => Flow.lose(this));
      }
    }
    this.board.refresh(this.s);
    this.refreshHud();
  }

  /** 撤销：退回上一步之前的局面，整个重画（连击当场断）。玩法：doTap 里每一步前存了快照 */
  undo(): boolean {
    const snap = this.undoSnap;
    if (!snap) return false;
    snap.clock = this.s.clock;
    this.s = snap;
    this.undoSnap = null;
    this.combo.miss();
    this.setFever(-1, COLOR.white);
    this.layout(false);
    fx.flash(this.fly, Screen.W, Screen.H, 60);
    return true;
  }

  /** 复活等改了局面以后：整个重画 */
  resync(): void {
    this.undoSnap = null;
    this.keep();
    this.layout(false);
  }

  /** 提示技能：亮出该点的那一块；没有能点的返回 false */
  showSkillHint(): boolean {
    const i = Rules.hint(this.s);
    if (i < 0) return false;
    this.clearHint();
    this.hintNode = this.board.hint(i);
    return this.hintNode !== null;
  }

  // ---------------------------------------------------------------- 连击（底座：换玩法照用，玩法只管在「命中」时调 hitCombo）

  private hitCombo(x = 0): void {
    const eco = App.config.eco;
    const r = this.combo.hit(this.clock, eco.combo);
    if (this.ended && this.s.status !== Status.WON) return;
    if (r.tier >= 0) sfx('hit', r.count - eco.combo.startAt);
    if (r.count >= 2) {
      buzz('light');
      this.strip.set(r.count, r.tier + 1, this.combo.nextCoins(eco.combo));
    }
    if (r.tier < 0) return;
    const col = COMBO_COLORS[r.tier] ?? COLOR.white;
    if (r.coins > 0) this.payCombo(r.coins);
    fx.glowPop(this.under, x, this.trayY, 300 + r.tier * 40, col, 0.3, 240);
    fx.ring(this.under, x, this.trayY, 80, 280 + r.tier * 40, col);
    fx.punch(this.stage, 1.008 + r.tier * 0.004);
    this.setFever(r.tier, col);
    this.pulseFrame();
    if (r.tier_up) this.praise(tr(eco.combo.tiers[r.tier].key), r.tier, col);
  }

  /** Coins of a combo fly from the strip into the coin pill above it; the "+N" beside the pill counts them (paid out when the level is won) */
  private payCombo(coins: number): void {
    const from = this.strip.coinSpot();
    const pill = this.coins;
    const to = pill.node.position;
    const dx = pill.icon ? pill.icon.position.x : 0;
    const all = this.combo.coins;
    for (let i = 0; i < Math.min(coins, 6); i++) {
      fx.delay(this.stage, 0.1 + i * 0.07, () => {
        const c = at(img(this.stage, 'icon/coin', 34, 34, 'combocoin'), from.x, from.y);
        fx.flyArc(c, to.x + dx, to.y, 0.32, 40, 'quadIn', () => {
          c.destroy();
          if (!pill.node.isValid) return;
          this.plus.set(all);
          this.fitTop();
          fx.punch(this.plus.node, 1.2, 0.14);
          sfx('coin');
        }, 1.3);
      });
    }
  }

  /** 连击满屏的常驻部分：四边光框、放射光、光点，随档位换色；tier < 0 全部收掉 */
  private setFever(tier: number, col: Color): void {
    if (tier === this.comboTier) return;
    this.comboTier = tier;
    this.comboColor = col;
    const fop = opacity(this.frame);
    const rop = opacity(this.feverRays);
    Tween.stopAllByTarget(fop);
    Tween.stopAllByTarget(rop);
    if (tier < 0) {
      this.frameHi = 0;
      tween(fop).to(0.3, { opacity: 0 }).start();
      tween(rop).to(0.4, { opacity: 0 }).start();
      return;
    }
    const f = FEVER[Math.min(tier, FEVER.length - 1)];
    for (const g of this.frame.children) (g.getComponent(Sprite) as Sprite).color = col;
    (this.feverRays.getComponent(Sprite) as Sprite).color = col;
    this.frameHi = f.frame;
    this.breatheFrame();
    tween(rop).to(0.4, { opacity: f.rays }).start();
    Tween.stopAllByTarget(this.feverRays);
    tween(this.feverRays).repeatForever(tween(this.feverRays).by(f.turn, { angle: -360 })).start();
  }

  private breatheFrame(): void {
    const op = opacity(this.frame);
    const hi = this.frameHi;
    const period = 1.1 - Math.max(0, this.comboTier) * 0.18;
    tween(op)
      .to(0.2, { opacity: hi })
      .call(() => {
        tween(op)
          .repeatForever(tween(op).to(period / 2, { opacity: Math.round(hi * 0.6) }).to(period / 2, { opacity: hi }))
          .start();
      })
      .start();
  }

  private pulseFrame(): void {
    if (this.frameHi <= 0) return;
    const op = opacity(this.frame);
    Tween.stopAllByTarget(op);
    op.opacity = 255;
    this.breatheFrame();
  }

  private spawnRise(): void {
    const tier = Math.max(0, this.comboTier);
    const s0 = 22 + Math.random() * 30;
    const n = fxImg(this.under, 'kit/fx_spark', s0, s0, 'rise');
    (n.getComponent(Sprite) as Sprite).color = this.comboColor;
    const x = (Math.random() - 0.5) * Screen.W;
    const y0 = Screen.bottom - 30;
    const y1 = Screen.bottom + Screen.H * (0.55 + Math.random() * 0.5);
    const dur = (1.5 + Math.random() * 0.9) * (1 - tier * 0.1);
    at(n, x, y0);
    const op = opacity(n);
    op.opacity = 235;
    tween(n)
      .to(dur, { position: new Vec3(x + (Math.random() - 0.5) * 90, y1, 0), angle: 200 }, { easing: 'quadOut' })
      .call(() => recycleFx(n))
      .start();
    tween(op).delay(dur * 0.55).to(dur * 0.45, { opacity: 0 }).start();
  }

  private boom(x: number, y: number, col: Color, loud = true, layer: Node = this.fly): void {
    fx.glowPop(layer, x, y, 380, col, 0.3);
    fx.ring(layer, x, y, 60, 420, col);
    fx.ring(layer, x, y, 30, 240, COLOR.white);
    fx.sparkle(layer, x, y, 26, 280, col, 52);
    fx.sparkle(layer, x, y, 12, 140, COLOR.white, 30);
    if (loud) sfx('firework');
  }

  /** 连击升档：夸奖词砸下来，整屏闪、放射光、冲击波、屏幕震、彩纸；高档再放烟花 */
  private praise(word: string, tier: number, col: Color): void {
    const y = (this.fieldTop + this.fieldBottom) / 2;
    if (this.praiseNode?.isValid) this.praiseNode.destroy();
    const holder = box('praise', this.fly, 420, 200);
    this.praiseNode = holder;
    at(holder, 0, y);
    const glow = img(holder, 'kit/fx_glow', 380, 200, 'glow');
    (glow.getComponent(Sprite) as Sprite).color = col;
    glow.setScale(0.3, 0.3, 1);
    tween(glow).to(0.22, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
    const star = img(holder, 'skin/j_burst', 190, 204, 'burst');
    star.setScale(0.2, 0.2, 1);
    tween(star).to(0.2, { scale: new Vec3(1.1, 1.1, 1) }, { easing: 'quadOut' }).to(0.12, { scale: new Vec3(1, 1, 1) }).start();
    tween(star).by(1.4, { angle: -50 }).start();
    const node = text(holder, word, 68, { color: PRAISE_FILL[tier] ?? COLOR.white, outline: COLOR.navy, outlineWidth: 6 }).node;
    at(node, 0, 6);
    node.setScale(2.4, 2.4, 1);
    node.angle = -8;
    const lop = opacity(node);
    lop.opacity = 0;
    tween(lop).to(0.08, { opacity: 255 }).start();
    tween(node)
      .to(0.15, { scale: new Vec3(0.9, 0.9, 1), angle: 0 }, { easing: 'quadIn' })
      .call(() => this.praiseImpact(y, tier, col))
      .to(0.14, { scale: new Vec3(1.06, 1.06, 1) }, { easing: 'quadOut' })
      .to(0.1, { scale: new Vec3(1, 1, 1) })
      .start();
    // 停一下，缩小飞进连击条
    fx.delay(this.fly, 0.9, () => {
      if (!holder.isValid) return;
      const strip = this.strip;
      const to = strip.coinSpot();
      fx.flyArc(holder, to.x, to.y, 0.3, 40, 'quadIn', () => {
        if (holder.isValid) holder.destroy();
        if (!strip.node.isValid || !strip.visible) return;
        strip.punch(1.2);
        fx.sparkle(this.fly, to.x, to.y, 12, 140, col, 32);
      }, 0.15);
      tween(opacity(holder)).delay(0.14).to(0.16, { opacity: 0 }).start();
    });
    sfx('tier', tier + 1);
  }

  private praiseImpact(y: number, tier: number, col: Color): void {
    const half = Screen.W / 2;
    const reach = Math.hypot(Screen.W, Screen.H);
    buzz(tier >= 2 ? 'heavy' : 'medium');
    fx.trauma(this.stage, 0.5 + tier * 0.12, 20);
    fx.flash(this.under, Screen.W, Screen.H, 90 + tier * 25, col);
    fx.rayBurst(this.under, 0, y, reach * 1.2, col, 0.6, 190);
    fx.ring(this.under, 0, y, 140, reach * 1.1, col, 0.55);
    fx.ring(this.under, 0, y, 100, 620, COLOR.white, 0.4);
    fx.sparkle(this.under, 0, y, 18 + tier * 4, 340, col, 44);
    const n = 16 + tier * 10;
    fx.cannon(this.under, -half - 10, this.fieldBottom - 20, 66, n, 900 + tier * 110);
    fx.cannon(this.under, half + 10, this.fieldBottom - 20, 114, n, 900 + tier * 110);
    const mid = (this.fieldTop + this.fieldBottom) / 2;
    const span = (this.fieldTop - this.fieldBottom) / 2;
    for (let i = 0; i < (tier >= 3 ? 5 : tier >= 2 ? 3 : 0); i++) {
      fx.delay(this.under, 0.12 + i * 0.14, () => {
        this.boom((Math.random() - 0.5) * (Screen.W - 160), mid + (Math.random() - 0.5) * span * 1.4, COMBO_COLORS[(tier + i) % COMBO_COLORS.length], i % 2 === 0, this.under);
      });
    }
  }

  /** 过关庆祝：闪白、放射光、震屏、两角喷彩纸、三发烟花；连击条和满屏收掉。整个过关只有这一下是大场面，结算页只有小动作（docs/09 第 8 节） */
  private celebrate(): void {
    this.strip.hide();
    this.setFever(-1, COLOR.white);
    const mid = (this.fieldTop + this.fieldBottom) / 2;
    const half = Screen.W / 2;
    fx.flash(this.fly, Screen.W, Screen.H, 140);
    fx.rayBurst(this.fly, 0, mid, Math.hypot(Screen.W, Screen.H) * 1.2, COLOR.yellow, 0.8, 150);
    fx.trauma(this.stage, 0.5, 18);
    fx.cannon(this.fly, -half - 10, this.fieldBottom - 20, 68, 60, 1250);
    fx.cannon(this.fly, half + 10, this.fieldBottom - 20, 112, 60, 1250);
    const cols = [new Color(255, 214, 64), new Color(110, 215, 255), new Color(255, 120, 200)];
    [[-160, mid + 190], [170, mid + 40], [-30, mid - 150]].forEach(([x, y], i) => {
      fx.delay(this.fly, 0.1 + i * 0.22, () => {
        this.boom(x, y, cols[i]);
        buzz('light');
      });
    });
    buzz('heavy');
  }

  /** The combo broke: the strip goes back under the coins, the full-screen part fades */
  private missCombo(): void {
    this.combo.miss();
    this.setFever(-1, COLOR.white);
    this.strip.hide();
  }

  // ---------------------------------------------------------------- 每帧

  private update(dt: number): void {
    if (!this.node?.active || !this.s || this.ended) return;
    if (this.paused || ui.currentName !== 'game' || popupCount() > 0) return;
    this.clock += dt;
    // 连击到点就断
    if (this.combo.count > 0) {
      const left = 1 - (this.clock - this.combo.lastAt) / App.config.eco.combo.windowSeconds;
      this.strip.time(left);
      if (left < 0) this.missCombo();
    }
    if (this.comboTier >= 0) {
      this.riseT += dt * FEVER[Math.min(this.comboTier, FEVER.length - 1)].rise;
      while (this.riseT >= 1) {
        this.riseT -= 1;
        this.spawnRise();
      }
    }
    // 限时关：走第一步才开始走
    if (this.s.status === Status.PLAYING && this.moved) {
      const ev = Rules.tick(this.s, dt);
      if (ev.length) {
        this.play(ev);
        this.keep();
      }
      this.syncClock();
    }
    // 闲着不点：亮提示
    this.idle += dt;
    const hint = App.config.ui.hint;
    const wait = this.arg.level <= hint.tutorialLevels ? hint.tutorialSeconds : hint.seconds;
    if (!this.arg.demo && !this.hintNode && !this.tutorNode && this.idle > wait && this.s.status === Status.PLAYING) {
      const i = Rules.hint(this.s);
      if (i >= 0) {
        this.hintNode = this.board.hint(i);
        if (this.hintNode && this.arg.level <= hint.tutorialLevels) addFinger(this.hintNode);
      }
    }
    if (this.tutor && !this.tutorNode) Flow.checkTutorial(this);
    // 玩法：演示（调试页「看路线」）和机器人代打（devtools/autoPlay.ts、./run.sh auto）都按关卡的参考解点：每关一次就过，一直往下打。
    // 代打像真人：每步停顿随机（game_ui.json 的 demo.pause / slow），画面上不出字（录屏、直播用）
    const demo = this.arg.demo === 'route';
    if ((demo || App.flags.autoplay) && this.s.status === Status.PLAYING) {
      this.autoT += dt;
      if (this.autoT > this.autoWait) {
        this.autoT = 0;
        this.autoWait = demo ? App.config.ui.demo.ring + App.config.ui.demo.gap : this.humanPause();
        const i = this.lv.ref[this.demoStep++];
        if (i !== undefined && i >= 0) this.doTap(i);
        else if (demo) Flow.demoStuck(this);
      }
    }
  }

  /** 机器人代打每步停多久：多数时候 pause 秒，偶尔想久一点（slow 秒），像真人在点。录屏（?fast=1）一律 fastPause 秒 */
  private humanPause(): number {
    const d = App.config.ui.demo;
    if (App.flags.fast) return d.fastPause[0] + Math.random() * (d.fastPause[1] - d.fastPause[0]);
    const [a, b] = Math.random() < d.slowChance ? d.slow : d.pause;
    return a + Math.random() * (b - a);
  }

  private syncClock(): void {
    const cap = this.clockCap;
    if (!cap) return;
    const sec = Math.ceil(this.s.clock);
    if (sec === this.clockSecond) return;
    this.clockSecond = sec;
    cap.set(mmss(this.s.clock));
    const warn = this.s.clock <= App.config.ui.clock.warn;
    if (warn) {
      fx.squash(cap.node, 1.12);
      sfx('tick');
    }
    if (warn !== this.clockWarn) {
      this.clockWarn = warn;
      cap.label.color = warn ? COLOR.red : INK.ink;
    }
  }

  /** Second line of the top, clear of the combo strip: the level's counter (gameplay: tiles cleared / all) and the tag of a hard level */
  private counters(room: Room): void {
    const { y, h } = room;
    // As wide as its longest form, so it stays put all level
    this.progress = capsule(this.stage, 0, h, 'icon/task_win', '', 27, 'skin/f_hud', `${this.total}/${this.total}`);
    const kind = levelKind(this.arg.level);
    const w = sizeOf(this.progress.node).w;
    const tag = (this.kindTagNode = kind === 'normal' ? null : kindTag(this.stage, kind, 40, 'kindTag', room.to - room.from - w - 8));
    const all = w + (tag ? 8 + sizeOf(tag).w : 0);
    const left = midIn(room, all) - all / 2;
    at(this.progress.node, left + w / 2, y);
    if (tag) at(tag, left + all - sizeOf(tag).w / 2, y);
  }

  /** 开局说明看完后：难关、超难关出横幅 */
  showIntro(): void {
    const kind = this.arg.demo ? 'normal' : levelKind(this.arg.level);
    if (kind === 'normal' || this.ended) return;
    const b = kindBanner(this.stage, kind);
    this.kindBannerNode = b;
    const y = Screen.H * 0.12;
    at(b, -Screen.W, y);
    sfx('warn');
    const cfg = App.config.ui.kindBanner;
    tween(b)
      .to(cfg.slideIn, { position: new Vec3(0, y, 0) }, { easing: 'backOut' })
      .delay(cfg.hold)
      .call(() => this.dismissKindBanner())
      .start();
  }

  private dismissKindBanner(): void {
    const b = this.kindBannerNode;
    if (!b || !b.isValid) return;
    this.kindBannerNode = null;
    Tween.stopAllByTarget(b);
    const tag = this.kindTagNode;
    const to = tag && tag.isValid && tag.active ? tag.position.clone() : new Vec3(Screen.W, b.position.y, 0);
    tween(b)
      .to(App.config.ui.kindBanner.fly, { position: to, scale: new Vec3(0.2, 0.2, 1) }, { easing: 'quadIn' })
      .call(() => {
        b.destroy();
        if (tag && tag.isValid) fx.squash(tag, 1.2);
      })
      .start();
  }

  /** 新技能教学：压暗全屏，只留这个技能键能点，上方一句「试试新技能」+ 手指 */
  startTutorial(id: string, onUse: () => void): void {
    const v = this.boosters.get(id);
    if (!v || this.tutorNode) return;
    this.clearHint();
    const layer = box('tutor', this.stage, Screen.W * 2, Screen.H * 2);
    this.tutorNode = layer;
    const shade = tint(layer, Screen.W * 2, Screen.H * 2, new Color(2, 16, 46, 160), 'shade');
    blockInput(shade);
    opacity(shade).opacity = 0;
    tween(opacity(shade)).to(0.2, { opacity: 255 }).start();
    const p = v.key.node.position;
    const ring = img(layer, 'kit/fx_ring', 230, 230, 'ring');
    (ring.getComponent(Sprite) as Sprite).color = new Color(255, 243, 107, 255);
    at(ring, p.x, p.y);
    fx.breathe(ring, 0.1, 0.8);
    const twin = boosterKey(layer, `icon/skill_${id}`, skillName(id), sizeOf(v.key.node).w, () => {
      this.endTutorial();
      onUse();
    });
    twin.set(tr('UI_SKILL_FREE'));
    twin.choose(true);
    const copy = at(twin.node, p.x, p.y);
    const room = Screen.innerW - 90;
    const tip = evenLines(text(layer, tr('UI_SKILL_TRY', skillName(id)), 40, { color: COLOR.yellow, width: room }), room);
    at(tip.node, 0, p.y + 200);
    fx.popIn(tip.node, 0.1, 0.25);
    addFinger(copy);
    sfx('unlock');
  }

  endTutorial(): void {
    this.tutor = '';
    this.tutorNode?.destroy();
    this.tutorNode = null;
  }

  private clearHint(): void {
    this.idle = 0;
    this.hintNode?.destroy();
    this.hintNode = null;
  }

  /** 特效层（流程里飘字用） */
  fxLayer(): Node {
    return this.fly;
  }
}

/** 引导手指：指着目标上下点 */
function addFinger(target: Node): void {
  const f = img(target, 'skin/j_finger', 84, 120, 'finger');
  const x = 42 - 0.3 * 84;
  const y = -60 - 20;
  at(f, x + 6, y);
  f.angle = 18;
  tween(f)
    .repeatForever(
      tween(f)
        .to(0.35, { position: new Vec3(x + 6, y + 18, 0), scale: new Vec3(0.92, 0.92, 1) }, { easing: 'quadOut' })
        .to(0.35, { position: new Vec3(x + 6, y, 0), scale: new Vec3(1, 1, 1) }, { easing: 'quadIn' }),
    )
    .start();
}
