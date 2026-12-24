// The licence popup of the settings (ui/licences.ts): its text is made from client/licenses and names everybody whose work is in the app.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { build, OUT, textOf } from '../tools/licenses.mjs';
import { CLIENT } from './helpers';

const licenses = build();
const all = licenses.sections.flatMap((s) => s.text).join('\n');

test('the licence file of the game is made from client/licenses and up to date', () => {
  assert.equal(readFileSync(OUT, 'utf8'), textOf(licenses), 'node client/tools/licenses.mjs');
});

test('plain ASCII, no line breaks, no mail address, no paragraph too long for a label', () => {
  for (const { title, text } of licenses.sections) {
    assert.ok(title && text.length > 0);
    for (const p of text) {
      assert.match(p, /^[\x20-\x7e]+$/, title);
      assert.ok(p.length <= 1500, `${title}: ${p.length}`);
      assert.doesNotMatch(p, /[a-z0-9]@[a-z0-9]/i);
    }
  }
});

test('every holder of a right is named', () => {
  for (const who of [
    ...['Maiyuan Project Authors', 'Baloo 2 Project Authors', 'Nunito Project Authors', 'Cyano Hao', 'Mitr Project Authors', 'Noto Project Authors', 'SIL OPEN FONT LICENSE'],
    ...['Frank Wen', 'Xiamen Yaji Software', 'the V8 project authors', 'Independent JPEG Group', 'libuv project contributors', 'Niels Provos', 'Internet Systems Consortium'],
    ...['Sony Mobile Communications AB', 'Kenneth MacKay', 'Arm Limited', 'Brenwill Workshop', 'Milo Yip', 'Alexander Chemeris', 'Boost Software License', 'Lee Thomason'],
    ...['Baudouin Feildel', 'PacketVideo', 'Nathan Moinvaziri', 'Gilles Vollant', 'Ma Bingyao', 'Andrea Mazzoleni', 'Cameron Desrochers', 'Jeff Preshing', 'Wenzel Jakob'],
    ...['Khronos Group', 'Node contributors', 'Dean McNamee', 'Nicholas Frechette', 'BlackBerry', 'Android Open Source Project'],
  ]) assert.ok(all.includes(who), who);
});

test('all fonts are under the same licence text, which is shown once', () => {
  const dir = join(CLIENT, 'licenses');
  const body = (f: string): string => {
    const t = readFileSync(join(dir, f), 'utf8');
    return t.slice(t.indexOf('PREAMBLE')).replace(/PERMISSION (AND|&) CONDITIONS/, 'PERMISSION & CONDITIONS').replace(/\s+/g, ' ').trim();
  };
  const fonts = readdirSync(dir).filter((f) => f.endsWith('.txt') && readFileSync(join(dir, f), 'utf8').includes('SIL OPEN FONT LICENSE'));
  assert.equal(fonts.length, 6);
  assert.equal(new Set(fonts.map(body)).size, 1);
});
