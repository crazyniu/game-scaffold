// Result page after a win (docs/09 "Result"). The page owns the rules: the level's coins were paid in Flow.settleWin; here
// "watch an ad, get xN" (rv_double_coin, economy.json `winAdTimes`) pays the extra, a banner (bn_result) shows below the
// buttons when one fits, cards won flip after the title, and leaving by "Next" may show an interstitial (Flow.afterResult;
// never on Home). The look is one of the result layouts (game/resultStyles.ts; game_ui.json `win.style`, default "sky",
// Animal Out's win screen). The flash and confetti cannons play in the level (gameView.celebrate) before this page.
// The test-build gallery (pages/resultLab.ts) opens this page with { preview: 'full', style }: nothing is paid or shown
// for real there, and every button goes back to the gallery.
import { App } from '../services/app';
import { sfx } from '../services/audio';
import { BANNER_GAP, bannerTop, hideBanner, showBanner } from '../ui/banner';
import * as fx from '../ui/fx';
import { box } from '../ui/kit';
import { AdOffer, watchAd } from '../ui/popups';
import { Screen } from '../ui/screen';
import { Page, ui } from '../ui/shell';
import * as Flow from './flow';
import { ResultCtx, resultStyle } from './resultStyles';

/** Delay before the won cards are revealed (the title has landed) */
const PRIZE_DELAY = 1.0;
/** Bottom button row: centre above the screen bottom when there is no banner, its half height (keeps clear of a banner) */
const ROW_UP = 150;
const ROW_HALF = 50;

/** What the page is opened with: the win, or a gallery preview of one layout with sample data */
export type ResultArg = Flow.WinData & { preview?: 'full'; style?: string };

/** The layout game_ui.json `win.style` names */
export function shippedResultStyle(): string | undefined {
  const s = App.config.ui.win.style;
  return typeof s === 'string' ? s : undefined;
}

/** The numbers a layout needs, for the real page and the gallery */
export function resultCtx(d: Flow.WinData, o: { again: boolean; preview: ResultCtx['preview']; double: boolean; adState?: ResultCtx['adState']; rowB: number; next(): void; home(): void; watch(): Promise<boolean> }): ResultCtx {
  const eco = App.config.eco;
  return { d, coins: App.save.data.coins, times: Math.max(2, Math.round(eco.winAdTimes ?? eco.adCoinMultiplier)), ...o };
}

/** Bottom button row centre without a banner (also the gallery's) */
export function resultRow(): number {
  return Screen.bottom + ROW_UP;
}

export class ResultPage extends Page {
  private d!: ResultArg;
  /** "Watch an ad" exposure: one per visit */
  private offer = new AdOffer('rv_double_coin');
  private readonly winAds = new WeakMap<Flow.WinData, 'watching' | 'claimed'>();
  private visible = false;
  private drawId = 0;

  build(): void {}

  override back(): boolean {
    if (this.d.preview) return true;
    void Flow.afterResult(this.d, false);
    return false;
  }

  override hide(): void {
    this.visible = false;
    hideBanner();
    this.offer.end();
  }

  /** The ad button stays lit whether or not an ad is loaded (a tap waits with a spinner) */
  override adsChanged(): void {}

  override show(arg?: unknown): void {
    this.offer.end();
    this.d = arg as ResultArg;
    this.visible = true;
    this.draw();
  }

  /** Window changed: draw again without the reveal of cards */
  override relayout(): boolean {
    this.draw(true);
    return true;
  }

  private draw(again = false): void {
    const drawId = ++this.drawId;
    const d = this.d;
    const preview = d.preview ?? null;
    const s = App.save.data;
    this.node.destroyAllChildren();
    const o = box('content', this.node, Screen.W, Screen.H);
    if (!again) sfx('win');
    const got = d.result.coins;
    const double = got > 0 && !App.flags.autoplay && (preview !== null || this.offer.on());
    const bn = preview ? null : bannerTop(d.level);
    if (bn !== null) showBanner('bn_result');
    else hideBanner();
    const rowB = Math.max(resultRow(), bn === null ? -Infinity : bn + BANNER_GAP + ROW_HALF);
    const leave = (next: boolean): void => {
      if (preview) ui.back();
      else void Flow.afterResult(d, next);
    };
    const c = resultCtx(d, {
      again,
      preview,
      double,
      adState: preview ? undefined : this.winAds.get(d),
      rowB,
      next: () => leave(true),
      home: () => leave(false),
      watch: async () => {
        if (preview) return true;
        if (this.winAds.has(d) || App.save.data !== s) return false;
        this.winAds.set(d, 'watching');
        let granted = false;
        try {
          granted = (await watchAd('rv_double_coin')) && App.save.data === s;
          if (granted) {
            this.winAds.set(d, 'claimed');
            s.coins += got * (c.times - 1);
            App.save.write();
          }
        } finally {
          if (!granted) this.winAds.delete(d);
          if (this.visible && this.d === d && this.drawId !== drawId) this.draw(true);
        }
        return granted && this.visible && this.d === d && this.drawId === drawId;
      },
    });
    resultStyle(d.style ?? shippedResultStyle()).draw(o, c);
    if (again || preview) return;
    // cards won (combo cards, chest cards when a game turns those on) flip after the title has landed; the bot then taps Next
    fx.delay(o, PRIZE_DELAY, () => Flow.revealPending(d.cards.splice(0), () => Flow.autoNext(d)));
  }
}
