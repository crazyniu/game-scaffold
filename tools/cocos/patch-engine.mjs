// After a build: corrects the line breaking of the Cocos engine that is packed (cocos-js/cc*.js). Cocos 3.8 joins only Latin and Cyrillic letters
// into words. Bengali, Devanagari, Thai and Arabic broke inside a word (vowel signs fell to the next line as dotted circles, joined Arabic letters
// came apart, widths were wrong and ends cut), Korean between two syllables, every language at an apostrophe, and a line could begin with ー, ッ or " !"
// (docs/10 §8). The scripts and signs below go into the engine's tables.
// Thai has no spaces between words: i18n.mjs puts a zero-width space (U+200B) between them, the engine breaks there.
// Use: node tools/cocos/patch-engine.mjs <build folder> (cocos_build_once in tools/cocos/creator.sh runs it after every build)
// Stops with an error when it does not find the places, so that no package with broken lines comes out unseen.
import fs from 'node:fs';
import path from 'node:path';

const dir = process.argv[2];
const buildRoot = dir && path.resolve(dir);
const iosRelease = buildRoot && path.basename(buildRoot) === 'ios'
  ? path.join(buildRoot, 'release')
  : undefined;
if (!dir || !fs.existsSync(dir)) {
  console.error(`patch-engine: no build folder ${dir}`);
  process.exit(1);
}

// The start of the character table of a "word": WORD_REG and CHAR_SET (behind LAST_WORD_REG, LAST_ENGLISH_REG, FIRST_ENGLISH_REG) hold it once each
const WORD = 'a-zA-Z0-9ÄÖÜäöüßéèçàùêâîôû';
// Bengali 0980–09FF, Devanagari 0900–097F, Thai 0E00–0E7F, Arabic 0600–06FF / 0750–077F / 08A0–08FF and its forms FB50–FDFF / FE70–FEFF
const SCRIPTS = '\\u0900-\\u097F\\u0980-\\u09FF\\u0E00-\\u0E7F\\u0600-\\u06FF\\u0750-\\u077F\\u08A0-\\u08FF\\uFB50-\\uFDFF\\uFE70-\\uFEFF\\u200C\\u200D';
// Every Latin letter with a mark (the engine's table lacks ğ ş ı İ), Korean (written with spaces: "선 / 물"), the apostrophe inside a word
// ("gibt’ / s", "l’ / autre"), and the opening signs ( ¡ « ¿ „ that stay with the word after them. As \u escapes: the table also stands in a quoted string
const LETTERS = '\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u024F\\u1E00-\\u1EFF\\uAC00-\\uD7A3\\u0027\\u2019\\u0028\\u00A1\\u00AB\\u00BF\\u201E';
const WORD_NEW = `a-zA-Z0-9${SCRIPTS}${LETTERS}ÄÖÜäöüßéèçàùêâîôû`;
// Signs that never begin a line (SYMBOL_REG), and with a space before them (French "chat !"): the word before them comes along
const SYMBOL_START = "/^[!,.:;'}";
const SYMBOL_START_NEW = "/^\\s?[!,.:;'}";
const SYMBOL = '》？。，！]/';
const SYMBOL_NEW = '》？。，！।：；）」』】〉…’”»ー～ぁぃぅぇぉっゃゅょァィゥェォッャュョ々\\-]/';
// LAST_WORD_REG: the last word of a line, now with the space after it
const LAST = '+|\\\\S)$';
const LAST_NEW = '+|\\\\S)\\\\s?$';
/** What is replaced, by what, and how often it stands in the engine */
const RULES = [[WORD, WORD_NEW, 2], [SYMBOL_START, SYMBOL_START_NEW, 1], [SYMBOL, SYMBOL_NEW, 1], [LAST, LAST_NEW, 1]];

function walk(d, out) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) {
      // What lies in the Gradle project is copied from data/
      if (e.name === 'proj' || e.name === 'node_modules') continue;
      // An existing iOS archive is output from a previous build, not engine input.
      if (path.resolve(p) === iosRelease) continue;
      walk(p, out);
    } else if (/^cc(\.[0-9a-f]+)?\.js$/.test(e.name) && path.basename(d) === 'cocos-js') {
      out.push(p);
    }
  }
  return out;
}

const files = walk(dir, []);
if (files.length === 0) {
  console.error(`patch-engine: no cocos-js/cc.js in ${dir}`);
  process.exit(1);
}
for (const f of files) {
  let s = fs.readFileSync(f, 'utf8');
  if (s.includes(WORD_NEW)) {
    console.log(`· line breaking already patched: ${path.relative(process.cwd(), f)}`);
    continue;
  }
  const found = RULES.map(([from]) => s.split(from).length - 1);
  if (RULES.some(([, , n], i) => found[i] !== n)) {
    console.error(`patch-engine: the line breaking in ${f} is not that of Cocos 3.8.8 (found ${found.join(', ')}, expected ${RULES.map((r) => r[2]).join(', ')}); after a change of the engine read 2d/utils/text-utils.ts again`);
    process.exit(1);
  }
  for (const [from, to] of RULES) s = s.split(from).join(to);
  fs.writeFileSync(f, s);
  console.log(`· line breaking patched: ${path.relative(process.cwd(), f)}`);
}
