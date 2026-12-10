// 主页左边一列的入口：签到、免费礼包、集市（docs/01 第 3.1 节，docs/09；从 Animal Out 搬来的版式）。规则在 core/meta/home.ts，
// 礼包、集市是整页（pages/sidePages.ts，Animal Out 用户 2026-12-07：功能页做整页不做弹窗）；签到是弹窗（这里的 signinPopup）。
// 这里还有主页和几个页面共用的：入口开没开、红点、点了去哪、奖励怎么画。
import { Color, Node, Sprite, tween } from 'cc';
import * as Home from '../core/meta/home';
import * as Honors from '../game/honors';
import { halo } from '../ui/glass';
import { App } from '../services/app';
import { today } from '../services/clock';
import * as fx from '../ui/fx';
import { tr } from '../ui/i18n';
import { at, box, button, COLOR, DARK_INK, fit, fmt, img, opacity, setInk, slice, text, tint } from '../ui/kit';
import { openPopup, popupCount } from '../ui/popup';
import { AdOffer, PrizeItem, rewardPopup, watchAd } from '../ui/popups';
import { ui } from '../ui/shell';

export type SideId = Home.SideId;

/** 道具（技能）的名字：H_SKILL_<id 大写>（底座的撤销、提示、洗牌） */
export const propName = (id: string): string => `H_SKILL_${id.toUpperCase()}`;
/** 道具的图：和局内技能键上的是同一张（ui/icon/skill_*）；玩法换了道具图就改这里 */
export const propIcon = (id: string): string => `icon/skill_${id}`;

/** 一份奖励拆成几样：图、数量（格子里一样样排开画） */
export function rewardParts(r: Home.Reward): { icon: string; amount: string }[] {
  const out: { icon: string; amount: string }[] = [];
  for (const [id, n] of Object.entries(r.tools ?? {})) out.push({ icon: propIcon(id), amount: `×${n}` });
  if (r.coins) out.push({ icon: 'icon/coin', amount: fmt(r.coins) });
  return out;
}

/** 在 parent 里横着排一份奖励：每样一个图、下面写数量。w 是能用的宽，s 图多大，y 图的中线 */
export function drawReward(parent: Node, r: Home.Reward, w: number, s: number, y: number, x0 = 0): void {
  const list = rewardParts(r);
  const cw = Math.min(w / Math.max(1, list.length), s + 44);
  const is = Math.min(s, cw - 12);
  list.forEach((it, i) => {
    const x = x0 + (i - (list.length - 1) / 2) * cw;
    at(img(parent, it.icon, is, is, 'icon'), x, y);
    const l = text(parent, it.amount, 28);
    fit(l, cw - 8, 28, 18);
    at(l.node, x, y - is / 2 - 22);
  });
}

/** 发到手的东西 → 奖励弹窗的格子 */
export function gotItems(got: Home.Got): PrizeItem[] {
  const out: PrizeItem[] = [];
  for (const [id, n] of Object.entries(got.tools)) out.push({ icon: propIcon(id), amount: `×${n}`, name: tr(propName(id)) });
  if (got.coins) out.push({ icon: 'icon/coin', amount: fmt(got.coins), name: tr('PRIZE_COINS') });
  return out;
}

/**
 * 入口开没开（home.json 的 open）：测试包（能作弊的包）一律开着，不用先打到那一关
 * （Animal Out 用户 2026-12-10：测试账号所有功能都能看到，排行榜也不用等关卡）
 */
export function gateOpen(id: Home.GateId): boolean {
  return App.platform.testCheats() || Home.isOpen(App.config.home, App.save.data, id);
}

/** 入口开没开、红点亮不亮 */
export function sideState(id: SideId): { open: boolean; dot: boolean; at: number } {
  const c = { home: App.config.home };
  const s = App.save.data;
  const open = gateOpen(id);
  const day = today();
  let dot = false;
  if (open) {
    if (id === 'signin') dot = Home.signinReady(s, day);
    else if (id === 'gift') dot = Home.giftOpened(s, day) < c.home.gift.length;
    else dot = !Home.marketSeen(s, day);
  }
  return { open, dot, at: c.home.open[id] };
}

