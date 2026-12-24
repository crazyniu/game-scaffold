// Result page after a win (docs/09 "Result"). The page owns the rules: the level's coins were paid in Flow.settleWin; here
// "watch an ad, get xN" (rv_double_coin, economy.json `winAdTimes`) pays the extra, a banner (bn_result) shows below the
// buttons when one fits, and leaving by "Next" may show an interstitial (Flow.afterResult; never when leaving by the
// system's Back). What it looks like: game/resultSky.ts (Animal Out's win screen), its keys: game/resultKeys.ts.
// The flash and confetti cannons play in the level (gameView.celebrate) before this page.
import { resultKeys } from '../core/meta/uiLayout';
import { App } from '../services/app';
import { sfx } from '../services/audio';
import { bannerTop, hideBanner, showBanner } from '../ui/banner';
import * as fx from '../ui/fx';
import { box } from '../ui/kit';
import { AdOffer, watchAd } from '../ui/popups';
import { Screen } from '../ui/screen';
import { Page, ui } from '../ui/shell';
import * as Flow from './flow';
import { drawResult } from './resultSky';

/** The robot goes on once the title has landed (seconds) */
const SETTLED = 1.0;

export class ResultPage extends Page {
  private d!: Flow.WinData;
  private visit: object | null = null;
  /** "Watch an ad" exposure: one per visit */
  private offer = new AdOffer('rv_double_coin');
  private readonly winAds = new WeakMap<Flow.WinData, 'watching' | 'claimed'>();
  private drawId = 0;

  build(): void {}

  override back(): boolean {
    void Flow.afterResult(this.d, false);
    return false;
  }

  override hide(): void {
    this.visit = null;
    hideBanner();
    this.offer.end();
  }

  /** The ad button stays lit whether or not an ad is loaded (a tap waits with a spinner) */
  override adsChanged(): void {}

  override show(arg?: unknown): void {
    this.offer.end();
    const d = (this.d = arg as Flow.WinData);
    const visit = (this.visit = {});
    this.draw();
    // Keep the timer outside content that is rebuilt on resize, but tied to this visit.
    const current = (): boolean => this.node.isValid && this.visit === visit;
    fx.delay(ui.fx, SETTLED, () => {
      if (!current()) return;
      Flow.autoNext(d, current);
      Flow.askCloud(d);
    });
    fx.delay(ui.fx, App.config.ads.review?.delaySeconds ?? SETTLED, () => {
      if (current()) Flow.askReview(d);
    });
  }

  override readonly relayoutUnderPopups = true;

  /** Window changed: redraw without starting the visit again. */
  override relayout(): boolean {
    this.draw(true);
    return true;
  }

  private draw(again = false): void {
    const drawId = ++this.drawId;
    const visit = this.visit;
    const d = this.d;
    const s = App.save.data;
    this.node.destroyAllChildren();
    const o = box('content', this.node, Screen.W, Screen.H);
    if (!again) sfx('win');
    const got = d.result.coins;
    const double = got > 0 && !App.flags.autoplay && this.offer.on();
    const bn = bannerTop(d.level);
    if (bn !== null) showBanner('bn_result');
    else hideBanner();
    const eco = App.config.eco;
    const times = Math.max(2, Math.round(eco.winAdTimes ?? eco.adCoinMultiplier));
    drawResult(o, {
      d,
      coins: s.coins,
      again,
      times,
      keys: resultKeys(App.config.layout, Screen, double, bn),
      adState: this.winAds.get(d),
      next: () => void Flow.afterResult(d, true),
      watch: async () => {
        if (this.winAds.has(d) || App.save.data !== s) return false;
        this.winAds.set(d, 'watching');
        let granted = false;
        try {
          granted = (await watchAd('rv_double_coin')) && App.save.data === s;
          if (granted) {
            this.winAds.set(d, 'claimed');
            s.coins += got * (times - 1);
            App.save.write();
          }
        } finally {
          if (!granted) this.winAds.delete(d);
          if (this.visit === visit && this.d === d && this.drawId !== drawId) this.draw(true);
        }
        return granted && this.visit === visit && this.d === d && this.drawId === drawId;
      },
    });
  }
}
