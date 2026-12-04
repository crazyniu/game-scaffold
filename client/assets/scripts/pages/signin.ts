// 七日签到弹窗（docs/01）：7 天格子，今天高亮，领过的打勾；
// 「领取」或「看广告双倍领取」（宝箱则多开一个）；先领后看广告也能翻倍，每天一次。
import { Node, tween } from 'cc';
import type { SignInDay } from '../core/config';
import * as SignIn from '../core/meta/signIn';
import { Rng } from '../core/rng/rng';
import { App } from '../services/app';
import { now, today } from '../services/clock';
import * as fx from '../ui/fx';
import { tr } from '../ui/i18n';
import { at, button, fmt, img, slice, text } from '../ui/kit';
import { openPopup, popupCount } from '../ui/popup';
import { AdOffer, PrizeItem, cardItem, rewardPopup, watchAd } from '../ui/popups';
import { ui } from '../ui/shell';

const rng = new Rng(Date.now() >>> 0);

function dayIcon(d: SignInDay): [string, string] {
  if (d.bigChest) return ['icon/chest_daily_open', tr('SIGNIN_BIG_CHEST')];
  if (d.chest) return ['icon/chest', tr('SIGNIN_CHEST')];
  if (d.coins) return ['icon/coin', fmt(d.coins)];
  if (d.wheel) return ['icon/entry_wheel', `+${d.wheel}`];
  if (d.skill) return ['icon/skill_shuffle', `×${d.skill}`];
  return ['icon/gift', ''];
}

function items(r: SignIn.SignInResult): PrizeItem[] {
  const out: PrizeItem[] = [];
  if (r.coins) out.push({ icon: 'icon/coin', amount: fmt(r.coins) });
  if (r.wheel) out.push({ icon: 'icon/entry_wheel', amount: `+${r.wheel}` });
  for (const s of r.skills) if (s) out.push({ icon: `icon/skill_${s}`, amount: '×1' });
  for (const c of r.cards) out.push(cardItem(c));
  if (r.unlimited) out.push({ icon: 'icon/heart_inf', amount: tr('UI_MINUTES', Math.round(r.unlimited / 60)) });
  return out;
}

/** 翻倍以后的合计减掉先领的那份 = 这次多给的 */
function extraOf(total: SignIn.SignInResult, first: SignIn.SignInResult): SignIn.SignInResult {
  return {
    ...total,
    coins: total.coins - first.coins,
    wheel: total.wheel - first.wheel,
    skills: total.skills.slice(first.skills.length),
    cards: total.cards.slice(first.cards.length),
    unlimited: total.unlimited - first.unlimited,
  };
}

/** 自动弹过签到的那一天（每天只自动弹一次；关掉没领的，从主页入口再领） */
let autoDay = 0;

/** 打开游戏（或隔天切回来）停在主页、今天还没签到：自动弹一次（docs/01 第 4.6 节）。机器人代打不弹；有别的弹窗开着就不抢，下次回主页再说 */
export function autoSignIn(): void {
  if (App.flags.autoplay || ui.currentName !== 'home' || popupCount() > 0) return;
  const day = today();
  if (autoDay === day || !App.featureOpen('signin') || !SignIn.canClaim(App.save.data, day)) return;
  autoDay = day;
  signInPopup(() => ui.refresh());
}

/** 换成了云端的存档（弹窗跟着关了）：新存档今天没签的话再弹一次 */
export function resetAutoSignIn(): void {
  autoDay = 0;
}

