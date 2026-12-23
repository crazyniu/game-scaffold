// Does every text of the game have all its glyphs in the font that goes into the package? Part of ./run.sh check.
// "Every character is in the font" is not enough: text engines take letters apart and join them (Thai SARA AM U+0E33 becomes U+0E4D +
// U+0E32, Bengali and Hindi vowels split, Arabic letters change shape). A part the cut font lacks shows as a box inside the word (Car
// Jam, 2026-12-22: 40 Thai texts). So every text is laid out here with HarfBuzz, the engine of Android and Chrome.
// Every language is held to the font it is shown in, Chinese and Japanese to the game font. They were left out until 2026-12-23:
// texts with letters the cut lacks passed.
// Usage (in client/): node tools/font_shape.mjs [another game's folder ...]. Fix: tools/font_subset.py, LANG_FONTS `extra`.
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as hb from 'harfbuzzjs';

/** Rows of a CSV with quoted fields */
export function csvRows(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') field += text[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',' || c === '\n') {
      row.push(field.replace(/\r$/, ''));
      field = '';
      if (c === '\n') {
        rows.push(row);
        row = [];
      }
    } else field += c;
  }
  if (field || row.length) rows.push([...row, field]);
  return rows;
}

/** ui/res.ts LANG_FONT: language -> font path under resources */
export function langFonts(resTs) {
  const m = /const LANG_FONT[^=]*=\s*(\{[\s\S]*?\n\});/.exec(resTs);
  return m ? new Function(`return (${m[1]})`)() : {};
}

export function openFont(bytes) {
  const face = new hb.Face(new hb.Blob(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)));
  return { font: new hb.Font(face), has: new Set(face.collectUnicodes()) };
}

/**
 * Lays the texts out with the font. boxes: texts with a glyph missing although the character itself is in the font; letters: characters
 * that are not in the font at all (the system draws them, in another style, or a box); spaces and line breaks draw nothing
 */
export function missingGlyphs({ font, has }, texts) {
  const boxes = [];
  const letters = new Set();
  for (const text of texts) {
    if (!text) continue;
    const buffer = new hb.Buffer();
    buffer.addText(text);
    buffer.guessSegmentProperties();
    hb.shape(font, buffer);
    const glyphs = buffer.getGlyphInfos();
    // A cluster is what the engine drew as one piece: from its first character to the next cluster's
    const starts = [...new Set(glyphs.map((g) => g.cluster))].sort((a, b) => a - b);
    let box = false;
    for (const g of glyphs) {
      if (g.codepoint !== 0) continue;
      const piece = [...text.slice(g.cluster, starts[starts.indexOf(g.cluster) + 1])];
      const absent = piece.filter((c) => !has.has(c.codePointAt(0)));
      if (!absent.length) box = true;
      for (const c of absent) if (!/[\p{Z}\p{Cc}]/u.test(c)) letters.add(c);
    }
    if (box) boxes.push(text);
  }
  return { boxes, letters: [...letters] };
}

/** Signs the typeface of a language does not have, so no cut can hold them (Nunito, Noto Sans Bengali): the system draws them. Never a letter */
const SYSTEM_SIGNS = { ru: '→', bn: '→' };

/** What is wrong in one game's folder, one line each */
export function checkGame(root) {
  const client = join(root, 'client');
  const fonts = langFonts(readFileSync(join(client, 'assets/scripts/ui/res.ts'), 'utf8'));
  const [head, ...rows] = csvRows(readFileSync(join(root, 'i18n/strings.csv'), 'utf8').replace(/^\ufeff/, ''));
  const open = new Map();
  const out = [];
  let checked = 0;
  head.forEach((lang, i) => {
    if (i === 0) return;
    // No font of its own: the game font
    const file = fonts[lang] ? join(client, 'assets/resources', `${fonts[lang]}.ttf`) : join(client, 'assets/boot/game.ttf');
    if (!existsSync(file)) return void out.push(`${lang}: no font ${file}`);
    if (!open.has(file)) open.set(file, openFont(readFileSync(file)));
    checked++;
    const { boxes, letters } = missingGlyphs(open.get(file), rows.map((r) => r[i] ?? ''));
    if (boxes.length) out.push(`${lang}: ${boxes.length} texts show a box, a part of a letter is missing in the font, e.g. "${boxes[0]}"`);
    const lost = letters.filter((c) => !SYSTEM_SIGNS[lang]?.includes(c));
    if (lost.length) out.push(`${lang}: not in the font: ${lost.join(' ')}`);
  });
  return { checked, out };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const roots = process.argv.slice(2);
  const own = fileURLToPath(new URL('../..', import.meta.url));
  let bad = false;
  for (const root of roots.length ? roots : [own]) {
    const { checked, out } = checkGame(root);
    if (roots.length) console.log(`== ${root}`);
    out.forEach((l) => console.error(l));
    if (!out.length) console.log(`fonts: ${checked} languages, every text has its glyphs`);
    bad ||= out.length > 0;
  }
  if (bad) {
    console.error('Fix: ./run.sh font-subset cuts the fonts again from the texts; a part of a letter goes into LANG_FONTS `extra` in client/tools/font_subset.py first (docs/12 section 8)');
    process.exit(1);
  }
}
