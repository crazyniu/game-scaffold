// The fixed layout of home and of the top row (docs/09 section 6, config/ui_layout.json): where everything stands, from the size of
// the screen. Pure numbers, so tests/uiLayout.test.ts can hold the owner's rules on every phone shape.

export interface UiLayoutConfig {
  top: { drop: number; side: number };
  keys: { settings: number; back: number; close: number; closeTap: number; capsule: number; tap: number };
  coins: { h: number; maxW: number };
  columns: { icon: number; step: number; side: number; dropMost: number; dropLeast: number; low: number; name: number; clear: number };
  hero: { minW: number; maxW: number; k: number; foot: number };
  bar: { w: number; h: number; gap: number };
  play: { w: number; h: number; font: number; clearBar: number; clearEdge: number };
}

/** What the layout needs to know of the screen (ui/screen.ts Screen fits): origin in the middle, y up, edges inside the safe area */
export interface ScreenBox {
  W: number;
  H: number;
  top: number;
  bottom: number;
  left: number;
  right: number;
  safeBottom: number;
  lift: number;
  /** WeChat's capsule button at the top right, null elsewhere; headY = the middle of its row */
  cap: object | null;
  headY: number;
}

/** Middle and size */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The top row, the same on home and in a level: Settings alone at the right end, the coin pill (or a level's counter) from `left` on.
 * WeChat's own capsule takes the top right corner: there Settings is the leftmost key of the capsule's row
 */
export interface TopRow {
  y: number;
  settings: Rect;
  /** Where the coin pill starts, and how far right the row may be filled */
  left: number;
  right: number;
}

export function topRow(c: UiLayoutConfig, s: ScreenBox): TopRow {
  const left = s.left + c.top.side;
  const right = s.right - c.top.side;
  if (s.cap) {
    const k = c.keys.capsule;
    const from = s.left + 24;
    return { y: s.headY, settings: { x: from + k / 2, y: s.headY, w: k, h: k }, left: from + k + 10, right };
  }
  const y = s.top - c.top.drop + s.lift;
  const k = c.keys.settings;
  return { y, settings: { x: right - k / 2, y, w: k, h: k }, left, right: right - k - 12 };
}

export interface HomeLayout {
  top: TopRow;
  /** Coin pill at its widest */
  coins: Rect;
  /** Icons only; a name ends columns.low under its icon's middle */
  left: Rect[];
  right: Rect[];
  hero: Rect;
  /** What shows, and what can be tapped */
  bar: Rect;
  barTap: Rect;
  play: Rect;
}

export function homeLayout(c: UiLayoutConfig, s: ScreenBox, rows: { left: number; right: number }): HomeLayout {
  const top = topRow(c, s);
  const inner = s.right - s.left - c.columns.side * 2;
  const play: Rect = { x: 0, y: 0, w: Math.min(inner, c.play.w), h: c.play.h };
  play.y = s.bottom + (s.safeBottom > 0 ? c.play.clearBar : c.play.clearEdge) + play.h / 2;
  const bar: Rect = { x: 0, y: play.y + play.h / 2 + c.bar.gap + c.bar.h / 2, w: Math.min(inner, c.bar.w), h: c.bar.h };
  const barTop = bar.y + bar.h / 2;

  // Both columns stand on the same rows. The first row hangs as low as wished; a short screen lifts it, then closes the rows up
  const k = c.columns;
  const n = Math.max(rows.left, rows.right, 1);
  const lowest = barTop + k.clear + k.low;
  const drop = Math.max(k.dropLeast, Math.min(k.dropMost, top.y - lowest - (n - 1) * k.step));
  const first = top.y - drop;
  const step = n > 1 ? Math.min(k.step, (first - lowest) / (n - 1)) : k.step;
  const dx = s.right - k.side - k.icon / 2;
  const column = (count: number, x: number): Rect[] => Array.from({ length: count }, (_, i) => ({ x, y: first - i * step, w: k.icon, h: k.icon }));

  // The hero stands on the chapter bar and grows with the room up to the top row
  const foot = barTop + c.hero.foot;
  const room = top.y - top.settings.h / 2 - 24 - foot;
  const heroW = Math.max(c.hero.minW, Math.min(c.hero.maxW, room / c.hero.k));
  const heroH = heroW * c.hero.k;
  return {
    top,
    coins: { x: top.left + c.coins.maxW / 2, y: top.y, w: c.coins.maxW, h: c.coins.h },
    left: column(rows.left, -dx),
    right: column(rows.right, dx),
    hero: { x: 0, y: foot + heroH / 2, w: heroW, h: heroH },
    bar,
    barTap: { ...bar, h: Math.max(bar.h, c.keys.tap) },
    play,
  };
}