/** 点了主页两边的入口键：签到开弹窗，别的开了的进它那一页；没开的提示第几关开。changed：领了东西以后主页要刷新的 */
export async function openSide(id: SideId, changed: () => void): Promise<void> {
  const st = sideState(id);
  if (!st.open) {
    // 说还差几关，不说「第几关」（用户 2026-12-08：只写等级几看不懂）
    const left = Math.max(1, st.at - App.save.data.level);
    ui.toast(left === 1 ? tr('H_LOCK_LEFT_1') : tr('H_LOCK_LEFT', left));
    return;
  }
  if (ui.currentName !== 'home') return;
  if (id === 'signin') {
    if (popupCount() === 0) signinPopup(changed);
  } else ui.go(id);
}

/** 回到主页：今天还没签到、今天还没自动弹过，就弹一次签到。机器人代打、开着弹窗、已经不在主页了不去 */
export async function arriveHome(changed: () => void): Promise<void> {
  const c = App.config.home;
  const s = App.save.data;
  changed();
  if (App.flags.autoplay || ui.currentName !== 'home' || popupCount() > 0) return;
  if (Home.signinAsk(s, c, today())) {
    App.save.write();
    signinPopup(changed);
  }
}

// ---------------------------------------------------------------- 签到弹窗

/** 每次重画都绑定当时的日期。旧按钮、迟到的广告和已关的弹窗不能领新一天的奖励 */
interface DailyPanel {
  body: Node;
  day: number;
  current(): boolean;
  close(): void;
  refresh(): void;
}

/** 底座的弹窗（ui/popup.ts）；每秒看一次：过了零点重画，存档整个换了（云存档拉下来）就关掉 */
function dailyPanel(h: number, title: string, changed: () => void, draw: (panel: DailyPanel) => void, onClose?: () => void): void {
  const save = App.save.data;
  let open = true;
  const p = openPopup({
    w: 680,
    h,
    title,
    onClose: () => {
      open = false;
      onClose?.();
    },
  });
  const body = box('content', p.body);
  let drawnDay = -1;
  const checkDate = (): void => {
    if (!open) return;
    if (App.save.data !== save) {
      p.close();
      changed();
      return;
    }
    if (today() !== drawnDay) {
      refresh();
      changed();
    }
  };
  const refresh = (): void => {
    const day = today();
    drawnDay = day;
    body.destroyAllChildren();
    const current = (): boolean => {
      if (!open) return false;
      checkDate();
      return open && drawnDay === day;
    };
    draw({ body, day, current, close: p.close, refresh });
  };
  refresh();
  tween(p.body).repeatForever(tween(p.body).delay(1).call(checkDate)).start();
}

/** 签到弹窗多高、七天那条轨道一格隔多远、大卡多大 */
const SI_H = 940;
const SI_STEP = 90;
const SI_CARD_W = 600;
const SI_CARD_H = 290;
/** 轨道上的圆：领过的绿、今天的金、没到的浅灰（白图染色） */
const SI_DONE = new Color(88, 196, 72, 255);
const SI_TODAY = new Color(255, 178, 36, 255);
const SI_LATER = new Color(222, 230, 242, 255);
const SI_TRACK = new Color(214, 224, 238, 255);

/** 一个染了色的圆 */
function disc(parent: Node, s: number, c: Color, name: string): Node {
  const n = img(parent, 'kit/circle_white', s, s, name);
  (n.getComponent(Sprite) as Sprite).color = c;
  return n;
}

/** 大卡里一份奖励：大图、下面大字写数量，几样横着排 */
function bigReward(parent: Node, r: Home.Reward, w: number, y: number): void {
  const list = rewardParts(r);
  const cw = Math.min(w / Math.max(1, list.length), 220);
  const is = Math.min(128, cw - 30);
  list.forEach((it, i) => {
    const x = (i - (list.length - 1) / 2) * cw;
    const icon = img(parent, it.icon, is, is, 'icon');
    at(icon, x, y + 14);
    fx.popIn(icon, 0.12 + i * 0.08, 0.3);
    const l = text(parent, it.amount, 44, { color: COLOR.white });
    fit(l, cw - 10, 44, 26);
    at(l.node, x, y - is / 2 - 16);
  });
}

