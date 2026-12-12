// 排行榜（docs/01 第 4.14 节，docs/09；从 Animal Out 搬来，2026-12-10 起是底座的默认版式）：页签栏里的一页，样子和礼包、集市、收藏那几页一样
// （虚化的主页背景 bg/page、深色磨砂面板、标题不垫标题牌）。上面两个页签（通关榜 / 本周），下面一条条磨砂横卡往下排、能滑；
// 自己那一行金色底，另外固定一份在最底下。右上角的奖牌键打开平台自带的成就界面。头像在主页左上角的个人资料页里换。
// 到了关才开（config/home.json 的 open.rank）：之前页签照样能点进来，页面里只画一个大奖杯带锁和一句「再过几关就能打开排行榜」
// （Animal Out 用户 2026-12-08：不禁用页签，开了页面再提示；只写「第几关」看不懂，改成还差几关）。
// 榜上的数据全在平台那头（Play 游戏服务 / Game Center），这里只读、只画；规则在 core/meta/rank.ts。
// home.json 的 rank.source 是 demo 时不读平台，画 core/meta/rankDemo.ts 的模拟榜，也不用登录（上架前要不要标「示例」见 docs/12）。
import { Color, Node } from 'cc';
import * as Avatar from '../core/meta/avatar';
import type { HomeConfig } from '../core/config';
import * as Rank from '../core/meta/rank';
import * as RankDemo from '../core/meta/rankDemo';
import * as Honors from '../game/honors';
import { glassCell, glassKey, glassPanel, pageBg, textPill } from '../ui/glass';
import type { RankEntry, RankList } from '../platform/platformBase';
import { App } from '../services/app';
import { tr } from '../ui/i18n';
import { at, box, button, COLOR, fit, fmt, img, lazyImg, onTap, opacity, sizeOf, slice, text, tint } from '../ui/kit';
import { Screen } from '../ui/screen';
import type { Scroller } from '../ui/scroll';
import { enterStagger, headBottom, headTitle, Page, pageHead, pageHeight, pageScroller, ui } from '../ui/shell';
import { barClear, hideTabs, refreshTabs, showTabs, tabsOn } from './tabs';
import { gateOpen } from './side';

/** 内容多宽 */
const panelW = (): number => Math.min(702, Screen.innerW - 32);
/** 页签那一条多高、页签下面那行小字（这个榜排的是什么、周榜还有多久重置）多高 */
const TABS_H = 92;
const HINT_H = 56;
/** 一行多高、行和行隔多少 */
const ROW_H = 108;
const ROW_GAP = 10;
/** 右上角成就键的直径 */
const KEY = 88;
/** 底下固定的自己那一行：上下各留多少；垫在后面的底栏什么颜色（和深色磨砂面板一个调子，不透明）、上沿的细线 */
const PIN_PAD = 14;
const DOCK = new Color(34, 46, 24, 255);
const DOCK_EDGE = new Color(255, 255, 255, 46);

const TAB_NAME: Record<Rank.Board, string> = { level: 'RANK_TAB_LEVEL', week: 'RANK_TAB_WEEK' };
const TAB_HINT: Record<Rank.Board, string> = { level: 'RANK_LEVEL_HINT', week: 'RANK_WEEK_HINT' };

export class RankPage extends Page {
  private root!: Node;
  private view: Node | null = null;
  private list: Scroller | null = null;
  private cfg: HomeConfig | null = null;
  private board: Rank.Board = 'level';
  /** 这一次进来读到的榜（切页签不重读；再进来、登录以后重读） */
  private cache = new Map<Rank.Board, RankList>();
  /** 同一次停留中，每个榜最多读一次在途请求；切页不把别的榜的请求作废。 */
  private pending = new Set<Rank.Board>();
  /** 进出页面、主动重读换代，不接收上一轮的结果。 */
  private seq = 0;
  private on = false;
  /** 右上角的成就键（没到关时收起） */
  private achKey: Node | null = null;

