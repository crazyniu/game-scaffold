// Purchases in the UI (docs/01 §6.1): what is on sale and at what price, buying, restoring. The page: pages/store.ts.
// Goods are delivered in one place only: the iapStart callback in Boot (core/meta/iap.ts deliver).
import * as Iap from '../core/meta/iap';
import { App } from '../services/app';
import { sfx } from '../services/audio';
import { hideBanner } from './banner';
import { tr } from './i18n';
import { ui } from './shell';

/** The platform has a store: the store page and "Restore purchases" exist; what is really on sale depends on the local prices */
export function storeOpen(): boolean {
  return Iap.products(App.config.eco).length > 0 && (App.platform.hasCapability('iap_restore') || App.platform.hasCapability('iap') || App.config.ui.playtest === true);
}

/**
 * Builds whose store is not connected yet show the goods at the default price and deliver without paying, to try the page and the
 * delivery: the web playtest (no store at all), and test packages with cheat keys whose store returned no price (no products in the
 * console yet). A store package has no cheats and always takes the real way
 */
export function storeTest(): boolean {
  if (App.config.ui.playtest === true && !App.platform.hasCapability('iap')) return true;
  return App.platform.testCheats() && !Iap.products(App.config.eco).some((p) => App.platform.iapPrice(p.id) !== '');
}

/** The store's local price; the default price in builds without a store; '' = not on sale */
export function priceOf(p: Iap.IapProduct): string {
  return App.platform.iapPrice(p.id) || (storeTest() ? p.price : '');
}

/** On sale now: not bought yet (starter pack and Remove Ads are sold once) and with a price */
export function onSale(): Iap.IapProduct[] {
  return storeOpen() ? Iap.forSale(App.save.data, App.config.eco).filter((p) => priceOf(p) !== '') : [];
}

/** "Restore purchases" makes sense: there is a store and something bought for good (Remove Ads) */
export function canRestorePurchases(): boolean {
  return storeOpen() && Iap.products(App.config.eco).some((p) => p.noAds);
}

/** The payment sheet is open (a double tap opens it once) */
let paying = false;

/** One payment with all its messages; returns whether it was bought */
export async function buyProduct(p: Iap.IapProduct): Promise<boolean> {
  if (paying) return false;
  paying = true;
  const test = storeTest();
  let r: string;
  if (test) {
    Iap.grant(App.save.data, App.config.eco, p.id);
    App.save.write();
    if (p.noAds) hideBanner();
    r = 'ok';
  } else {
    ui.busy(true);
    r = await App.platform.purchase(p.id).catch(() => 'fail');
    ui.busy(false);
  }
  paying = false;
  App.platform.track('iap_result', { product: p.id, result: r, test });
  if (r === 'cancel') return false;
  if (r !== 'ok') {
    ui.toast(tr(r === 'pending' ? 'STORE_PENDING' : 'STORE_FAIL'));
    return false;
  }
  sfx('coins');
  ui.toast(tr(test ? 'STORE_TEST' : p.noAds ? 'NOADS_DONE' : 'STORE_DONE'));
  ui.refresh();
  return true;
}

/** Remove Ads after a reinstall or on another device (Apple's review asks for the button) */
export async function restorePurchases(): Promise<void> {
  if (paying) return;
  paying = true;
  ui.busy(true);
  const ok = await App.platform.restorePurchases().catch(() => false);
  ui.busy(false);
  paying = false;
  const has = App.save.data.noAds;
  // Found, but the save could not be written yet: don't call it done; native code has not finished it either and hands it over again
  const unsaved = has && App.save.unsaved;
  App.platform.track('iap_restore', { ok, found: has, saved: !unsaved });
  ui.toast(tr(unsaved ? 'SAVE_FAIL' : !ok ? 'STORE_RESTORE_FAIL' : has ? 'STORE_RESTORED' : 'STORE_RESTORE_NONE'));
  ui.refresh();
}