export function signInPopup(changed: () => void): void {
  const s = App.save.data;
  const eco = App.config.eco;
  const days = eco.signInDays;
  // 「看广告领双倍」的曝光：弹窗打开到关掉算一次（领取后恭喜获得里的那个双倍按钮是同一次，不另记）
  const offer = new AdOffer('rv_signin_double');
  const p = openPopup({ w: 680, h: 650, title: tr('UI_SIGNIN'), onClose: () => offer.end() });
  // 弹窗按打开那天画；开着过了零点就按新的一天重开（不然显示第 7 天、点了按第 1 天算，「明天再来」也一直灰着）
  const openDay = today();
  const can = SignIn.canClaim(s, openDay);
  const next = SignIn.nextIndex(s, eco);
  const reopen = (): void => {
    p.close();
    signInPopup(changed);
  };
  tween(p.root)
    .repeatForever(
      tween(p.root)
        .delay(1)
        .call(() => {
          if (!claimed && !watching && today() !== openDay) reopen();
        }),
    )
    .start();
  const claimedThisRound = can ? next : next === 0 ? days.length : next;
  const cells: Node[] = [];
  days.forEach((d, i) => {
    const big = i === days.length - 1;
    const col = i % 4;
    const row = Math.floor(i / 4);
    const w = big ? 300 : 140;
    const cell = slice(p.body, i === next && can ? 'kit/cell_gold' : 'kit/row', w, 180, `day${i}`);
    // 上排 4 格；下排 3 格，第 7 天占两格宽。两排上下留的空一样
    at(cell, big ? 152 : row === 0 ? (col - 1.5) * 152 : -228 + col * 152, row === 0 ? 185 : -11);
    const lbl = text(cell, tr('UI_SIGNIN_DAY', i + 1), 26);
    at(lbl.node, 0, 64);
    const [icon, amount] = dayIcon(d);
    // 第 7 天的大宝箱往下放一点、小一号：原来 120 顶到了上面的「第 7 天」
    const ic = img(cell, icon, big ? 104 : 84, big ? 104 : 84, 'icon');
    at(ic, 0, big ? -4 : 4);
    if (amount) at(text(cell, amount, 26).node, 0, -62);
    if (i < claimedThisRound) {
      const ok = img(cell, 'kit/ic_check', 70, 70, 'check');
      at(ok, 0, 0);
      fx.popIn(ok, 0.1 + i * 0.04, 0.2);
    }
    cells.push(cell);
  });
  // 这一版没有广告时没有「看广告领双倍」，只有「领取」
  const hasAds = can && offer.on();
  /** viaAd：看完广告来领的，记在打开那天（广告跨零点播完也照原来的签到给，不当成新的一天） */
  const claim = (doubled: boolean, viaAd = false) => {
    if (!viaAd && today() !== openDay) return reopen();
    const day = openDay;
    const r = SignIn.claim(s, eco, App.config.cards, rng, day, now(), doubled);
    if (!r) return;
    claimed = true;
    App.save.write();
    p.close();
    changed();
    const its = items(r);
    let doubledPrize: SignIn.SignInResult | null = null;
    rewardPopup(its, {
      onClose: changed,
      double: doubled || !hasAds
        ? undefined
        : {
            label: tr('UI_CLAIM_DOUBLE'),
            onTap: async () => {
              if (!(await watchAd('rv_signin_double'))) return false;
              // 日期用领取那一刻的：广告跨零点播完，翻倍还是记在这条签到上（重新读日期会被当成「次日可领」拒掉，看了广告没奖励）
              doubledPrize = SignIn.doubleToday(s, eco, App.config.cards, rng, day, now(), r);
              if (!doubledPrize) return false;
              App.save.write();
              return true;
            },
            after: () => {
              // 只写这次多给的那一份（doubleToday 返回的是两次加起来的，写成合计会让人以为又给了一遍）
              if (doubledPrize) rewardPopup(items(extraOf(doubledPrize, r)), { onClose: changed });
            },
          },
    });
  };
  // 领取那一排：这一版有广告时「领取」+「看广告双倍」，没有时只有「领取」
  let claimed = false;
  let watching = false;
  const makeRow = (): void => {
    const c = button(p.body, { color: 'green', w: hasAds ? 300 : 400, h: 100, label: tr('UI_CLAIM'), onTap: () => claim(false) });
    at(c.node, hasAds ? -160 : 0, -215);
    fx.breathe(c.node, 0.04, 1.2);
    if (!hasAds) return;
    const d = button(p.body, {
      color: 'yellow',
      w: 300,
      h: 100,
      icon: 'kit/ic_video',
      label: tr('UI_CLAIM_DOUBLE'),
      onTap: async () => {
        if (watching) return;
        watching = true;
        const ok = await watchAd('rv_signin_double');
        watching = false;
        if (ok) claim(true, true);
      },
    });
    at(d.node, 160, -215);
  };
  if (can) {
    makeRow();
  } else {
    // 今天领过了：同一个位置放一个灰色、点不了的按钮（原来只有一行字，看着像空着）
    const done = button(p.body, { color: 'gray', w: 400, h: 100, label: tr('UI_CLAIMED') });
    done.setEnabled(false);
    at(done.node, 0, -215);
  }
}
