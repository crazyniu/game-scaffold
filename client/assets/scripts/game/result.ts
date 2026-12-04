// 过关结算页（docs/09 第 8 节「结算」）。背景压暗，一张白色卡片装下全部内容：标题带骑在卡片上沿、三颗星在标题带上面；
// 卡片里从上到下是星级说明 → 宝箱 → 金币 → 其它奖励（一格一个）→ 按钮（领双倍 · 下一关）。左上角返回键回主页。
// 演出一样一样来、都是小动作：卡片弹出 → 标题带 → 三颗星依次点亮 → 宝箱晃一下打开 → 金币数字滚动、奖励依次弹出 → 按钮出现。
// 闪白、彩纸炮、烟花、屏幕震只在局内过关那一下放一次（gameView.celebrate），这里不再来第二遍。点任意处跳到最终状态。
// 三颗星按成绩亮（docs/01 第 4.4 节）：一个道具都没用三颗；没拿到的星位留着、是灰的。
import { Label, Node, Sprite, Tween, UITransform, Vec3, tween } from 'cc';
import * as Settle from '../core/meta/settle';
import { App } from '../services/app';
import { buzz, sfx } from '../services/audio';
import { BANNER_GAP, bannerTop, hideBanner, showBanner } from '../ui/banner';
import * as fx from '../ui/fx';
import { tr } from '../ui/i18n';
import { at, box, Btn, button, COLOR, fit, img, keyButton, lazyImg, LIGHT_INK, onTap, opacity, plate, setImg, setInk, slice, text, textWidth, tint } from '../ui/kit';
import { AdOffer, cardItem, prizeCell, PrizeItem, watchAd } from '../ui/popups';
import { Screen } from '../ui/screen';
import { Page } from '../ui/shell';
import * as Flow from './flow';
import { kindTag, levelKind } from './levelKind';

// ---- 版面（设计单位）。卡片里的东西都从卡片上沿往下排
const CARD_W = 650;
const RIBBON_W = 690;
const RIBBON_H = 170;
/** 三颗星的中心离卡片上沿多高：两边的、中间的（中间那颗大一圈、高一点） */
const STAR_Y = [122, 158, 122];
const STAR_SIZE = [120, 150, 120];
const STAR_X = 168;
/** 整组（星星顶到卡片底）比卡片高出多少 */
const STAR_TOP = STAR_Y[1] + STAR_SIZE[1] / 2;
const CHEST = 190;
const COIN_ICON = 84;
const COIN_ROW = 96;
const TILE_W = 128;
const TILE_H = 150;
const TILE_GAP = 12;
const BTN_H = 116;
const BTN_GAP = 18;
/** 卡片左右、底下的留白 */
const PAD = 32;
/** 宝箱背后那圈淡光亮起来以后的不透明度（0–255） */
const RAYS_ON = 110;
/** 演出没播完时按钮的不透明度（淡着，表示还不能点） */
const BTN_WAIT = 95;

const V = (x: number, y = x) => new Vec3(x, y, 1);

export class ResultPage extends Page {
  private d!: Flow.WinData;
  private content!: Node;
  private skipTo: (() => void) | null = null;

  /** 演出播完：连击送的卡、宝箱开出的卡依次翻面；机器人代打时翻完自己进下一关 */
  private reveal(): void {
    const d = this.d;
    Flow.revealPending(d.cards.splice(0), () => Flow.autoNext(d));
  }

  build(root: Node): void {
    this.layers();
    onTap(root, () => this.skipTo?.(), { press: 0, sound: null });
  }

  /** 背景和装内容的一层 */
  private layers(): void {
    this.node.destroyAllChildren();
    lazyImg(this.node, 'bg/home', Screen.W * 1.02, Math.max(Screen.H, Screen.W * 1.5));
    this.content = box('content', this.node, Screen.W, Screen.H);
  }

  override back(): boolean {
    this.leave(false);
    return false;
  }

