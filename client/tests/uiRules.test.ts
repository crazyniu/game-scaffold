// client/tools/ui/rules.ts must catch what it says it catches: one bad sample per rule, next to the good way that passes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { sift, type Accepted } from '../tools/ui/accepted';
import { DRAWN, checkAll, checkSource, missingPictures } from '../tools/ui/rules';
import { CLIENT } from './helpers';

const SCRIPTS = join(CLIENT, 'assets/scripts');
/** The shipped files the rules over all files look at; ./run.sh check runs them over everything */
const shipped = (): Map<string, string> => new Map(['ui/keys.ts', 'ui/noAds.ts', 'ui/shell.ts', 'pages/home.ts', 'game/gameView.ts'].map((f) => [f, readFileSync(join(SCRIPTS, f), 'utf8')]));
const rules = (file: string, text: string): string[] => checkSource(file, text).map((p) => p.rule);

const BAD: [string, string, string, string][] = [
  // rule, what happened, file, code
  ['shape', 'round portrait mask (Ship Jam profile, 2026-12-22)', 'pages/profile.ts', 'const m = n.addComponent(Mask); m.type = Mask.Type.GRAPHICS_STENCIL;'],
  ['shape', 'ellipse mask', 'game/view.ts', 'n.addComponent(Mask).type = Mask.Type.GRAPHICS_ELLIPSE;'],
  ['shape', 'progress line drawn by hand (Car Jam chapter bar)', 'pages/home.ts', 'function chapterBar(n) { const g = n.addComponent(Graphics); g.roundRect(0, 0, 9, 9, 4); g.fill(); }'],
  ['helper', 'a shared plate, used for the bars of a pause key that popups hide (Bird Sort)', 'game/paint.ts', 'export function plate(parent: Node, w: number): Node { const n = box(parent); const g = n.addComponent(Graphics); g.fill(); return n; }'],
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
  ['result', 'a Home key on the result page', 'game/resultSky.ts', "export const A: ResultStyle = { draw }; drawResultKeys(o, c, paid); img(o, 'clay/ic_home', 50, 50);"],
  ['result', 'a layout with its own two rows of keys', 'game/resultNew.ts', "export const B: ResultStyle = { draw }; button(o, { color: 'green', w: 300, h: 100, label: tr('WIN_NEXT'), onTap: next });"],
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
      export function veil(parent: Node): Node { const v = box('veil', parent); drawn(v, (g) => g.rect(0, 0, 9, 9)); return v; }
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

  it('catches a level page with a top row or a combo counter of its own', () => {
    for (const [from, to] of [['levelTop(', 'myTop('], ['coinPill(', 'myPill('], ['new ComboChip(', 'new Meter('], ['relayoutUnderPopups = true', 'relayoutUnderPopups = false']]) {
      const files = shipped();
      files.set('game/gameView.ts', files.get('game/gameView.ts')!.split(from).join(to));
      assert.deepEqual(checkAll(files).map((p) => p.rule), [from.startsWith('relayout') ? 'resize' : 'top'], from);
    }
  });

  it('catches a missing function, a ribbon picture', () => {
    const files = shipped();
    files.set('ui/keys.ts', files.get('ui/keys.ts')!.replace('export function closeKey(', 'export function xKey('));
    const found = checkAll(files, ['assets/resources/ui/skin/f_ribbon.png']).filter((p) => p.rule !== 'picture').map((p) => `${p.rule} ${p.file}`);
    assert.deepEqual(found.sort(), ['key ui/keys.ts', 'ribbon assets/resources/ui/skin/f_ribbon.png']);
  });

  it('DRAWN names nothing that no longer draws', () => {
    const drawn = new Set<string>();
    for (const f of new Set(Object.keys(DRAWN).map((id) => id.split('#')[0]))) checkSource(f, readFileSync(join(SCRIPTS, f), 'utf8'), drawn);
    assert.deepEqual(Object.keys(DRAWN).filter((id) => !drawn.has(id)), []);
  });

  it('catches a result page that keeps the old window size', () => {
    const files = shipped();
    files.set('game/result.ts', readFileSync(join(SCRIPTS, 'game/result.ts'), 'utf8').split('relayoutUnderPopups = true').join('relayoutUnderPopups = false'));
    assert.deepEqual(checkAll(files).map((p) => `${p.rule} ${p.file}`), ['resize game/result.ts']);
    // A shell that lays everything out at once needs no word from the pages
    files.set('ui/shell.ts', files.get('ui/shell.ts')!.split('canRelayout').join('can'));
    assert.deepEqual(checkAll(files), []);
  });

  it('accepted.json: a game that was not restyled keeps its look, faults stay; every entry has a reason and still matches', () => {
    const found = [
      { rule: 'key', file: 'pages/home.ts', text: 'own coin pill' },
      { rule: 'shape', file: 'pages/home.ts', text: 'round mask' },
    ];
    const list = (o: Partial<Accepted>): Accepted => ({ look: { check: true, reason: '' }, accepted: [], ...o });
    const run = (l: Accepted) => {
      const r = sift(found, l, ['key', 'shape']);
      return { left: r.left.map((p) => p.rule), wrong: r.wrong };
    };
    assert.deepEqual(run(list({})), { left: ['key', 'shape'], wrong: [] });
    assert.deepEqual(run(list({ look: { check: false, reason: 'no restyle asked for' } })), { left: ['shape'], wrong: [] });
    assert.deepEqual(run(list({ accepted: [{ rule: 'key', file: 'pages/home.ts', reason: 'approved 2026-12-22' }] })), { left: ['shape'], wrong: [] });
    assert.equal(run(list({ look: { check: false, reason: '' } })).wrong.length, 1);
    assert.equal(run(list({ accepted: [{ rule: 'key', file: 'pages/home.ts', reason: '' }] })).wrong.length, 1);
    assert.equal(run(list({ accepted: [{ rule: 'key', file: 'pages/shop.ts', reason: 'gone' }] })).wrong.length, 1);
    assert.equal(run(list({ accepted: [{ rule: 'key', reason: 'all of them' }] })).wrong.length, 1);
    // A shared helper that draws can't be talked away
    const helper = sift([{ rule: 'helper', file: 'game/paint.ts', text: 'plate()' }], list({ accepted: [{ rule: 'helper', file: 'game/paint.ts', reason: 'drawn anew' }] }), ['helper']);
    assert.deepEqual([helper.left.length, helper.wrong.length], [1, 1]);
  });

  it('catches a picture that is not there, knows the names kit.ts maps, skips comments', () => {
    const files = new Map([
      ['ui/kit.ts', "const ALIAS = {\n  'kit/row': ['skin/f_inset', 'nine'],\n  'icon/coin': 'cove/coin',\n  'icon/gift': 'cove/gift',\n};"],
      ['pages/a.ts', "// once 'clay/glass'\nslice(n, 'kit/row', 9, 9);\nslice(n, 'skin/f_badge', 9, 9);\nimg(n, `icon/${x}`);\nimg(n, 'icon/coin');\nimg(n, 'cove/co' + n);\nimg(n, 'cove/ice' + n);"],
    ]);
    const found = missingPictures(files, ['assets/resources/ui/skin/f_inset.png', 'assets/resources/ui/cove/coin.png']);
    assert.deepEqual(found.map((p) => `${p.file}:${p.line} ${p.text.split(':')[0]}`), ["ui/kit.ts:4 'cove/gift'", "pages/a.ts:3 'skin/f_badge'", "pages/a.ts:7 'cove/ice'"]);
  });
});
