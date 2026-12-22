// The click guard on this device (docs/01 §7.1): counts the clicks the platform reports, keeps the state in its own local storage
// key (not in the save: it belongs to the device and must not travel through the cloud save) and pauses the ads.
import * as AdGuard from '../core/meta/adGuard';

/** Where it reads, writes and pauses (PlatformBase is one). Structural, no engine types: tests use a fake (tests/adGuard.test.ts) */
export interface AdGuardHost {
  loadData(key: string): string;
  saveData(key: string, value: string): void;
  track(event: string, params?: Record<string, unknown>): void;
  setAdsPaused(on: boolean): void;
  onAdEvent: (e: AdGuard.AdEvent) => void;
  beforeAds: () => void;
}

const KEY = 'ad_guard';

export class AdGuardService {
  private state: AdGuard.AdGuardState;

  /** rule = ads.json `clickGuard`; null or enabled: false = never pauses, clicks are still sent to analytics */
  constructor(private host: AdGuardHost, private rule: AdGuard.AdGuardRule | null, private now: () => number) {
    this.state = AdGuard.fresh(now());
    host.beforeAds = () => this.start();
    host.onAdEvent = (e) => this.onEvent(e);
  }

  private get on(): boolean {
    return this.rule?.enabled === true;
  }

  private start(): void {
    if (!this.rule || !this.on) return;
    let raw: unknown = null;
    try {
      raw = JSON.parse(this.host.loadData(KEY) || 'null');
    } catch (e) {
      console.warn('[ad guard] damaged state dropped', e);
    }
    this.state = AdGuard.load(raw, this.rule, this.now());
    this.host.setAdsPaused(AdGuard.isPaused(this.state));
  }

  private onEvent(e: AdGuard.AdEvent): void {
    const { rule, host } = this;
    if (e.kind === 'click') host.track('ad_clicked', { format: e.format, placement: e.placement });
    if (!rule || !this.on) return;
    const pause = AdGuard.add(this.state, rule, e, this.now());
    if (pause) {
      host.setAdsPaused(true);
      host.track('ad_guard_pause', { reason: pause.reason, clicks: pause.clicks, hours: String(pause.hours) });
    }
    // Last: if storage is full this throws, the native side keeps the event, and the pause above holds for this launch
    host.saveData(KEY, JSON.stringify(this.state));
  }

  /** Every second and when the game comes back: ends a pause whose time is over */
  tick(): void {
    if (!this.on) return;
    AdGuard.tick(this.state, this.now());
    this.host.setAdsPaused(AdGuard.isPaused(this.state));
  }

  /** Test builds only (pages/adtest.ts) */
  reset(): void {
    this.state = AdGuard.fresh(this.now());
    this.host.saveData(KEY, JSON.stringify(this.state));
    this.host.setAdsPaused(false);
  }

  /** One line for the ad test page */
  status(): string {
    if (!this.on) return 'Click guard off';
    const s = this.state;
    const left = AdGuard.pauseLeft(s);
    const hit = s.shown.filter((x) => x.hit).length;
    return left > 0
      ? `Click guard: PAUSED (${s.reason}), ${(left / 3600).toFixed(1)} h left`
      : `Click guard: ${s.clicks.length} clicks in 24 h, ${hit} of the last ${s.shown.length} ads clicked`;
  }
}