/**
 * 七天签到（docs/01 第 3.1 节；Animal Out 用户 2026-12-10 定的版式：「每日签到的样式也重新排版设计……不要在现有的样式上改来改去」）。
 * 底座的弹窗（白底、直的标题牌），从上往下三段：
 * - 一行小字「已签到 N 天」；下面一条七天的轨道：七个圆串在一根线上，领过的绿圆打勾、线也涂成绿的，今天能领的金圆大一号、外面一圈光在一张一合，
 *   没到的浅灰写天数；第七天不是圆，是一只宝箱（大奖）。每个圆下面小图写那天给什么，七天给什么一眼看全。
 * - 一张大卡：今天能领的是金色卡，背后转着光，上面一颗胶囊「第 N 天 · 今日奖励」（第七天写「大奖」），中间大图大字；
 *   今天领过了换成浅色卡，写「明天再来」和明天给什么，右上角一个大勾。
 * - 按钮：有广告时「领双倍」（黄、带视频图标、最大、在上面、只有它喘气，用户 2026-12-07：看广告的按钮最显眼），下面小一号的绿色「领取」；
 *   没广告只有一颗大的「领取」（喘气）；今天领过了是灰的「已领取」
 */
export function signinPopup(changed: () => void): void {
  const c = App.config.home;
  const s = App.save.data;
  const days = c.signin;
  const offer = new AdOffer('rv_signin_double');
  dailyPanel(
    SI_H,
    tr('UI_SIGNIN'),
    changed,
    (panel) => {
      const { day, body } = panel;
      const can = Home.signinReady(s, day);
      const idx = Home.signinIndex(s, c, day);
      // 这一轮领过的格子：今天还没签的是 idx 前面的，签过了的连今天这格
      const done = can ? idx : idx + 1;
      const n = days.length;
      const top = SI_H / 2;

      // ---- 已签到几天
      const total = text(body, tr('SIGNIN_TOTAL', s.signin.count), 28, { color: COLOR.gray });
      at(total.node, 0, top - 84);

      // ---- 七天的轨道
      const ty = top - 160;
      const x0 = -((n - 1) / 2) * SI_STEP;
      const xs = (i: number): number => x0 + i * SI_STEP;
      at(tint(body, (n - 1) * SI_STEP, 10, SI_TRACK, 'track'), 0, ty);
      if (done > 0) {
        const fw = (Math.min(done, n - 1) - 0) * SI_STEP;
        const fill = tint(body, fw, 10, SI_DONE, 'trackFill');
        at(fill, x0 + fw / 2, ty);
      }
      days.forEach((d, i) => {
        const x = xs(i);
        const last = i === n - 1;
        const today = i === idx && can;
        if (last) {
          // 第七天：宝箱（领过了打勾）
          if (today) {
            const glow = halo(body, 150, true);
            at(glow, x, ty);
          }
          const chest = img(body, 'icon/chest', 92, 92, 'chest');
          at(chest, x, ty + 4);
          if (today) fx.breathe(chest, 0.06, 1.1);
          if (i < done) {
            const ok = disc(body, 40, SI_DONE, 'okDisc');
            at(ok, x + 30, ty - 26);
            at(img(ok, 'kit/ic_check', 28, 28, 'check'), 0, 0);
          }
        } else if (i < done) {
          const d0 = disc(body, 58, SI_DONE, `d${i}`);
          at(d0, x, ty);
          at(img(d0, 'kit/ic_check', 40, 40, 'check'), 0, 0);
          fx.popIn(d0, 0.05 + i * 0.04, 0.2);
        } else if (today) {
          const ring = img(body, 'kit/fx_ring', 104, 104, 'ring');
          (ring.getComponent(Sprite) as Sprite).color = SI_TODAY;
          at(ring, x, ty);
          fx.breathe(ring, 0.12, 1.0);
          const d0 = disc(body, 72, SI_TODAY, `d${i}`);
          setInk(d0, DARK_INK);
          at(d0, x, ty);
          at(text(d0, String(i + 1), 38, { color: COLOR.white }).node, 0, 2);
        } else {
          const d0 = disc(body, 58, SI_LATER, `d${i}`);
          at(d0, x, ty);
          at(text(d0, String(i + 1), 30).node, 0, 2);
        }
        // 圆下面：那天给什么（小图、小字）
        const gift = box(`g${i}`, body);
        at(gift, x, ty - 74);
        // 第七天给的不止一样：一格放不下横排（字叠在一起，真机看过），宝箱下面竖着一样一行（小图 + 数量）；底下是大卡的空角，不压胶囊
        if (last) {
          rewardParts(d).forEach((it, k) => {
            const ry = 16 - k * 34;
            at(img(gift, it.icon, 30, 30, `i${k}`), -24, ry);
            const l = text(gift, it.amount, 24, { align: 'left' });
            fit(l, 60, 24, 16);
            at(l.node, -6, ry);
          });
        } else drawReward(gift, d, SI_STEP - 4, 44, 0);
        if (i < done) opacity(gift).opacity = 120;
      });

      // ---- 大卡
      // 大卡的上沿（连骑在上面的胶囊）离奖励的数字留一点
      const cy = ty - 74 - 44 - 14 - 28 - SI_CARD_H / 2 - 16;
      const card = slice(body, can ? 'kit/cell_gold' : 'kit/row', SI_CARD_W, SI_CARD_H, 'card');
      at(card, 0, cy);
      const shown = can ? days[idx] : days[(idx + 1) % n];
      if (can) {
        const glow = halo(card, 360, true);
        at(glow, 0, -6);
      }
      const big = (can ? idx : (idx + 1) % n) === n - 1;
      const capLabel = can ? (big ? tr('SIGNIN_BIG') : `${tr('UI_SIGNIN_DAY', idx + 1)} · ${tr('SIGNIN_TODAY')}`) : tr('DAILY_TOMORROW');
      // 胶囊骑在卡的上沿
      // 红色的牌子、白字（用户 2026-12-10：「不显示今日奖励这一行字」；原来的胶囊是半透明的，压在白底上像个缺口、字看不清）
      const cap = slice(card, 'kit/tag_red', 400, 64, 'cap');
      setInk(cap, DARK_INK);
      const capText = text(cap, capLabel, 30);
      fit(capText, 356, 30, 18);
      at(capText.node, 0, 2);
      at(cap, 0, SI_CARD_H / 2 + 2);
      const holder = box('reward', card);
      bigReward(holder, shown, SI_CARD_W - 60, -6);
      if (!can) {
        opacity(holder).opacity = 150;
        const ok = disc(card, 76, SI_DONE, 'done');
        at(ok, SI_CARD_W / 2 - 40, SI_CARD_H / 2 - 40);
        at(img(ok, 'kit/ic_check', 52, 52, 'check'), 0, 0);
        fx.popIn(ok, 0.1, 0.25);
      }

      // ---- 按钮
      const by = cy - SI_CARD_H / 2 - 92;
      if (!can) {
        const gray = button(body, { color: 'gray', w: 400, h: 100, label: tr('UI_CLAIMED') });
        gray.setEnabled(false);
        at(gray.node, 0, by);
        return;
      }
      let busy = false;
      const claim = (doubled: boolean): void => {
        if (!panel.current()) return;
        const got = Home.claimSignin(s, c, today(), doubled, idx, day);
        if (!got) return panel.refresh();
        // 签到天数的成就（docs/01 第 4.14 节）
        Honors.check();
        App.save.write();
        panel.close();
        changed();
        rewardPopup(gotItems(got), { onClose: changed, fly: got.coins > 0 });
      };
      if (!offer.on()) {
        const take = button(body, { color: 'green', w: 440, h: 112, label: tr('UI_CLAIM'), onTap: () => !busy && claim(false) });
        at(take.node, 0, by);
        fx.breathe(take.node, 0.04, 1.2);
        return;
      }
      // 看广告送东西的那颗最突出（用户 2026-12-07）：最大、在上面、只有它喘气
      const dbl = button(body, {
        color: 'yellow',
        w: 480,
        h: 112,
        icon: 'kit/ic_video',
        label: tr('SIGNIN_CLAIM_X2'),
        onTap: async () => {
          if (busy || !panel.current()) return;
          busy = true;
          const ok = await watchAd('rv_signin_double');
          busy = false;
          if (ok) claim(true);
        },
      });
      at(dbl.node, 0, by);
      fx.breathe(dbl.node, 0.04, 1.2);
      const take = button(body, { color: 'green', w: 300, h: 84, label: tr('UI_CLAIM'), fontSize: 34, onTap: () => !busy && claim(false) });
      at(take.node, 0, by - 124);
    },
    () => offer.end(),
  );
}
