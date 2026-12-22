// The fixed layout (docs/09 section 6; owner 2026-12-22: "the layout is fixed, only the theme changes"). layoutProblems() names every
// rule a set of numbers breaks; the shipped config/ui_layout.json breaks none on any screen shape, and each rule is shown to
// catch a bad set. A failing rule here means: put the number back, don't widen the rule. Changing the layout needs the owner's word.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import type { HomeConfig } from '../assets/scripts/core/config';
import { boosterRow, homeLayout, levelTop, resultKeys, topRow, type Rect, type ScreenBox, type UiLayoutConfig } from '../assets/scripts/core/meta/uiLayout';
import { readAccepted, sift } from '../tools/ui/accepted';
import { CLIENT, readJson } from './helpers';

const DOC = 'docs/09 section 6';
const CONFIG = join(CLIENT, 'assets/resources/config');
const LAYOUT = readJson<UiLayoutConfig>(join(CONFIG, 'ui_layout.json'));
const HOME = readJson<HomeConfig & Record<string, unknown>>(join(CONFIG, 'home.json'));

/** What tools/ui/accepted.json lets this game keep: { "rule": "layout", "text": "<the name of the rule>", "reason": ... } */
const ACCEPTED = readAccepted();
const LOOK_OFF = ACCEPTED.look.check ? false : ACCEPTED.look.reason;
const left = (names: string[]): string[] => sift(names.map((text) => ({ rule: 'layout', file: 'ui_layout.json', text })), ACCEPTED, []).left.map((p) => p.text);

/** A screen as ui/screen.ts measures it (safe area in design units) */
function screen(W: number, H: number, safeTop = 0, safeBottom = 0): ScreenBox {
  const top = H / 2 - safeTop;
  const lift = safeTop > 0 ? 22 : 0;
  return { W, H, top, bottom: -H / 2 + safeBottom, left: -W / 2, right: W / 2, safeBottom, lift, cap: null, headY: top - 76 + lift };
}
const SCREENS: Record<string, ScreenBox> = {
  'notch phone 393x852': screen(750, 1626, 113, 65),
  'small phone 375x667': screen(750, 1334),
  'small phone 375x667 with a status bar': screen(750, 1334, 40),
  'long phone 21:9': screen(750, 1750, 60, 40),
  'tablet 768x1024': screen(1000, 1334),
  'tablet 768x1024 with bars': screen(1000, 1334, 31, 26),
};

const lo = (r: Rect): number => r.y - r.h / 2;
const hi = (r: Rect): number => r.y + r.h / 2;
const le = (r: Rect): number => r.x - r.w / 2;
const ri = (r: Rect): number => r.x + r.w / 2;
const hit = (a: Rect, b: Rect): boolean => le(a) < ri(b) && le(b) < ri(a) && lo(a) < hi(b) && lo(b) < hi(a);

