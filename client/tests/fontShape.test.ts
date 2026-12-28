// client/tools/font_shape.mjs finds a letter part the cut font lacks (a box inside a word), in the scripts that take letters apart.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { CLIENT } from './helpers';

const tool = import('../tools/font_shape.mjs');
const font = (lang: string): Buffer => readFileSync(join(CLIENT, `assets/resources/font/game_${lang}.ttf`));

/** What the check says about a game with the shipped fonts and these texts */
async function check(csv: string): Promise<string[]> {
  const game = mkdtempSync(join(tmpdir(), 'font-shape-'));
  after(() => rmSync(game, { recursive: true, force: true }));
  for (const path of ['assets/scripts/ui/res.ts', 'assets/boot', 'assets/resources/font']) {
    mkdirSync(dirname(join(game, 'client', path)), { recursive: true });
    symlinkSync(join(CLIENT, path), join(game, 'client', path));
  }
  mkdirSync(join(game, 'i18n'));
  writeFileSync(join(game, 'i18n/strings.csv'), csv);
  return (await tool).checkGame(game).out;
}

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

  it('finds a letter with a contour of two points, and the shipped fonts have none (a browser on a Mac leaves such a letter out)', async () => {
    const { scraps } = await tool;
    const b = Buffer.from(font('latin'));
    assert.equal(scraps(b), 0);
    const table = (name: string): number => {
      for (let i = 0; i < b.readUInt16BE(4); i++) if (b.toString('latin1', 12 + i * 16, 16 + i * 16) === name) return b.readUInt32BE(12 + i * 16 + 8);
      return assert.fail(name);
    };
    const [glyf, loca, long] = [table('glyf'), table('loca'), b.readInt16BE(table('head') + 50)];
    for (let i = 0; ; i++) {
      const at = glyf + (long ? b.readUInt32BE(loca + i * 4) : b.readUInt16BE(loca + i * 2) * 2);
      if (b.readInt16BE(at) < 2) continue;
      // Its first contour ends with its second point
      b.writeUInt16BE(1, at + 10);
      break;
    }
    assert.equal(scraps(b), 1);
  });

  it('every shipped font has measures for each of its glyphs (else a browser takes a system font instead: Korean, 2026-12-28)', () => {
    for (const lang of ['ko', 'latin', 'ru', 'th', 'hi', 'bn', 'ar']) {
      const b = font(lang);
      const tables = new Map<string, [number, number]>();
      for (let i = 0; i < b.readUInt16BE(4); i++) tables.set(b.toString('latin1', 12 + i * 16, 16 + i * 16), [b.readUInt32BE(20 + i * 16), b.readUInt32BE(24 + i * 16)]);
      const at = (tag: string): [number, number] => tables.get(tag) ?? assert.fail(`${lang}: no ${tag}`);
      const glyphs = b.readUInt16BE(at('maxp')[0] + 4);
      for (const [head, body] of [['hhea', 'hmtx'], ['vhea', 'vmtx']]) {
        if (!tables.has(body)) continue;
        const long = b.readUInt16BE(at(head)[0] + 34);
        assert.ok(at(body)[1] >= long * 4 + (glyphs - long) * 2, `${lang}: ${body} is too short for ${glyphs} glyphs`);
      }
    }
  });

  it('a letter the font does not have at all is named', async () => {
    const { missingGlyphs, openFont } = await tool;
    assert.deepEqual(missingGlyphs(openFont(font('latin')), ['Ход 3']), { boxes: [], letters: ['Х', 'о', 'д'] });
  });

  it('the whole check fails for a letter outside the cut, in every language, also those shown in the game font', async () => {
    const head = 'keys,zh_CN,ja,it,ru\n';
    assert.deepEqual(await check(`${head}A,设置,設定,Livello,Уровень\n`), []);
    assert.deepEqual(await check(`${head}A,设置龘,設定,Livello,Уровень\n`), ['zh_CN: not in the font: 龘']);
    assert.deepEqual(await check(`${head}A,设置,設定鱻,Livello,Уровень\n`), ['ja: not in the font: 鱻']);
    assert.deepEqual(await check(`${head}A,设置,設定,Livelloǯ,Уровень\n`), ['it: not in the font: ǯ']);
    assert.deepEqual(await check(`${head}A,设置,設定,Livello,Уровеньѫ\n`), ['ru: not in the font: ѫ']);
  });

  it('a missing sign counts too; a space or line break draws nothing, and the arrow is the one sign Russian and Bengali type lacks', async () => {
    assert.deepEqual(await check('keys,zh_CN,ru,bn\nA,"设置\u202f\n置⚙",Повтор →,→\n'), ['zh_CN: not in the font: ⚙']);
    assert.deepEqual(await check('keys,ru\nA,Повтор ↦\n'), ['ru: not in the font: ↦']);
  });

  it('reads the languages and their fonts from ui/res.ts, and quoted CSV fields', async () => {
    const { csvRows, langFonts } = await tool;
    const fonts = langFonts(readFileSync(join(CLIENT, 'assets/scripts/ui/res.ts'), 'utf8'));
    assert.equal(fonts.th, 'font/game_th');
    assert.equal(fonts.vi, 'font/game_latin');
    assert.deepEqual(csvRows('k,en\nA,"a ""b"", c"\nB,d'), [['k', 'en'], ['A', 'a "b", c'], ['B', 'd']]);
  });
});