  build(root: Node): void {
    this.root = root;
    pageBg(root);
    // 底下是页签栏（pages/tabs.ts），不放返回键
    // 标题在 draw / locked 里画（重画时跟着这一页的视图一起换），固定不动、只滑榜单（用户 2026-12-09 晚）
    pageHead(root, tr('RANK_TITLE'), { plate: false, back: !tabsOn(), title: false });
    // 右上角：平台自带的成就界面（和主页入口键同一种磨砂圆键）
    const key = glassKey(root, 'icon/task_win', KEY, () => void this.achievements(), 'achievements');
    at(key, Screen.right - 24 - KEY / 2, Screen.headY);
    this.achKey = key;
  }

  override show(): void {
    this.on = true;
    showTabs('rank');
    this.resetRanks();
    this.cfg = App.config.home;
    if (!gateOpen('rank')) {
      this.locked(this.cfg);
      return;
    }
    this.open(this.board, true);
  }

  override hide(): void {
    this.on = false;
    this.resetRanks();
    this.list?.stop();
    hideTabs('rank');
  }

  override refresh(): void {
    refreshTabs();
    if (!this.on || !this.cfg) return;
    if (!gateOpen('rank')) {
      this.locked(this.cfg);
      return;
    }
    // 刚到关（这一次进来时还锁着）：榜还没读过，先读
    if (this.cache.has(this.board)) this.draw(false);
    else this.open(this.board);
  }

  /** 还没到关：成就键收起，中间一个大奖杯（页签栏上那个图标）右下角一把锁，下面一句还差几关 */
  private locked(c: HomeConfig): void {
    this.list?.stop();
    this.list = null;
    this.view?.destroy();
    if (this.achKey) this.achKey.active = false;
    const v = box('view', this.root, Screen.W, Screen.H);
    this.view = v;
    headTitle(v, tr('RANK_TITLE'), { plate: false });
    const left = Math.max(1, c.open.rank - App.save.data.level);
    const y = (headBottom(false, true) + barClear()) / 2;
    const cup = img(v, 'clay/ic_rank', 280, 280, 'cup');
    at(cup, 0, y + 90);
    at(img(cup, 'kit/ic_lock', 96, 96, 'lock'), 100, -100);
    const l = text(v, left === 1 ? tr('RANK_LOCK_LEFT_1') : tr('RANK_LOCK_LEFT', left), 40);
    at(l.node, 0, y - 120);
    fit(l, panelW() - 40, 40, 26);
  }

  /** 这一页没有广告入口 */
  override adsChanged(): void {}

  /** 切到一个榜：读过的直接画，没读过的先画「加载中」再读 */
  private open(board: Rank.Board, enter = false): void {
    this.board = board;
    if (this.cache.has(board)) {
      this.draw(enter);
      return;
    }
    const c = this.cfg!;
    if (c.rank.source === 'demo') {
      // 模拟榜：当场算好，自己那一行按本机的分数插进去
      const now = Date.now();
      const d = RankDemo.demoList(c.rank, board, now, Rank.score(App.save.data, board, now, c.rank), c.rank.top);
      this.cache.set(board, { status: 'ok', rows: d.rows, me: d.me });
      this.draw(enter);
      return;
    }
    this.draw(false);
    if (this.pending.has(board)) return;
    const seq = this.seq;
    this.pending.add(board);
    const accept = (r: RankList): void => {
      if (seq !== this.seq || !this.on) return;
      this.pending.delete(board);
      this.cache.set(board, r);
      // 非当前页签的结果只入缓存，不打断当前榜单的滚动。
      if (this.board === board) this.draw(true);
    };
    void App.platform.getRankList(board, c.rank.top).then(
      accept,
      () => accept({ status: 'error', rows: [], me: null }),
    );
  }