/** The names of the rules the numbers break on this screen */
function layoutProblems(c: UiLayoutConfig, s: ScreenBox, rows = { left: 3, right: 3 }): string[] {
  const l = homeLayout(c, s, rows);
  const out: string[] = [];
  const rule = (name: string, ok: boolean): void => void (ok || out.push(name));
  const set = l.top.settings;
  const icons = [...l.left, ...l.right];
  /** An icon with its name under it, as tall as it can be tapped */
  const named = icons.map((r): Rect => ({ x: r.x, w: r.w, y: (r.y + r.h / 2 + r.y - c.columns.low) / 2, h: r.h / 2 + c.columns.low }));

  rule('coins top left', ri(l.coins) < 0 && le(l.coins) - s.left >= 24 && le(l.coins) - s.left <= 48);
  rule('coin pill 60-66 high', c.coins.h >= 60 && c.coins.h <= 66);
  rule('Settings alone at the top right', le(set) > 0 && s.right - ri(set) >= 24 && s.right - ri(set) <= 48);
  rule('coins and Settings on one line', l.coins.y === set.y);
  rule('top row clear of the notch', hi(set) <= s.top + s.lift && hi(l.coins) <= s.top);
  rule('Settings about 96', c.keys.settings >= 92 && c.keys.settings <= 100);

  rule('icons 122-132', c.columns.icon >= 122 && c.columns.icon <= 132);
  rule('rows 162-178 apart', c.columns.step >= 162 && c.columns.step <= 178);
  rule('icons keep to the outer 22% on each side', icons.every((r) => (r.x < 0 ? le(r) >= s.left + 16 && ri(r) <= s.left + 0.22 * s.W : ri(r) <= s.right - 16 && le(r) >= s.right - 0.22 * s.W)));
  rule('first row clearly below the top row', icons.every((r) => hi(r) <= lo(set) - 60));
  rule('a name ends above the next icon', named.every((a, i) => named.every((b, j) => i === j || !hit(a, b))));
  rule('lowest name clear of the chapter bar', named.every((r) => lo(r) >= hi(l.bar) + 20));

  rule('hero 540-660 wide', l.hero.w >= 540 && l.hero.w <= 660);
  rule('hero in the middle, between the top row and the bar', l.hero.x === 0 && lo(l.hero) >= hi(l.bar) && hi(l.hero) <= lo(set));

  rule('Play 600 wide', l.play.w === 600);
  rule('chapter bar 525 wide', l.bar.w === 525);
  rule('chapter bar 70-88 high', l.bar.h >= 70 && l.bar.h <= 88);
  rule('chapter bar clearly weaker than Play', l.bar.w < l.play.w && l.bar.h <= 0.65 * l.play.h);
  rule('chapter bar above Play', lo(l.bar) >= hi(l.play) + 12);
  rule('tapping the chapter bar never hits Play', !hit(l.barTap, l.play));
  rule('Play at least 34 above the home bar, 50 above a bare edge', lo(l.play) - s.bottom >= (s.safeBottom > 0 ? 34 : 50));

  rule('everything can be tapped (88)', [set, ...icons, l.play, l.barTap].every((r) => r.w >= 88 && r.h >= 88) && c.keys.tap >= 88 && c.keys.back >= 88 && c.keys.closeTap >= 88);
  const blocks = [set, l.coins, ...named, l.bar, l.play];
  rule('nothing overlaps', blocks.every((a, i) => blocks.every((b, j) => i >= j || !hit(a, b))));
  rule('everything on the screen', [...blocks, l.hero].every((r) => le(r) >= s.left && ri(r) <= s.right && lo(r) >= s.bottom));
  return out;
}

/** The names of the rules a level's booster bar, the popups' head and the level select break */
function levelProblems(c: UiLayoutConfig, s: ScreenBox): string[] {
  const out: string[] = [];
  const rule = (name: string, ok: boolean): void => void (ok || out.push(name));
  const b = c.boosters;
  for (const n of [1, 3, 4]) {
    const row = boosterRow(c, s, n);
    rule('boosters in one row in the middle', row.every((r) => r.y === row[0].y) && Math.abs(row[0].x + row[n - 1].x) < 0.01);
    rule('boosters on the screen, clear of the home bar', row.every((r) => le(r) >= s.left && ri(r) <= s.right && lo(r) >= s.bottom + (s.safeBottom > 0 ? 8 : 20)));
    rule('boosters can be tapped, none over another', row.every((r, i) => r.w >= 88 && r.h >= 88 && row.every((q, j) => i >= j || !hit(r, q))));
  }
  rule('booster disc and its name inside what can be tapped', b.disc >= 130 && b.discY + b.disc / 2 <= b.box / 2 + 8 && b.discY - b.disc / 2 - 6 - b.name * 0.73 >= -b.box / 2 - 8);
  rule('popup title and Close inside the head', c.popup.head >= c.popup.closeY + c.keys.close / 2 && c.popup.closeY >= c.keys.close / 2 && c.popup.closeX >= c.keys.closeTap / 2);
  const l = c.levels;
  const cell = (s.right - s.left - 40 - 36) / l.cols;
  rule('level keys can be tapped', l.key >= 88);
  rule('level keys do not touch', cell >= l.key / 2 + l.keyNow / 2 && l.row >= l.key / 2 + l.keyNow / 2);
  rule('words fit under a chapter picture', l.card - l.pic - l.inFrame >= l.name + l.range + 16 && l.banner - l.bannerPic - l.inset >= l.count + 26 + 16);
  return out;
}

/**
 * The names of the rules the top of a level breaks (owner 2026-12-22: "the combo strip directly under the coin pill, the +N chip beside
 * it; neither covers the level's number, goals or counters")
 */
