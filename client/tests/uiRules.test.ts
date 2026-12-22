// client/tools/ui/rules.ts must catch what it says it catches: one bad sample per rule, next to the good way that passes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { checkAll, checkSource } from '../tools/ui/rules';
import { CLIENT } from './helpers';

const SCRIPTS = join(CLIENT, 'assets/scripts');
/** The shipped files the rules over all files look at; ./run.sh check runs them over everything */
const shipped = (): Map<string, string> => new Map(['ui/keys.ts', 'ui/noAds.ts', 'pages/home.ts', 'game/gameView.ts'].map((f) => [f, readFileSync(join(SCRIPTS, f), 'utf8')]));
const rules = (file: string, text: string): string[] => checkSource(file, text).map((p) => p.rule);

const BAD: [string, string, string, string][] = [
  // rule, what happened, file, code
  ['shape', 'round portrait mask (Ship Jam profile, 2026-12-22)', 'pages/profile.ts', 'const m = n.addComponent(Mask); m.type = Mask.Type.GRAPHICS_STENCIL;'],
  ['shape', 'ellipse mask', 'game/view.ts', 'n.addComponent(Mask).type = Mask.Type.GRAPHICS_ELLIPSE;'],
  ['shape', 'progress line drawn by hand (Car Jam chapter bar)', 'pages/home.ts', 'function chapterBar(n) { const g = n.addComponent(Graphics); g.roundRect(0, 0, 9, 9, 4); g.fill(); }'],
  ['key', 'a page with its own Settings key', 'pages/home.ts', "keyButton(root, 'blue', 'kit/ic_gear', 76, open);"],
  ['key', 'a popup with its own Close key', 'ui/gift.ts', "img(body, 'skin/f_g_x', 40, 40);"],
  ['key', 'a page with its own Back key', 'pages/levels.ts', "keyButton(root, 'blue', 'kit/ic_back', 88, back);"],
  ['key', 'a coin pill of its own', 'game/result.ts', "capsule(o, 196, 64, 'icon/coin', '10');"],
  ['key', 'a second closeKey', 'ui/popup2.ts', 'export function closeKey(parent: Node, fn: () => void): Node { return parent; }'],
  ['word', 'a name under Settings', 'ui/keys.ts', 'export function settingsKey(parent: Node, fn: () => void, label: string): Node { return parent; }'],
  ['word', 'a word written inside', 'ui/keys.ts', "export function backKey(parent: Node, fn: () => void): Node { text(parent, 'Back', 20); return parent; }"],
  ['word', 'a size of its own', 'ui/keys.ts', 'export function closeKey(parent: Node, fn: () => void, s: number): Node { return parent; }'],
  ['grey', 'a grey Home key that works', 'game/result.ts', "button(o, { color: 'gray', w: 300, h: 100, label: tr('UI_HOME'), onTap: home });"],
  ['grey', 'the grey picture as a plate', 'pages/shop.ts', "plate(n, 'skin/j_btn_gray', 300, 90);"],
  ['ribbon', 'ribbon title', 'game/result.ts', "slice(o, 'skin/f_ribbon', 600, 120);"],
];

describe('UI rules (client/tools/ui/rules.ts)', () => {
  for (const [rule, what, file, code] of BAD) {
    it(`catches [${rule}] ${what}`, () => assert.deepEqual(rules(file, code), [rule]));
  }

  it('lets the good ways through', () => {
    const good = `
      import { settingsKey, backKey, coinPill } from './keys';
      n.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
      const bar = progressBar(n, 300, 9, 'green');
      settingsKey(root, open); backKey(root, back); coinPill(root, '10');
      button(o, { color: 'blue', w: 300, h: 100, label: tr('UI_HOME'), onTap: home });
      button(o, { color: 'green', w: 300, h: 100, label: tr('UI_CLAIMED'), enabled: false });
      img(line, 'icon/coin', 40, 40);
      text(n, 'x', 20, { color: COLOR.gray });`;
    assert.deepEqual(checkSource('pages/good.ts', good), []);
  });

  it('catches a level page left with the old Settings key', () => {
    const files = shipped();
    assert.deepEqual(checkAll(files), []);
    files.forEach((t, f) => f.startsWith('game/') && files.set(f, t.replace(/\bsettingsKey\(/g, 'oldGear(')));
    assert.deepEqual(checkAll(files).map((p) => p.text), ['the level page does not take its Settings key from ui/keys.ts']);
  });

  it('catches a missing function, a stale DRAWN entry, a ribbon picture', () => {
    const files = shipped();
    files.set('ui/keys.ts', files.get('ui/keys.ts')!.replace('export function closeKey(', 'export function xKey('));
    files.set('ui/noAds.ts', '');
    const found = checkAll(files, ['assets/resources/ui/skin/f_ribbon.png']).map((p) => `${p.rule} ${p.file}`);
    assert.deepEqual(found.sort(), ['key ui/keys.ts', 'ribbon assets/resources/ui/skin/f_ribbon.png', 'shape ui/noAds.ts']);
  });
});
