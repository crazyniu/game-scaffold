// In-game achievements page (scaffold #26, docs/01 §4.14, docs/09 §7): a full page from a home key (`achievements` in `side`)
// and from the profile page's achievements cell. Same look as the other sub-pages (page background, frosted panels, scaffold widgets).
// One wide row per achievement: icon, name, what to do, progress bar, reward icons, and on the right a green breathing "Claim"
// (done, reward not taken), a check (claimed), or grey "In progress". Claimable rows first. The list runs to the bottom screen edge.
// Rules in core/meta/achievements.ts; reporting to Game Center / Play Games stays in game/honors.ts (honor tiers are in-game only).
import { Node, Sprite } from 'cc';
import * as Achievements from '../core/meta/achievements';
import type { AchievementDef } from '../core/meta/achievements';
import { Rng } from '../core/rng/rng';
import { achievementName, facts } from '../game/honors';
import { App } from '../services/app';
import { sfx } from '../services/audio';
import { now } from '../services/clock';
import * as fx from '../ui/fx';
import { bottomPad, contentW, boardCell, boardPanel, pageBg } from '../ui/parts';
import { tr } from '../ui/i18n';
import { at, button, Capsule, COLOR, fit, fmtCoins, img, INK, progressBar, text } from '../ui/kit';
import { prizeCoins, prizeItems, rewardPopup } from '../ui/popups';
import { Screen } from '../ui/screen';
import type { Scroller } from '../ui/scroll';
import { enterStagger, headBottom, Page, pageHead, pageScroller, ui } from '../ui/shell';

/** Row height, gap between rows, side margin */
const ROW_H = 176;
const GAP = 14;
/** Summary panel at the top ("Done 4/13" + bar) */
const SUM_H = 120;
const ICON = 112;
const BTN_W = 168;

/** Icon per achievement kind (each game swaps in its own) */
const KIND_ICON: Record<Achievements.Kind, string> = {
  level: 'icon/entry_levels',
  released: 'icon/task_win',
  clean: 'icon/task_combo',
  combo: 'icon/task_combo',
  collection: 'icon/tab_collect',
  signin: 'icon/gift',
  tool: 'icon/skill_hint',
  honor: 'clay/ic_rank',
};

const LIST_TOP = (): number => headBottom(true) - 8;

export class AchievementsPage extends Page {
  private coins!: Capsule;
  private list!: Scroller;
  /**
   * Rows on screen with the state each was drawn in. A claim or a refresh rebuilds only the rows whose state changed, in place:
   * rebuilding the whole list on every claim (and again when the reward popup closed) stuttered on phones (Animal Out #241).
   * The order is settled by a full draw (page shown, or an achievement newly reached)
   */
  private rows: { def: AchievementDef; node: Node; state: string; y: number }[] = [];
  private doneCount = -1;

  build(root: Node): void {
    pageBg(root);
    this.coins = pageHead(root, tr('ACH_TITLE'), { coins: true, plate: false }) as Capsule;
    this.list = pageScroller(root, Screen.innerW, [this.coins.node], LIST_TOP()).list;
  }

  override show(): void {
    this.draw();
    enterStagger(this.list.content.children.slice(0, 7));
  }

  override hide(): void {
    this.list.stop();
  }

  /** No ad entries on this page */
  override adsChanged(): void {}

  override refresh(): void {
    this.update();
  }

  /** What a row shows that can change while the page is open: done, claimable, progress */
  private state(d: AchievementDef, f: Achievements.Facts): string {
    const s = App.save.data;
    const has = Achievements.has(s, d.id);
    const cur = has ? d.need : Math.min(d.need, Achievements.value(s, d.kind, f, App.config.home.achievements));
    return `${has ? 1 : 0}${Achievements.canClaim(s, d) ? 1 : 0}:${cur}`;
  }

  /** Coins, then only the rows whose state changed; a newly reached achievement redraws all (summary and order change) */
  private update(): void {
    const s = App.save.data;
    const cfg = App.config.home.achievements;
    this.coins.set(fmtCoins(s.coins));
    if (cfg.list.filter((d) => Achievements.has(s, d.id)).length !== this.doneCount) return this.draw();
    const f = facts();
    const W = contentW();
    for (const r of this.rows) {
      const st = this.state(r.def, f);
      if (st === r.state) continue;
      r.node.destroy();
      r.node = this.row(this.list.content, r.def, W, f);
      at(r.node, 0, r.y);
      r.state = st;
    }
  }

