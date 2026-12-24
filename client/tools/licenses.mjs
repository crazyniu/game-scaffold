#!/usr/bin/env node
/**
 * Makes assets/resources/legal/licenses.json from the notices in client/licenses: everything the licence popup has to show.
 *   node tools/licenses.mjs           writes it
 *   node tools/licenses.mjs --check   fails when it is not up to date (tests/licenses.test.ts)
 * {"sections": [{"title": "...", "text": ["one paragraph", ...]}]}: plain ASCII, so that every font of the game has the letters;
 * a paragraph is one line without breaks, the label wraps it.
 * A game that takes in something of others (a font, a word list, sounds) puts its notice into client/licenses and names it here.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CLIENT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const OUT = join(CLIENT, 'assets/resources/legal/licenses.json');
const read = (name) => readFileSync(join(CLIENT, 'licenses', name), 'utf8');

/** Every file of assets/boot/game.ttf and assets/resources/font (tools/font_subset.py) */
const FONTS = [
  ['KN Maiyuan', 'LICENSE-KNMaiyuan.txt'],
  ['Baloo 2, Baloo Bhaijaan 2', 'LICENSE-Baloo2.txt'],
  ['Nunito', 'LICENSE-Nunito.txt'],
  ['Resource Han Rounded', 'LICENSE-ResourceHanRounded.txt'],
  ['Mitr', 'LICENSE-Mitr.txt'],
  ['Noto Sans Bengali', 'LICENSE-NotoSansBengali.txt'],
];

/** The parts of the engine that are in the Android or iOS app: the notices of the engine's own licence folder, then those that stand only in the source files or in the project the part comes from */
const PARTS = [
  ['V8', 'v8'],
  ['simdutf', 'simdutf'],
  ['libjpeg', 'libjpeg'],
  ['libpng', 'libpng'],
  ['libwebp', 'libwebp'],
  ['zlib', 'zlib'],
  ['Tremolo', 'tremolo'],
  ['meshoptimizer', 'meshoptimizer'],
  ['ConvertUTF', 'convertutf'],
  ['glslang', 'glslang'],
  ['libuv', 'libuv'],
  ['Boost', 'boost'],
  ['RapidJSON', 'rapidjson'],
  ['TinyXML-2', 'tinyxml2'],
  ['tinydir', 'tinydir'],
  ['MiniZip', 'minizip'],
  ['XXTEA', 'xxtea'],
  ['TommyDS', 'tommyds'],
  ['ConcurrentQueue', 'concurrentqueue'],
  ['Enoki', 'enoki'],
  ['Khronos headers', 'khronos'],
  ['cpufeatures', 'cpufeatures'],
];

const ASCII = { '©': '(c)', '“': '"', '”': '"', '‘': "'", '’': "'", '–': '-', '—': '-', '\u00a0': ' ' };
const LINE = /^[-=*_ ]{4,}$/;
/** A line that starts its own paragraph: a point of a list, a copyright line, what follows a list without an empty line */
const STARTS = /^\s*(?:[*-] |\d+[.)] |\([a-z0-9]\) |(?:Copyright|Portions) (?:\([cC]\)|\d)|THIS SOFTWARE IS PROVIDED|Additional IP Rights)/;
/** A heading in capitals stands alone */
const HEADING = /^[A-Z][A-Z &]{3,40}$/;

/** Text of a file -> paragraphs without line breaks */
export function paragraphs(text) {
  const out = [];
  let open = false;
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const line = raw.replace(/[^\x00-\x7e]/g, (ch) => ASCII[ch] ?? ch).replace(/\s+/g, ' ').trim();
    if (!line || LINE.test(line)) open = false;
    else if (open && !STARTS.test(line)) out[out.length - 1] += ` ${line}`;
    else {
      out.push(line);
      open = !HEADING.test(line);
    }
  }
  return out.map((p) => p.replace('MERCHANT- ABILITY', 'MERCHANTABILITY'));
}

/** What stands before the licence itself: whose font it is */
function fontNotice(name, file) {
  const text = read(file);
  const own = text.slice(text.indexOf('Copyright'), text.indexOf('This Font Software is licensed'));
  return `${name}: ${paragraphs(own).join(' ')}`;
}

export function build() {
  const ofl = read('LICENSE-Baloo2.txt');
  const engine = [
    ...paragraphs(read('engine/cocos.txt')),
    'The engine holds these works of others:',
    ...PARTS.flatMap(([name, file]) => [`${name}:`, ...paragraphs(read(`engine/${file}.txt`))]),
    'Under the MIT License:',
    ...paragraphs(read('engine/mit.txt')),
    'Under the Apache License 2.0, see below:',
    ...paragraphs(read('engine/apache.txt')),
    'This software is based in part on the work of the Independent JPEG Group.',
  ];
  return {
    sections: [
      {
        title: 'Fonts',
        text: [
          'The fonts of this game are cut down to the letters it needs. They come from:',
          ...FONTS.map(([name, file]) => fontNotice(name, file)),
          ...paragraphs(ofl.slice(ofl.indexOf('This Font Software is licensed'))),
        ],
      },
      { title: 'Sounds: FluidR3', text: paragraphs(read('LICENSE-FluidR3.txt')) },
      { title: 'Game engine: Cocos Creator', text: engine },
      { title: 'Other software', text: paragraphs(read('LICENSE-SDKs.txt')) },
      { title: 'Apache License 2.0', text: paragraphs(read('Apache-2.0.txt')) },
    ],
  };
}

export const textOf = (licenses) => `${JSON.stringify(licenses, null, 1)}\n`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const text = textOf(build());
  if (process.argv.includes('--check')) {
    if (readFileSync(OUT, 'utf8') !== text) {
      console.error('licenses.json is not up to date: node tools/licenses.mjs');
      process.exit(1);
    }
  } else {
    writeFileSync(OUT, text);
    console.log(`${text.length} bytes`);
  }
}