function levelTopProblems(c: UiLayoutConfig, s: ScreenBox): string[] {
  const out: string[] = [];
  const rule = (name: string, ok: boolean): void => void (ok || out.push(name));
  // The pill in a level: a coin and four digits, no plus. A narrow one and one as wide as home keeps room for
  for (const coinsW of [170, c.coins.maxW - c.coins.h]) {
    const t = levelTop(c, s, coinsW);
    const { settings } = t.top;
    const area = (r: { y: number; h: number; from: number; to: number }): Rect => ({ x: (r.from + r.to) / 2, y: r.y, w: r.to - r.from, h: r.h });
    const name = area(t.name);
    const goals = area(t.goals);
    const home = homeLayout(c, s, { left: 3, right: 3 });
    rule('coins and Settings of a level where home has them', le(t.coins) === le(home.coins) && t.coins.y === home.coins.y && t.coins.h === home.coins.h && settings.x === home.top.settings.x && settings.y === home.top.settings.y);
    rule('combo strip directly under the coin pill', le(t.combo) === le(t.coins) && hi(t.combo) >= lo(t.coins) && hi(t.combo) <= t.coins.y);
    rule('+N beside the coin pill, on its height', t.plus.y === t.coins.y && t.plus.h <= t.coins.h && le(t.plus) - ri(t.coins) >= 0 && le(t.plus) - ri(t.coins) <= 16);
    const rest = [name, goals, settings];
    rule('the combo strip covers nothing', rest.every((r) => !hit(t.combo, r)));
    rule('+N covers nothing', rest.every((r) => !hit(t.plus, r)));
    rule('level number, counters and Settings apart', !hit(name, goals) && !hit(name, settings) && !hit(goals, settings));
    rule('room for the level number and the counters', name.w >= 200 && goals.w >= 280 && goals.h >= 40);
    rule('the board starts under all of it', [t.combo, goals, name, settings].every((r) => lo(r) >= t.board));
  }
  return out;
}

/** The names of the rules the result page's keys break (owner 2026-12-22: "two keys in one row") */
function resultProblems(c: UiLayoutConfig, s: ScreenBox): string[] {
  const out: string[] = [];
  const rule = (name: string, ok: boolean): void => void (ok || out.push(name));
  // Without a banner, with a small one and with a tall one (upper edge)
  for (const banner of [null, s.bottom + 100, s.bottom + 180]) {
    const { next, ad } = resultKeys(c, s, true, banner);
    const alone = resultKeys(c, s, false, banner);
    if (!ad) {
      out.push('the ad key is there');
      continue;
    }
    rule('Next and the ad key in one row, the same height', next.y === ad.y && next.h === ad.h && next.w === ad.w);
    rule('Next left, the ad key right, a gap between them', ri(next) + 12 <= le(ad) && Math.abs(next.x + ad.x) < 0.01);
    rule('Next alone stands in the middle', alone.ad === null && alone.next.x === 0 && alone.next.y === next.y);
    rule('result keys on the screen', [next, ad, alone.next].every((r) => le(r) >= s.left + 16 && ri(r) <= s.right - 16 && lo(r) >= s.bottom + 34 && r.h >= 88));
    if (banner !== null) rule('result keys clear of the banner', [next, ad, alone.next].every((r) => lo(r) - banner >= 24));
  }
  return out;
}

/** What config/home.json may not ask for */
function homeProblems(h: Record<string, unknown>): string[] {
  const out: string[] = [];
  if ('avatarKey' in h) out.push('no avatar on home');
  const keys = [...((h.side as string[]) ?? []), ...((h.pages as string[]) ?? [])];
  if (keys.includes('profile')) out.push('Profile is a row in Settings');
  if (keys.includes('levels')) out.push('the chapter bar opens the level select');
  if (((h.side as string[]) ?? []).length > 3 || ((h.pages as string[]) ?? []).length > 3) out.push('at most three shortcuts a side');
  return out;
}

