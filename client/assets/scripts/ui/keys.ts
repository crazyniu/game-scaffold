// The small keys every page shares: Settings, Back, Close and the coin pill (docs/09 section 6). One function, one picture, one size and
// one place for each, on home, in a level, on side pages and popups; sizes in config/ui_layout.json. They take no size and no label:
// these keys never carry a word. Other code never loads their pictures itself (client/tools/ui/rules.ts, part of ./run.sh check).
import { Node } from 'cc';
import { topRow, type TopRow } from '../core/meta/uiLayout';
import { App } from '../services/app';
import { at, box, Capsule, capsule, COINS_SHOWN_MAX, keyButton, onTap, resizePlate, sizeOf } from './kit';
import { Screen } from './screen';

/** The top row of home and of a level: its middle, the Settings key, how far the pill or a counter may reach */
export function hudRow(): TopRow {
  return topRow(App.config.layout, Screen);
}

/** Settings, alone at the right end of the top row (WeChat: first in the capsule's row) */
export function settingsKey(parent: Node, fn: () => void): Node {
  const r = hudRow().settings;
  const n = keyButton(parent, 'blue', 'kit/ic_gear', r.w, fn);
  n.name = 'settings';
  return at(n, r.x, r.y);
}

/** Size of the Back key; a page's title keeps clear of it */
export function backSize(): number {
  return Screen.cap ? App.config.layout.keys.capsule : App.config.layout.keys.back;
}

/** Back, top left of every page but home, on the head's line */
export function backKey(parent: Node, fn: () => void): Node {
  const n = keyButton(parent, 'blue', 'kit/ic_back', backSize(), fn);
  n.name = 'back';
  return at(n, Screen.left + 24 + backSize() / 2, Screen.headY);
}

/** Close, top right of every popup; the caller places it. A finger gets more than the picture */
export function closeKey(parent: Node, fn: () => void): Node {
  const k = App.config.layout.keys;
  const n = box('close', parent, k.closeTap, k.closeTap);
  keyButton(n, 'red', 'kit/ic_x', k.close, null, 0.5);
  onTap(n, fn, { press: 0.92 });
  return n;
}

/**
 * The coin pill: coin, number and, where a tap opens the store, a green plus. Stands at the top left; side pages, whose left corner
 * holds Back, move it to the right end of their head (ui/shell.ts pageHead). As wide as the longest number, so it never jumps
 */
export function coinPill(parent: Node, coins: string, onShop?: () => void): Capsule {
  const { h } = App.config.layout.coins;
  const c = capsule(parent, 0, h, 'icon/coin', coins, Math.round(h * 0.54), 'skin/f_hud', String(COINS_SHOWN_MAX));
  const place = (n: Node): void => {
    const row = hudRow();
    at(n, row.left + sizeOf(n).w / 2, row.y);
  };
  if (!onShop) {
    place(c.node);
    return c;
  }
  // Room for the plus at the right end: the coin and the number move left
  const plus = Math.round(h * 0.76);
  const w = sizeOf(c.node).w + plus;
  resizePlate(c.node, w, h);
  for (const n of [c.icon, c.label.node]) if (n) n.setPosition(n.position.x - plus / 2, n.position.y, 0);
  at(keyButton(c.node, 'green', 'kit/ic_plus', plus, null, 0.5), w / 2 - h * 0.5, 0);
  // The pill is low; a finger gets its full height
  const tap = box('coins', parent, w, Math.max(App.config.layout.keys.tap, h));
  c.node.setParent(tap);
  at(c.node, 0, 0);
  onTap(tap, onShop);
  place(tap);
  return { ...c, node: tap };
}