  private draw(enter: boolean): void {
    const c = this.cfg!;
    if (this.achKey) this.achKey.active = true;
    this.list?.stop();
    this.list = null;
    this.view?.destroy();
    const v = box('view', this.root, Screen.W, Screen.H);
    this.view = v;
    // 标题、两个页签、说明、左右上角的头像键和成就键、底下自己那一行固定不动，只滑榜单（用户 2026-12-09 晚：
    // 「排行榜也不用一起滑，所有页面都是一样的」）；在固定的那一截上上下拖也滑榜单
    headTitle(v, tr('RANK_TITLE'), { plate: false });
    const pw = panelW();
    const top = headBottom(false, true) - 12;
    this.tabs(v, pw, top - TABS_H / 2);
    this.hint(v, pw, top - TABS_H - HINT_H / 2);
    const listTop = top - TABS_H - HINT_H;
    const keys = [this.achKey].filter((n): n is Node => !!n);
    const { list, page } = pageScroller(v, Screen.W, keys, listTop);
    this.list = list;
    const r = this.cache.get(this.board);
    if (!r) {
      this.notice(page, listTop, tr('RANK_LOADING'));
      return;
    }
    if (r.status === 'signed_out') {
      this.notice(page, listTop, tr('RANK_SIGNIN_TEXT'), tr('RANK_SIGNIN'), () => void this.signIn());
      return;
    }
    if (r.status === 'error') {
      this.notice(page, listTop, tr('RANK_ERROR'), tr('BOOT_RETRY'), () => this.reload());
      return;
    }
    // 自己那一行固定在最底下、页签栏上面（不在榜上也有：名次写「未上榜」，分数是本机的）
    const mine: RankEntry = r.me ?? { rank: 0, name: '', score: Rank.score(App.save.data, this.board, Date.now(), c.rank), me: true };
    // 排在选中的金色格子探出去的顶上面（真机上贴着栏上沿排时，格子压住了这一行的右下角）
    const pinY = barClear() + PIN_PAD + ROW_H / 2;
    // 底栏的上沿：自己那一行上下各留 PIN_PAD
    const dockTop = pinY + ROW_H / 2 + PIN_PAD;
    if (r.rows.length === 0) this.notice(page, listTop, tr('RANK_EMPTY'));
    else {
      // 行滑到底栏后面；滑到底时最后一行停在底栏上面
      const rows = r.rows.map((e, i) => {
        const n = this.row(page, c, e, pw);
        at(n, 0, listTop - 4 - ROW_H / 2 - i * (ROW_H + ROW_GAP));
        return n;
      });
      list.setContentHeight(pageHeight(listTop - 4 - r.rows.length * (ROW_H + ROW_GAP), dockTop + Screen.H / 2, listTop));
      if (enter) enterStagger(rows.slice(0, 12), 0.03);
    }
    // 底栏：一整条不透明的深色从屏幕最下沿铺到自己那一行上面（上沿一道浅色的细线），榜上的行滑到它后面就看不见了
    const dockH = dockTop + Screen.H / 2;
    at(tint(v, Screen.W + 4, dockH, DOCK, 'dock'), 0, dockTop - dockH / 2);
    at(tint(v, Screen.W + 4, 2, DOCK_EDGE, 'dock_edge'), 0, dockTop);
    at(this.row(v, c, mine, pw), 0, pinY);
  }

  /** 两个页签：一条深色磨砂的底，选中的那一半垫一块浅色磨砂、字全亮，没选的字压暗 */
  private tabs(v: Node, pw: number, y: number): void {
    const bar = glassPanel(v, pw, TABS_H, 'tabs');
    at(bar, 0, y);
    const w = (pw - 20) / Rank.BOARDS.length;
    Rank.BOARDS.forEach((b, i) => {
      const on = b === this.board;
      const cell = on ? glassCell(bar, w, TABS_H - 20, `tab_${b}`) : box(`tab_${b}`, bar, w, TABS_H - 20);
      at(cell, (i - (Rank.BOARDS.length - 1) / 2) * w, 0);
      const label = text(cell, tr(TAB_NAME[b]), 38);
      fit(label, w - 28, 38, 22);
      if (!on) {
        opacity(label.node).opacity = 150;
        onTap(cell, () => this.open(b), { press: 0.96 });
      }
    });
  }