describe(`fixed layout (${DOC})`, () => {
  for (const [name, s] of Object.entries(SCREENS)) {
    it(`holds on: ${name}`, { skip: LOOK_OFF }, () => {
      for (const n of [1, 2, 3]) assert.deepEqual(left(layoutProblems(LAYOUT, s, { left: n, right: 3 })), [], `${DOC}, ${n} + 3 shortcuts`);
      assert.deepEqual(left(levelProblems(LAYOUT, s)), [], DOC);
      assert.deepEqual(left(levelTopProblems(LAYOUT, s)), [], `${DOC}, top of a level`);
      assert.deepEqual(left(resultProblems(LAYOUT, s)), [], `${DOC}, result page`);
    });
  }

  it('home.json asks for nothing the layout does not have', { skip: LOOK_OFF }, () => assert.deepEqual(left(homeProblems(HOME)), [], DOC));

  it('WeChat: Settings leads the capsule row, the coins follow it', () => {
    const s: ScreenBox = { ...screen(750, 1626, 113, 65), cap: {}, headY: 700 };
    const t = topRow(LAYOUT, s);
    assert.equal(t.settings.y, 700);
    assert.ok(t.settings.x < 0 && t.left >= ri(t.settings) + 8);
    assert.deepEqual(left(levelTopProblems(LAYOUT, s)), [], `${DOC}, top of a level`);
  });

  // Every rule catches something: the rule, a change that breaks it, the screen it shows on
  type Bad = [string, (c: UiLayoutConfig) => void, string?];
  const BAD: Bad[] = [
    ['coins top left', (c) => (c.top.side = 260)],
    ['coin pill 60-66 high', (c) => (c.coins.h = 76)],
    ['Settings alone at the top right', (c) => (c.top.side = 8)],
    ['top row clear of the notch', (c) => (c.top.drop = 40)],
    ['Settings about 96', (c) => (c.keys.settings = 76)],
    ['icons 122-132', (c) => (c.columns.icon = 100)],
    ['rows 162-178 apart', (c) => (c.columns.step = 150)],
    ['icons keep to the outer 22% on each side', (c) => (c.columns.side = 60)],
    ['first row clearly below the top row', (c) => (c.columns.dropMost = c.columns.dropLeast = 130)],
    ['a name ends above the next icon', (c) => (c.columns.low = 120)],
    ['lowest name clear of the chapter bar', (c) => ((c.columns.clear = 0), (c.columns.dropMost = 600))],
    ['hero 540-660 wide', (c) => (c.hero.maxW = c.hero.minW = 460)],
    ['hero in the middle, between the top row and the bar', (c) => (c.hero.foot = -30)],
    ['Play 600 wide', (c) => (c.play.w = 460)],
    ['chapter bar 525 wide', (c) => (c.bar.w = 600)],
    ['chapter bar 70-88 high', (c) => (c.bar.h = 60)],
    ['chapter bar clearly weaker than Play', (c) => (c.bar.h = 100)],
    ['chapter bar above Play', (c) => (c.bar.gap = 0)],
    ['tapping the chapter bar never hits Play', (c) => (c.keys.tap = 130)],
    ['Play at least 34 above the home bar, 50 above a bare edge', (c) => (c.play.clearEdge = 34)],
    ['everything can be tapped (88)', (c) => (c.keys.closeTap = 72)],
    ['nothing overlaps', (c) => (c.coins.maxW = 640)],
    ['everything on the screen', (c) => (c.hero.maxW = c.hero.minW = 800)],
    ['boosters on the screen, clear of the home bar', (c) => (c.boosters.clearBar = 0)],
    ['boosters can be tapped, none over another', (c) => (c.boosters.box = 80)],
    ['booster disc and its name inside what can be tapped', (c) => (c.boosters.discY = 40)],
    ['popup title and Close inside the head', (c) => (c.popup.head = 64)],
    ['level keys can be tapped', (c) => (c.levels.key = 80)],
    ['level keys do not touch', (c) => (c.levels.keyNow = 170)],
    ['words fit under a chapter picture', (c) => (c.levels.pic = 200)],
    ['combo strip directly under the coin pill', (c) => (c.level.under = -30)],
    ['+N beside the coin pill, on its height', (c) => (c.level.plusGap = 60)],
    ['the combo strip covers nothing', (c) => (c.level.comboW = 700)],
    ['room for the level number and the counters', (c) => (c.level.plusW = 240)],
    ['the board starts under all of it', (c) => (c.level.board = -40)],
    ['result keys on the screen', (c) => (c.result.w = 380)],
    ['Next left, the ad key right, a gap between them', (c) => (c.result.gap = 0)],
    ['result keys clear of the banner', (c) => (c.result.banner = 4)],
  ];
  for (const [rule, breakIt] of BAD) {
    it(`catches: ${rule}`, () => {
      const c = structuredClone(LAYOUT);
      breakIt(c);
      const found = new Set(Object.values(SCREENS).flatMap((s) => [...layoutProblems(c, s), ...levelProblems(c, s), ...levelTopProblems(c, s), ...resultProblems(c, s)]));
      assert.ok(found.has(rule), `the bad numbers were let through; found only: ${Array.from(found).join(', ')}`);
    });
  }
  it('catches: a home with too many shortcuts for a small phone', () => {
    assert.ok(layoutProblems(LAYOUT, SCREENS['small phone 375x667'], { left: 6, right: 3 }).length > 0);
  });
  it('catches: avatar, Profile entry, level select entry, a fourth shortcut', () => {
    assert.deepEqual(homeProblems({ avatarKey: false, side: ['gift', 'market', 'profile', 'rank'], pages: ['store', 'levels'] }), ['no avatar on home', 'Profile is a row in Settings', 'the chapter bar opens the level select', 'at most three shortcuts a side']);
  });
});