  /** 离开结算页（下一关、返回键、系统返回同一个门槛）：演出还没播完就先跳到最终状态、开始翻卡，播完了才走 */
  private leave(next: boolean): void {
    if (this.skipTo) this.skipTo();
    else void Flow.afterResult(this.d, next);
  }

  override hide(): void {
    hideBanner();
    this.skipTo = null;
    this.offer.end();
  }

  /** 演出没播完的不重排（播完了就行） */
  override canRelayout(): boolean {
    return this.skipTo === null;
  }

  /** 窗口变了：直接画成演出播完的样子，卡片不再翻一遍 */
  override relayout(): boolean {
    hideBanner();
    this.layers();
    this.draw(true);
    return true;
  }

  /** 「领双倍」的曝光：从打开到离开算一次，演出播完、窗口变了重排都不另算 */
  private offer = new AdOffer('rv_double_coin');
  /** 双倍领过了 */
  private doubled = false;
  /** 连击送的、宝箱开出的卡（翻卡时 d.cards 会清空，奖品格子照这份画） */
  private cards: Flow.WinData['cards'] = [];

  /** 「领双倍」一直出、不看广告拉没拉到：广告来了没了这一页不用动 */
  override adsChanged(): void {}

  override show(arg?: unknown): void {
    this.offer.end();
    this.d = arg as Flow.WinData;
    this.doubled = false;
    this.cards = this.d.cards.slice();
    this.draw(false);
  }