  /** 页签下面一行小字：左边这个榜排的是什么，右边周榜还有多久重置；读平台真榜的测试包拿的是示例数据，右边标「测试数据」 */
  private hint(v: Node, pw: number, y: number): void {
    const c = this.cfg!;
    const what = text(v, tr(TAB_HINT[this.board]), 26, { align: 'left' });
    at(what.node, -pw / 2 + 14, y);
    let right = '';
    if (c.rank.source !== 'demo' && App.platform.rankDemo()) right = '测试数据';
    else if (this.board === 'week') {
      const hours = Math.ceil(Rank.weekLeft(Date.now(), c.rank) / 3600_000);
      right = hours >= 48 ? tr('RANK_RESET_IN', Math.floor(hours / 24)) : tr('RANK_RESET_HOURS', Math.max(1, hours));
    }
    let used = 0;
    if (right) {
      const pill = textPill(v, 'skin/f_hud', right, 24, 40, pw * 0.5);
      used = sizeOf(pill).w;
      at(pill, pw / 2 - 6 - used / 2, y);
    }
    fit(what, pw - 28 - used - 16, 26, 18);
  }

  /** 列表位置上的一句话（加载中、没人上榜、读不到、没登录），可以带一颗按钮 */
  private notice(v: Node, listTop: number, msg: string, label?: string, tap?: () => void): void {
    const pw = panelW();
    const h = label ? 300 : 200;
    const p = glassPanel(v, pw, h, 'notice');
    at(p, 0, listTop - 24 - h / 2);
    const t = text(p, msg, 34, { width: pw - 80, lineHeight: 46 });
    at(t.node, 0, label ? 62 : 0);
    if (label && tap) at(button(p, { color: 'green', w: 320, h: 100, label, fontSize: 40, onTap: tap }).node, 0, -74);
  }

  /**
   * 榜上的一行：名次（前三名金、银、铜的奖牌，别的写数字）、头像、名字、分数。自己那一行金色底。
   * 头像不用平台的，用这款游戏的动物头像（core/meta/avatar.ts）：自己的是挑的那个；别人的是分数带着的头像号，没带的按名字固定挑一个。
   * 自己那一行点了进换头像页
   */
  private row(parent: Node, c: HomeConfig, e: RankEntry, w: number): Node {
    const n = e.me ? slice(parent, 'kit/cell_gold', w, ROW_H, 'me') : glassPanel(parent, w, ROW_H, `r${e.rank}`);
    const x0 = -w / 2;
    if (e.rank >= 1 && e.rank <= 3) at(img(n, `skin/j_medal_${e.rank}`, 56, 84, 'medal'), x0 + 58, 0);
    else {
      const no = text(n, e.rank >= 1 ? String(e.rank) : '—', 36);
      fit(no, 84, 36, 22);
      at(no.node, x0 + 58, 0);
    }
    const face = glassCell(n, 84, 84, 'face');
    at(face, x0 + 152, 0);
    lazyImg(face, `avatar/${this.avatar(c, e)}`, 76, 76);
    const score = text(n, fmt(e.score), 40, { align: 'right', color: COLOR.yellow });
    fit(score, 190, 40, 26);
    at(score.node, w / 2 - 28, 0);
    const name = e.me && e.rank < 1 ? `${e.name || tr('RANK_ME')} · ${tr('RANK_UNRANKED')}` : e.name || (e.me ? tr('RANK_ME') : '—');
    const label = text(n, name, 34, { align: 'left' });
    fit(label, w - 212 - 230, 34, 22);
    at(label.node, x0 + 212, 0);
    return n;
  }

  private avatar(c: HomeConfig, e: RankEntry): string {
    return e.me ? Avatar.current(c.avatars, App.save.data) : Avatar.forEntry(c.avatars, e.name, e.avatar);
  }

  private resetRanks(): number {
    this.cache.clear();
    this.pending.clear();
    return ++this.seq;
  }

  private reload(): void {
    this.resetRanks();
    this.open(this.board);
  }

  private async signIn(): Promise<void> {
    ui.busy(true, true);
    const ok = await App.platform.rankSignIn();
    ui.busy(false);
    if (!this.on) return;
    if (!ok) {
      ui.toast(tr('RANK_SIGNIN_FAIL'));
      return;
    }
    // 登上了：之前没交上的分数、成就补交，再读榜
    if (this.cfg) Honors.resync();
    this.reload();
  }

  private async achievements(): Promise<void> {
    if (App.platform.rankDemo()) {
      ui.toast('测试包没有平台的成就界面');
      return;
    }
    const ok = await App.platform.showAchievements();
    if (!ok && this.on) ui.toast(tr('RANK_SIGNIN_FAIL'));
  }
}
