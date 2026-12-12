// Result screen gallery (test builds, from home settings; owner 2026-12-12: "a page showing the different result screens,
// to pick from"). Every layout in game/resultStyles.ts drawn small and still, side by side with its name; the one this
// game ships (game_ui.json `win.style`) is marked. A tap opens it full screen with sample data (game/result.ts preview:
// nothing is paid, no real ad or banner, every button comes back here). A debug tool: its words are written here.
import { Mask, Node } from 'cc';
import type { WinData } from '../game/flow';
import { resultCtx, resultRow, shippedResultStyle } from '../game/result';
import { RESULT_STYLES, ResultStyle } from '../game/resultStyles';
import { App } from '../services/app';
import { bottomPad, pageBg } from '../ui/glass';
import { at, box, fit, onTap, slice, text } from '../ui/kit';
import { Screen } from '../ui/screen';
import type { Scroller } from '../ui/scroll';
import { Page, headBottom, pageHead, pageScroller, ui } from '../ui/shell';

const M = 24;
const GAP = 24;
/** Name line above each thumbnail */
const NAME_H = 56;

/** A first clear with combo coins and the progress bar, as a sample win */
export function sampleWin(): WinData {
  const level = Math.max(1, App.save.data.level - 1);
  return {
    level,
    result: {
      rewarded: true,
      replay: false,
      first_win: false,
      coins_base: 40,
      coins_combo: 12,
      coins_best: 0,
      coins: 52,
      level_up: true,
      new_skills: [],
      new_features: [],
      wheel_spin: false,
      unlimited: 0,
      chest_ok: false,
      milestone: 0,
    },
    chest: null,
    cards: [],
    combo: 12,
    best: 4,
    challenge: false,
  };
}

export class ResultLabPage extends Page {
  private list!: Scroller;

  build(root: Node): void {
    pageBg(root);
    pageHead(root, '结算画面', { plate: false });
    this.list = pageScroller(root, Screen.innerW, [], headBottom(false, true) - 8).list;
  }

  override show(): void {
    const list = this.list.content;
    list.destroyAllChildren();
    const cw = (Screen.innerW - M * 2 - GAP) / 2;
    const k = cw / Screen.W;
    const ch = Screen.H * k;
    const shipped = shippedResultStyle() ?? RESULT_STYLES[0].id;
    RESULT_STYLES.forEach((st, i) => {
      const x = (i % 2 === 0 ? -1 : 1) * (cw + GAP) / 2;
      const y = -16 - Math.floor(i / 2) * (NAME_H + ch + GAP);
      const name = text(list, `${i + 1}. ${st.name}${st.id === shipped ? '（当前）' : ''}`, 30, { sharp: 2 });
      fit(name, cw / name.node.scale.x, 60, 40);
      at(name.node, x, y - NAME_H / 2);
      at(this.thumb(st, cw, ch, k), x, y - NAME_H - ch / 2);
    });
    const rows = Math.ceil(RESULT_STYLES.length / 2);
    this.list.setContentHeight(16 + rows * (NAME_H + ch + GAP) + bottomPad());
  }

  /** One layout drawn still at scale k inside a clipped card; a tap opens it full screen */
  private thumb(st: ResultStyle, w: number, h: number, k: number): Node {
    const card = box(`thumb_${st.id}`, this.list.content, w, h);
    const frame = slice(card, 'clay/glass', w + 16, h + 16, 'frame');
    frame.setSiblingIndex(0);
    const clip = box('clip', card, w, h);
    const mask = clip.addComponent(Mask);
    mask.type = Mask.Type.GRAPHICS_RECT;
    const inner = box('screen', clip, Screen.W, Screen.H);
    inner.setScale(k, k, 1);
    const none = (): void => undefined;
    st.draw(inner, resultCtx(sampleWin(), { again: true, preview: 'thumb', double: App.platform.hasCapability('ads'), rowB: resultRow(), next: none, home: none, watch: async () => false }));
    // taps open the full preview; nothing inside the thumbnail takes them
    const cover = box('tap', card, w, h);
    onTap(cover, () => ui.go('result', { ...sampleWin(), preview: 'full', style: st.id }), { press: 0.97 });
    return card;
  }
}