  private draw(): void {
    const s = App.save.data;
    const cfg = App.config.home.achievements;
    const f = facts();
    this.coins.set(fmtCoins(s.coins));
    const list = this.list.content;
    list.destroyAllChildren();
    const W = contentW();
    let y = -4;
    // Summary: done n / total
    const done = cfg.list.filter((d) => Achievements.has(s, d.id)).length;
    this.doneCount = done;
    const sum = boardPanel(list, W, SUM_H, 'summary');
    at(sum, 0, y - SUM_H / 2);
    const head = text(sum, tr('ACH_DONE_N', done, cfg.list.length), 36, { align: 'left' });
    fit(head, W - 80, 36, 24);
    at(head.node, -W / 2 + 36, 22);
    const bar = progressBar(sum, W - 72, 26, 'yellow');
    at(bar.node, 0, -26);
    bar.set(cfg.list.length ? done / cfg.list.length : 0);
    y -= SUM_H + GAP;
    this.rows = [];
    for (const d of Achievements.order(s, cfg, f)) {
      const ry = y - ROW_H / 2;
      const node = this.row(list, d, W, f);
      at(node, 0, ry);
      this.rows.push({ def: d, node, state: this.state(d, f), y: ry });
      y -= ROW_H + GAP;
    }
    this.list.setContentHeight(-y + bottomPad());
  }

  private row(parent: Node, d: AchievementDef, W: number, f: Achievements.Facts): Node {
    const s = App.save.data;
    const cfg = App.config.home.achievements;
    const has = Achievements.has(s, d.id);
    const can = Achievements.canClaim(s, d);
    const taken = has && !can;
    const r = boardPanel(parent, W, ROW_H, d.id);
    // Icon on a light cell; greyed until done
    const cell = boardCell(r, ICON + 20, ICON + 20, 'iconCell');
    at(cell, -W / 2 + 24 + (ICON + 20) / 2, 0);
    const icon = img(cell, KIND_ICON[d.kind] ?? 'clay/ic_rank', ICON, ICON, 'icon');
    if (!has) (icon.getComponent(Sprite) as Sprite).grayscale = true;
    // Name, what to do, progress
    const x0 = -W / 2 + 24 + ICON + 20 + 20;
    const tw = W / 2 - BTN_W - 36 - x0;
    const name = text(r, achievementName(d.id), 34, { align: 'left' });
    fit(name, tw, 34, 22);
    at(name.node, x0, 48);
    const need = d.kind === 'clean' ? cfg.cleanFrom : d.need;
    const desc = text(r, tr(`ACH_DESC_${d.kind.toUpperCase()}`, need), 24, { align: 'left', color: INK.sub });
    fit(desc, tw, 24, 16);
    at(desc.node, x0, 10);
    const cur = has ? d.need : Math.min(d.need, Achievements.value(s, d.kind, f, cfg));
    const pb = progressBar(r, tw, 26, has ? 'yellow' : 'green');
    at(pb.node, x0 + tw / 2, -30);
    pb.set(d.need > 0 ? cur / d.need : 1);
    at(text(pb.node, `${cur}/${d.need}`, 20).node, 0, 1);
    // Reward icons under the bar; a fifth one (the top honor) runs on below the button
    const items = prizeItemsOf(d);
    items.forEach((it, i) => {
      const ix = x0 + 22 + i * 98;
      at(img(r, it.icon, 40, 40, `rw${i}`), ix, -66);
      const a = text(r, it.amount, 22, { align: 'left', color: COLOR.yellow });
      at(a.node, ix + 24, -66);
      fit(a, 60, 22, 14);
    });
    // State on the right
    const bx = W / 2 - 20 - BTN_W / 2;
    if (can) {
      const b = button(r, { color: 'green', w: BTN_W, h: 84, label: tr('UI_CLAIM'), fontSize: 32, onTap: () => this.claim(d.id) });
      at(b.node, bx, 0);
      fx.breathe(b.node, 0.05, 1.2);
    } else if (taken) {
      at(img(r, 'kit/ic_check', 72, 72, 'done'), bx, 0);
    } else {
      const l = text(r, tr('ACH_IN_PROGRESS'), 26, { color: INK.sub });
      fit(l, BTN_W, 26, 16);
      at(l.node, bx, 0);
    }
    return r;
  }

  private claim(id: string): void {
    const s = App.save.data;
    const prizes = Achievements.claim(s, App.config.home.achievements, id, now(), App.config.eco, new Rng(Date.now() >>> 0));
    if (!prizes) return;
    App.save.write();
    sfx('chest');
    App.platform.track('achievement_claim', { id });
    this.update(); // just this row turns into the check
    // Coins in the prize get the usual watch-ad x2 (every coin reward has it, docs/01 §7)
    rewardPopup(prizeItems(prizes), { title: achievementName(id), coins: prizeCoins(prizes), onClose: () => ui.refresh() });
  }
}

/** What an achievement gives (preview, nothing granted) */
function prizeItemsOf(d: AchievementDef): { icon: string; amount: string }[] {
  const r = d.reward;
  if (!r) return [];
  const out: { icon: string; amount: string }[] = [];
  if (r.coins) out.push({ icon: 'icon/coin', amount: String(r.coins) });
  if (r.tools) for (const id of App.config.eco.skills.order) out.push({ icon: `icon/skill_${id}`, amount: `×${r.tools}` });
  if (r.skills) out.push({ icon: 'icon/gift', amount: `×${r.skills}` });
  if (r.unlimited) out.push({ icon: 'icon/heart_inf', amount: tr('PRIZE_HOURS', Math.round(r.unlimited / 3600)) });
  return out;
}
