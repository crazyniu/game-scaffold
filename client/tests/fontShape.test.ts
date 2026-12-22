// client/tools/font_shape.mjs finds a letter part the cut font lacks (a box inside a word), in the scripts that take letters apart.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { CLIENT } from './helpers';

const tool = import('../tools/font_shape.mjs');
const font = (lang: string): Buffer => readFileSync(join(CLIENT, `assets/resources/font/game_${lang}.ttf`));

/** The font with one character taken out of every Unicode table (format 4 and 12), as a subset that never asked for it */
function without(bytes: Buffer, code: number): Buffer {
  const b = Buffer.from(bytes);
  const tables = b.readUInt16BE(4);
  let cmap = 0;
  for (let i = 0; i < tables; i++) if (b.toString('latin1', 12 + i * 16, 16 + i * 16) === 'cmap') cmap = b.readUInt32BE(12 + i * 16 + 8);
  const n = b.readUInt16BE(cmap + 2);
  let hits = 0;
  for (let i = 0; i < n; i++) {
    const t = cmap + b.readUInt32BE(cmap + 4 + i * 8 + 4);
    if (b.readUInt16BE(t) !== 4) continue;
    const seg = b.readUInt16BE(t + 6) / 2;
    for (let k = 0; k < seg; k++) {
      const end = t + 14 + k * 2;
      const start = end + seg * 2 + 2;
      const delta = start + seg * 2;
      const range = delta + seg * 2;
      const from = b.readUInt16BE(start);
      if (code < from || code > b.readUInt16BE(end)) continue;
      const offset = b.readUInt16BE(range);
      if (offset) b.writeUInt16BE(0, range + offset + (code - from) * 2);
      else if (from === b.readUInt16BE(end)) b.writeUInt16BE((0x10000 - code) & 0xffff, delta);
      else assert.fail(`U+${code.toString(16)} stands inside a segment without an index; pick another sample`);
      hits++;
    }
  }
  assert.ok(hits > 0, `U+${code.toString(16)} is in the shipped font`);
  return b;
}

describe('every text has its glyphs in the shipped fonts (tools/font_shape.mjs)', () => {
  it('Thai SARA AM needs U+0E4D, which no text contains (Car Jam, 2026-12-22)', async () => {
    const { missingGlyphs, openFont } = await tool;
    assert.deepEqual(missingGlyphs(openFont(font('th')), ['ทองคำ']), { boxes: [], letters: [] });
    assert.deepEqual(missingGlyphs(openFont(without(font('th'), 0x0e4d)), ['ทองคำ', 'ทอง']), { boxes: ['ทองคำ'], letters: [] });
  });

  it('a letter the font does not have at all is named', async () => {
    const { missingGlyphs, openFont } = await tool;
    assert.deepEqual(missingGlyphs(openFont(font('latin')), ['Ход 3']), { boxes: [], letters: ['Х', 'о', 'д'] });
  });

  it('reads the languages and their fonts from ui/res.ts, and quoted CSV fields', async () => {
    const { csvRows, langFonts } = await tool;
    const fonts = langFonts(readFileSync(join(CLIENT, 'assets/scripts/ui/res.ts'), 'utf8'));
    assert.equal(fonts.th, 'font/game_th');
    assert.equal(fonts.vi, 'font/game_latin');
    assert.deepEqual(csvRows('k,en\nA,"a ""b"", c"\nB,d'), [['k', 'en'], ['A', 'a "b", c'], ['B', 'd']]);
  });
});
