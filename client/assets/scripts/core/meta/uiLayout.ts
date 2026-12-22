// The fixed layout of home, of the top of a level, of the booster bar and of the result page's keys (docs/09 section 6,
// config/ui_layout.json): where everything stands, from the size of the screen. Pure numbers, so tests/uiLayout.test.ts can hold the
// owner's rules on every phone shape.

export interface UiLayoutConfig {
  top: { drop: number; side: number };
  keys: { settings: number; back: number; close: number; closeTap: number; capsule: number; tap: number };
  coins: { h: number; maxW: number };
  level: { comboW: number; comboH: number; under: number; plusW: number; plusH: number; plusGap: number; goalsH: number; goalsGap: number; board: number };
  columns: { icon: number; step: number; side: number; dropMost: number; dropLeast: number; low: number; name: number; clear: number };
  hero: { minW: number; maxW: number; k: number; foot: number };
  bar: { w: number; h: number; gap: number };
  play: { w: number; h: number; font: number; clearBar: number; clearEdge: number };
  boosters: { box: number; step: number; disc: number; discY: number; art: number; artY: number; name: number; badge: number; clearBar: number; clearEdge: number };
  popup: { head: number; sink: number; title: number; closeX: number; closeY: number };
  levels: {
    card: number;
    pic: number;
    inset: number;
    inFrame: number;
    gap: number;
    name: number;
    range: number;
    count: number;
    side: number;
    right: number;
    banner: number;
    bannerPic: number;
    cols: number;
    row: number;
    key: number;
    keyNow: number;
    pad: number;
  };
  result: { w: number; h: number; gap: number; alone: number; font: number; up: number; banner: number };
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

/** A line of a level's top: its middle, its height, and the two x something may stand between */
export interface Room {
  y: number;
  h: number;
  from: number;
  to: number;
}

/** The top of a level. `coinsW` = width of its coin pill (no plus there) */
export interface LevelTop {
  top: TopRow;
  coins: Rect;
  /** "+N": the coins earned in this level, beside the pill on its height */
  plus: Rect;
  /** The combo strip when it is out, directly under the pill */
  combo: Rect;
  /** Where the level's number (or the clock) goes: on the pill's height; WeChat's capsule leaves no room there, so one line lower */
  name: Room;
  /** Goals, counters and the tag of a hard level: the line under the pill, right of the strip; WeChat: the line under the strip */
  goals: Room;
  /** The board's upper edge at most */
  board: number;
}

export function levelTop(c: UiLayoutConfig, s: ScreenBox, coinsW: number): LevelTop {
  const l = c.level;
  const top = topRow(c, s);
  const half = c.coins.h / 2;
  const right = top.left + coinsW;
  const combo: Rect = { x: top.left + l.comboW / 2, y: top.y - half + l.under - l.comboH / 2, w: l.comboW, h: l.comboH };
  const h = l.goalsH;
  const y = top.y - half - l.goalsGap - h / 2;
  const beside: Room = { y, h, from: top.left + l.comboW + 12, to: s.cap ? s.right - c.top.side : top.right };
  const goals: Room = s.cap ? { y: combo.y - (l.comboH + h) / 2 - l.goalsGap, h, from: s.left + c.top.side, to: s.right - c.top.side } : beside;
  return {
    top,
    coins: { x: top.left + coinsW / 2, y: top.y, w: coinsW, h: c.coins.h },
    plus: { x: right + l.plusGap + l.plusW / 2, y: top.y, w: l.plusW, h: l.plusH },
    combo,
    name: s.cap ? beside : { y: top.y, h: c.coins.h, from: right + l.plusGap + l.plusW + 8, to: top.right },
    goals,
    board: Math.min(combo.y - l.comboH / 2, goals.y - h / 2) - l.board,
  };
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

/** The booster keys of a level in one row at the bottom: the boxes that take the tap, disc and name inside */
export function boosterRow(c: UiLayoutConfig, s: ScreenBox, count: number): Rect[] {
  const b = c.boosters;
  const step = Math.min(b.step, (s.right - s.left - 16) / Math.max(1, count));
  const y = s.bottom + (s.safeBottom > 0 ? b.clearBar : b.clearEdge) + b.box / 2;
  return Array.from({ length: count }, (_, i) => ({ x: (i - (count - 1) / 2) * step, y, w: Math.min(b.box, step), h: b.box }));
}

export interface ResultKeys {
  next: Rect;
  /** "Watch an ad for xN"; null = not offered */
  ad: Rect | null;
}

/**
 * The result page's keys in one row (owner 2026-12-22): Next left, the ad key right, the same height; Next alone in the middle when no
 * ad is offered. `banner` = the upper edge of the banner when one shows: the row keeps clear of it
 */
export function resultKeys(c: UiLayoutConfig, s: ScreenBox, offer: boolean, banner: number | null): ResultKeys {
  const r = c.result;
  const y = Math.max(s.bottom + r.up, banner === null ? -Infinity : banner + r.banner + r.h / 2);
  if (!offer) return { next: { x: 0, y, w: r.alone, h: r.h }, ad: null };
  const dx = (r.w + r.gap) / 2;
  return { next: { x: -dx, y, w: r.w, h: r.h }, ad: { x: dx, y, w: r.w, h: r.h } };
}