  /** still = 不演，直接是演出播完的样子（窗口变了重排） */
  private draw(still: boolean): void {
    const d = this.d;
    const r = d.result;
    this.content.destroyAllChildren();
    const c = this.content;
    const cfg = App.config.ui.win;
    const T = (k: string) => Number(cfg[k] ?? 0);
    const got = d.stars ? d.stars.stars : 3;
    const kind = levelKind(d.level);

    // ---- 其它奖励：宝箱开出的技能 / 安慰金币、首次三星、收藏卡、每日首胜的无限生命。一样一格（图标 + 数字，不写明细）
    const prizes: PrizeItem[] = [];
    const chestPrize = d.chest;
    if (chestPrize && chestPrize.kind === 'skill' && chestPrize.skill) prizes.push({ icon: `icon/skill_${chestPrize.skill}`, amount: '×1' });
    if (chestPrize && chestPrize.kind === 'coins') prizes.push({ icon: 'icon/gift', amount: `+${chestPrize.coins}` });
    const f3 = d.stars?.first3;
    if (f3) {
      prizes.push({ icon: 'icon/first3', amount: `+${f3.coins}` });
      for (const id of f3.skills) prizes.push({ icon: `icon/skill_${id}`, amount: '×1' });
    }
    for (const card of this.cards) prizes.push(cardItem(card));
    if (r.first_win) prizes.push({ icon: 'icon/heart_inf', amount: tr('UI_MINUTES', Math.round(r.unlimited / 60)) });

    // ---- 卡片里各行的位置（离卡片上沿，往下为负）
    let y = -RIBBON_H / 2;
    const noteY = y - 34;
    y = noteY - 20;
    const chestY = y - 26 - CHEST / 2;
    y = chestY - CHEST / 2;
    const coinY = y - 12 - COIN_ROW / 2;
    y = coinY - COIN_ROW / 2;
    const tilesY = y - 14 - TILE_H / 2;
    if (prizes.length > 0) y = tilesY - TILE_H / 2;
    const btnY = y - 28 - BTN_H / 2;
    const cardH = -(btnY - BTN_H / 2 - PAD);
    // 整组（星星顶到卡片底）在顶上安全区和底下之间居中。横幅拉到了、放得下才放、才给它留位置；没拉到、卡片太高都不放
    const hi = Screen.top - 16;
    const bn = bannerTop(d.level);
    const banner = bn !== null && hi - (bn + BANNER_GAP) >= STAR_TOP + cardH ? bn : null;
    if (banner !== null) showBanner('bn_result');
    else hideBanner();
    const lo = banner ?? Screen.bottom;
    const cardTop = Math.min(hi - STAR_TOP, (hi + lo + BANNER_GAP) / 2 + (STAR_TOP + cardH) / 2 - STAR_TOP);
    const top = cardH / 2;

    // ---- 压暗 + 卡片。卡片后面垫一层特效（三星的彩纸落在卡片后面，不盖住卡片里的东西）
    const dim = tint(c, Screen.W, Screen.H * 1.2, COLOR.dim, 'dim');
    const behind = box('fxBehind', c);
    const card = box('card', c, CARD_W, cardH);
    at(card, 0, cardTop - cardH / 2);
    setInk(card, LIGHT_INK);
    slice(card, 'skin/f_popup', CARD_W, cardH, 'frame');

    // 标题带 + 三颗星（灰色星位先在，金星后亮）
    const ribbon = plate(card, 'skin/f_ribbon', RIBBON_W, RIBBON_H, 'ribbon');
    at(ribbon, 0, top);
    const title = text(ribbon, tr('WIN_TITLE'), 70);
    at(title.node, 0, 12);
    fit(title, 450, 70, 40);
    const starPos: [number, number][] = [0, 1, 2].map((i) => [(i - 1) * STAR_X, top + STAR_Y[i]]);
    const stars: Node[] = [];
    for (let i = 0; i < 3; i++) {
      const slot = img(card, 'icon/star', STAR_SIZE[i], STAR_SIZE[i], 'slot');
      at(slot, starPos[i][0], starPos[i][1]);
      (slot.getComponent(Sprite) as Sprite).grayscale = true;
      opacity(slot).opacity = 120;
      const st = img(card, 'icon/star', STAR_SIZE[i], STAR_SIZE[i], 'star');
      at(st, starPos[i][0], starPos[i][1]);
      stars.push(st);
    }
    // 星级说明：三星「完美」（强调色），没到三星告诉怎么拿
    const note = text(card, tr(got >= 3 ? 'RESULT_PERFECT' : 'RESULT_TRY_3STAR'), 30, got >= 3 ? { color: COLOR.yellow } : {});
    at(note.node, 0, top + noteY);
    fit(note, CARD_W - 2 * PAD - 20, 30, 22);

    // 宝箱：背后一圈慢慢转的淡光（打开以后才亮）。宝箱图是箱底对齐的（开盖后盖子往上长），节点往上挪一点，箱体才在正中
    const rays = fx.rays(card, CHEST * 1.75);
    at(rays, 0, top + chestY);
    const raysOp = opacity(rays);
    const chest = img(card, d.chest ? 'icon/chest' : 'icon/chest_open', CHEST, CHEST, 'chest');
    const chestC = top + chestY + CHEST * 0.09;
    at(chest, 0, chestC);

    // 金币一行：（难关、超难关的小牌子）+ 图标 + 数字，整行居中；宽度按最后会跳到的数（翻倍后）量，数字滚动时不左右晃
    const coinRow = box('coins', card, 10, COIN_ROW);
    at(coinRow, 0, top + coinY);
    let coinLabel: Label | null = null;
    let coinIcon: Node | null = null;
    if (r.rewarded) {
      const eco0 = App.config.eco;
      coinLabel = text(coinRow, `+${r.coins * eco0.adCoinMultiplier}`, 68, { align: 'left' });
      const numW = Math.max(70, textWidth(coinLabel));
      coinLabel.string = '+0';
      const tag = kind !== 'normal' ? kindTag(coinRow, kind, 46) : null;
      const tagW = tag ? (tag.getComponent(UITransform) as UITransform).width + 14 : 0;
      let x = -(tagW + COIN_ICON + 12 + numW) / 2;
      if (tag) {
        at(tag, x + (tagW - 14) / 2, 0);
        x += tagW;
      }
      coinIcon = img(coinRow, 'icon/coin', COIN_ICON, COIN_ICON, 'icon');
      at(coinIcon, x + COIN_ICON / 2, 0);
      at(coinLabel.node, x + COIN_ICON + 12, 0);
    } else {
      // 今天重玩的奖励领完了：金币那一行换成一句话
      const l = text(coinRow, tr('UI_REPLAY_NO_REWARD'), 34);
      fit(l, CARD_W - 2 * PAD - 20, 34, 22);
    }

    // 其它奖励：浅蓝格子一排，居中；多了（首次三星 + 技能 + 几张卡）整排等比缩小
    const rowW = prizes.length * TILE_W + Math.max(0, prizes.length - 1) * TILE_GAP;
    const rowK = Math.min(1, (CARD_W - 2 * PAD) / Math.max(1, rowW));
    // 格子的底从一开始就在（卡片不空着一截），里面的奖品等宝箱开了再一个个弹出来
    const cells = prizes.map((it, i) => {
      const tile = slice(card, 'kit/row', TILE_W, TILE_H, 'tile');
      at(tile, (-rowW / 2 + TILE_W / 2 + i * (TILE_W + TILE_GAP)) * rowK, top + tilesY);
      tile.setScale(rowK, rowK, 1);
      // 图标 + 数量比格子的中线低一点（prizeCell 的图标偏上），挪回正中
      return at(prizeCell(tile, it, 92), 0, it.rarity ? 0 : 6);
    });

    // 特效层在卡片最上面（坐标和卡片一致）
    const fxl = box('fx', card);

    // ---- 按钮：领双倍（黄，看广告；今天重玩奖励领完、这一版没有广告、已经领过时没有）· 下一关（绿）。左上角返回键回主页。
    // 不放分享键（只留微信右上角菜单的转发）
    const s = App.save.data;
    const eco = App.config.eco;
    const canDouble = () => !this.doubled && r.rewarded && r.coins > 0 && this.offer.on();
    let rowHasDouble = canDouble();
    let row: Btn[] = [];
    const makeRow = (withDouble: boolean): Btn[] => {
      const inner = CARD_W - 2 * PAD;
      const next = (w: number) => button(card, { color: 'green', w, h: BTN_H, label: tr('UI_NEXT_LEVEL'), fontSize: 48, onTap: () => this.leave(true) });
      if (!withDouble) {
        const b = next(Math.min(inner, 420));
        at(b.node, 0, top + btnY);
        return [b];
      }
      const bw = (inner - BTN_GAP) / 2;
      const dbl = button(card, {
        color: 'yellow',
        w: bw,
        h: BTN_H,
        icon: 'kit/ic_video',
        label: tr('WIN_DOUBLE'),
        fontSize: 44,
        onTap: async () => {
          if (this.doubled) return;
          if (!(await watchAd('rv_double_coin'))) return;
          if (this.doubled) return;
          this.doubled = true;
          const extra = Settle.doubleCoins(s, eco, r);
          App.save.write();
          if (coinLabel && coinLabel.isValid) {
            fx.countUp(coinLabel, r.coins, r.coins + extra, 0.5, (v) => `+${v}`);
            fx.punch(coinRow, 1.18, 0.3);
          }
          sfx('coins');
          // 领过了：这一排只剩「下一关」
          syncRow();
        },
      });
      const b = next(bw);
      at(dbl.node, -(bw + BTN_GAP) / 2, top + btnY);
      at(b.node, (bw + BTN_GAP) / 2, top + btnY);
      return [dbl, b];
    };
    row = makeRow(rowHasDouble);
    /** 领过双倍以后走这里收起「领双倍」；演出中不换（按钮还淡着、点不了），播完（settle）再补一次 */
    const syncRow = () => {
      if (this.skipTo !== null || !this.node.isValid) return;
      const want = canDouble();
      if (want === rowHasDouble) return;
      for (const b of row) b.node.destroy();
      row = makeRow(want);
      rowHasDouble = want;
      fx.breathe(row[0].node, 0.03, 1.4);
    };
    const key = Screen.cap ? 76 : 88;
    const home = keyButton(c, 'blue', 'kit/ic_back', key, () => this.leave(false));
    at(home, Screen.left + 24 + key / 2, Screen.headY);
    home.name = 'home';
    // 演出中按钮先淡着摆在那里（卡片不空一截），上面盖一块挡板：点它和点别处一样是跳过演出。
    // 演出播完挡板撤掉、按钮亮起来，返回键这时才出现——连击送的卡、宝箱开出的卡翻面之前走不掉
    const shield = box('shield', card, CARD_W, BTN_H + 2 * PAD);
    at(shield, 0, top + btnY);
    onTap(shield, () => this.skipTo?.(), { press: 0, sound: null });
    const first = row.map((b) => b.node);

    // ---- 演出时间表（game_ui.json 的 win；docs/09 第 8 节）
    const settle = () => {
      this.skipTo = null;
      for (const n of [dim, card, ribbon, ...stars, chest, coinRow, ...cells, ...first, home]) fx.stop(n);
      Tween.stopAllByTarget(raysOp);
      opacity(dim).opacity = 255;
      card.setScale(1, 1, 1);
      opacity(card).opacity = 255;
      ribbon.setScale(1, 1, 1);
      opacity(ribbon).opacity = 255;
      stars.forEach((st, i) => {
        st.setScale(1, 1, 1);
        opacity(st).opacity = i < got ? 255 : 0;
      });
      chest.setScale(1, 1, 1);
      chest.angle = 0;
      if (d.chest) setImg(chest, 'icon/chest_open', CHEST, CHEST);
      raysOp.opacity = d.chest ? RAYS_ON : 0;
      coinRow.setScale(1, 1, 1);
      if (coinLabel) coinLabel.string = `+${this.doubled ? r.coins * eco.adCoinMultiplier : r.coins}`;
      for (const n of cells) n.setScale(1, 1, 1);
      if (shield.isValid) shield.destroy();
      for (const b of first) {
        if (!b.isValid) continue;
        b.setScale(1, 1, 1);
        opacity(b).opacity = 255;
      }
      home.active = true;
      opacity(home).opacity = 255;
      if (row[0].node.isValid) fx.breathe(row[0].node, 0.03, 1.4);
      syncRow();
    };
    if (still) {
      settle();
      return;
    }
    this.skipTo = () => {
      settle();
      this.reveal();
    };
    const live = () => this.skipTo !== null;

    // 1. 背景压暗，卡片弹出来
    opacity(dim).opacity = 0;
    tween(opacity(dim)).to(0.18, { opacity: 255 }).start();
    card.setScale(0.72, 0.72, 1);
    opacity(card).opacity = 0;
    tween(opacity(card)).to(0.12, { opacity: 255 }).start();
    tween(card).to(T('cardIn'), { scale: V(1) }, { easing: 'backOut' }).start();
    sfx('win');

    // 2. 标题带弹出
    ribbon.setScale(0.4, 0.4, 1);
    opacity(ribbon).opacity = 0;
    tween(opacity(ribbon)).delay(T('ribbonAt')).to(0.1, { opacity: 255 }).start();
    tween(ribbon).delay(T('ribbonAt')).to(0.24, { scale: V(1) }, { easing: 'backOut' }).start();

    // 3. 三颗星在星位上依次弹出来：do、mi、sol，一颗比一颗高；没拿到的那颗星位留灰的，不弹、不响
    stars.forEach((st, i) => {
      opacity(st).opacity = 0;
      if (i >= got) return;
      const [sx, sy] = starPos[i];
      fx.delay(c, T('starAt') + i * T('starGap'), () => {
        if (!live()) return;
        st.setScale(0.2, 0.2, 1);
        opacity(st).opacity = 255;
        tween(st)
          .to(0.16, { scale: V(1.28) }, { easing: 'quadOut' })
          .call(() => {
            if (!live()) return;
            fx.ring(fxl, sx, sy, 60, 200, COLOR.yellow, 0.35);
            fx.sparkle(fxl, sx, sy, 8, 100, COLOR.yellow, 30);
            sfx('star');
            sfx('hit', [0, 2, 3][i] ?? 3, 0.8);
            buzz('light');
            // 三颗全拿到：最后一颗落位时从星星后面撒一把彩纸（这一页只有这一处，落在卡片后面）
            if (i === 2) fx.confetti(behind, 0, cardTop + STAR_Y[1], 40, 360);
          })
          .to(0.14, { scale: V(1) }, { easing: 'backOut' })
          .start();
      });
    });

    // 4. 宝箱晃两下打开：一团柔光、几颗火花，背后的淡光亮起来
    const shakeAt = T('chestAt');
    const openAt = d.chest ? shakeAt + T('chestShake') : shakeAt;
    raysOp.opacity = 0;
    if (d.chest) {
      const q = T('chestShake') / 4;
      tween(chest)
        .delay(shakeAt)
        .to(q, { angle: 6 })
        .to(q, { angle: -7 })
        .to(q, { angle: 5 })
        .to(q, { angle: 0, scale: V(1.14) })
        .call(() => {
          if (!live()) return;
          setImg(chest, 'icon/chest_open', CHEST, CHEST);
          fx.glowPop(fxl, 0, top + chestY, CHEST * 2.1, COLOR.yellow, 0.4, 210);
          fx.sparkle(fxl, 0, top + chestY, 12, 170, COLOR.yellow, 36);
          buzz('medium');
          sfx('chest');
        })
        .to(0.2, { scale: V(1) }, { easing: 'backOut' })
        .start();
      tween(raysOp).delay(openAt).to(0.3, { opacity: RAYS_ON }).start();
    }

    // 5. 金币从宝箱里飞到金币图标上，数字滚动，滚完弹一下
    if (r.rewarded && coinLabel && coinIcon) {
      const label = coinLabel;
      const icon = coinIcon;
      const roll = T('coinsRoll');
      const coinAt = T('coinsAt');
      // 金币图标在卡片里的位置（特效层和卡片同一个原点）
      const lp = { x: coinRow.position.x + icon.position.x, y: coinRow.position.y + icon.position.y };
      fx.delay(c, coinAt, () => {
        if (!live()) return;
        for (let i = 0; i < 6; i++) {
          const cn = img(fxl, 'icon/coin', 46, 46, 'flyCoin');
          at(cn, (Math.random() - 0.5) * 70, top + chestY + (Math.random() - 0.5) * 40);
          fx.flyArc(cn, lp.x, lp.y, 0.3 + i * 0.04, 50, 'quadIn', () => {
            cn.destroy();
            if (i % 2 === 0) sfx('coin');
            if (icon.isValid) fx.punch(icon, 1.22, 0.14);
          });
        }
      });
      fx.countUp(label, 0, r.coins, roll, (v) => `+${v}`, coinAt + 0.2);
      fx.delay(c, coinAt + 0.2 + roll, () => live() && fx.punch(coinRow, 1.16, 0.24));
    }

    // 6. 其它奖励一个个弹进格子里
    cells.forEach((n, i) => fx.popIn(n, openAt + 0.12 + i * 0.08, 0.24));

    // 7. 按钮亮起来、弹一下，返回键出现
    for (const b of first) opacity(b).opacity = BTN_WAIT;
    home.active = false;
    fx.delay(c, T('buttonsAt'), () => {
      if (!live()) return;
      for (const b of first) {
        tween(opacity(b)).to(0.16, { opacity: 255 }).start();
        fx.punch(b, 1.06, 0.2);
      }
      home.active = true;
      fx.fadeIn(home, 0.2);
    });
    // 收尾：挡板撤掉，连击送的卡、宝箱开出的卡翻面；之后点击不再跳。主按钮（有「领双倍」时是它）轻轻呼吸
    fx.delay(c, T('buttonsAt') + 0.25, () => {
      if (!live()) return;
      this.skipTo = null;
      if (shield.isValid) shield.destroy();
      if (row[0].node.isValid) fx.breathe(row[0].node, 0.03, 1.4);
      syncRow();
      this.reveal();
    });
  }
}
