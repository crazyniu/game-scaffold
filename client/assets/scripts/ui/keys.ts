// The small keys every page shares: Settings, Back, Close and the coin pill (docs/09 section 6). One function, one picture, one size and
// one place for each, on home, in a level, on side pages and popups; sizes in config/ui_layout.json. They take no size and no label:
// these keys never carry a word. Other code never loads their pictures itself (client/tools/ui/rules.ts, part of ./run.sh check).
import { Node } from 'cc';
import { topRow, type TopRow } from '../core/meta/uiLayout';
import { App } from '../services/app';
import { at, box, Capsule, capsule, keyButton, onTap, resizePlate, size, sizeOf, textWidth } from './kit';
import { Screen } from './screen';

/** The top row of home and of a level: its middle, the Settings key, how far the pill or a counter may reach */
export function hudRow(): TopRow {
  return topRow(App.config.layout, Screen);
}

/** Settings, alone at the right end of the top row */
export function settingsKey(parent: Node, fn: () => void): Node {
  const r = hudRow().settings;
  const n = keyButton(parent, 'blue', 'kit/ic_gear', r.w, fn);
  n.name = 'settings';
  return at(n, r.x, r.y);
}

/** Size of the Back key; a page's title keeps clear of it */
export function backSize(): number {
  return App.config.layout.keys.back;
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
 * holds Back, move it to the right end of their head (ui/shell.ts pageHead). **As wide as its number** (owner 2026-12-28): a new number
 * changes the width, the end at the screen's edge stays where it is
 */
export function coinPill(parent: Node, coins: string, onShop?: () => void): Capsule {
  const { h } = App.config.layout.coins;
  const c = capsule(parent, 0, h, 'icon/coin', coins, Math.round(h * 0.54), 'skin/f_hud', coins);
  const font = c.label.fontSize;
  const plusW = onShop ? Math.round(h * 0.76) : 0;
  const plus = onShop ? keyButton(c.node, 'green', 'kit/ic_plus', plusW, null, 0.5) : null;
  let node = c.node;
  if (onShop) {
    // The pill is low; a finger gets its full height
    node = box('coins', parent, sizeOf(c.node).w, Math.max(App.config.layout.keys.tap, h));
    c.node.setParent(node);
    at(c.node, 0, 0);
    onTap(node, onShop);
  }
  const lead = h * 0.96 + 8;
  const set = (v: string): void => {
    if (!c.label.isValid) return;
    c.label.string = v;
    c.label.fontSize = font;
    const old = sizeOf(node).w;
    const w = Math.round(lead + textWidth(c.label) + (plus ? 12 + plusW + h * 0.12 : h * 0.45));
    resizePlate(c.node, w, h);
    if (node !== c.node) size(node, w, sizeOf(node).h);
    c.icon?.setPosition(-w / 2 + h * 0.5, 0, 0);
    c.label.node.setPosition(-w / 2 + lead, 0, 0);
    plus?.setPosition(w / 2 - h * 0.12 - plusW / 2, 0, 0);
    const p = node.position;
    node.setPosition(p.x + ((w - old) / 2) * (p.x > 0 ? -1 : 1), p.y, 0);
  };
  const row = hudRow();
  at(node, row.left + sizeOf(node).w / 2, row.y);
  set(coins);
  return { ...c, node, set };
}
