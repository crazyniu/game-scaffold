// 构建完给打进包里的 Cocos 引擎（cocos-js/cc*.js）补换行规则：Cocos 3.8 的文字换行只把拉丁、西里尔等字母连成词，
// 孟加拉文、天城文（印地文）、泰文、阿拉伯文每个字都算一个词，长句在词中间断行，元音符号掉到下一行开头（显示成虚线圈）、
// 阿拉伯文连写的字被拆开，行宽也算不准、头尾被切（docs/10 第 8 节）。
// 这里把这几种文字（连同零宽连字 / 不连字）加进「词」的字符表，句末号「।」加进不能放行首的符号表。
// 泰文词和词之间不空格：i18n.mjs 生成文案时在泰文的词之间插零宽空格（U+200B），引擎在那里断行。
// 越南文的字母引擎本来就认（CHAR_SET 里有），不用补。
// 用法：node tools/cocos/patch-engine.mjs <构建目录>（tools/cocos/creator.sh 的 cocos_build_once 构建成功后自动跑）
// 换引擎版本后找不到要改的地方就报错退出，别悄悄打出断行坏掉的包。
import fs from 'node:fs';
import path from 'node:path';

const dir = process.argv[2];
const buildRoot = dir && path.resolve(dir);
const iosRelease = buildRoot && path.basename(buildRoot) === 'ios'
  ? path.join(buildRoot, 'release')
  : undefined;
if (!dir || !fs.existsSync(dir)) {
  console.error(`patch-engine: 没有构建目录 ${dir}`);
  process.exit(1);
}

// 「词」字符表的开头：WORD_REG 和 CHAR_SET（LAST_WORD_REG、首尾英文词判断都用它）各出现一次
const WORD = 'a-zA-Z0-9ÄÖÜäöüßéèçàùêâîôû';
// 孟加拉 0980–09FF、天城 0900–097F、泰 0E00–0E7F、阿拉伯 0600–06FF / 0750–077F / 08A0–08FF 和表现形式 FB50–FDFF / FE70–FEFF
const SCRIPTS = '\\u0900-\\u097F\\u0980-\\u09FF\\u0E00-\\u0E7F\\u0600-\\u06FF\\u0750-\\u077F\\u08A0-\\u08FF\\uFB50-\\uFDFF\\uFE70-\\uFEFF\\u200C\\u200D';
const WORD_NEW = `a-zA-Z0-9${SCRIPTS}ÄÖÜäöüßéèçàùêâîôû`;
// 不能放在行首的符号表的结尾
const SYMBOL = '》？。，！]/';
const SYMBOL_NEW = '》？。，！।]/';

function walk(d, out) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) {
      // 安卓 Gradle 工程里的中间产物是从 data/ 拷的，不用改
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
  console.error(`patch-engine: ${dir} 里没找到 cocos-js/cc.js`);
  process.exit(1);
}
for (const f of files) {
  let s = fs.readFileSync(f, 'utf8');
  if (s.includes(WORD_NEW)) {
    console.log(`· 引擎换行规则已补过：${path.relative(process.cwd(), f)}`);
    continue;
  }
  const words = s.split(WORD).length - 1;
  const symbols = s.split(SYMBOL).length - 1;
  if (words !== 2 || symbols !== 1) {
    console.error(`patch-engine: ${f} 里的换行规则和 Cocos 3.8.8 的对不上（词表 ${words} 处、符号表 ${symbols} 处），换了引擎版本就重新看一下 2d/utils/text-utils.ts`);
    process.exit(1);
  }
  s = s.split(WORD).join(WORD_NEW).replace(SYMBOL, SYMBOL_NEW);
  fs.writeFileSync(f, s);
  console.log(`· 引擎换行规则补上孟加拉文、天城文、泰文、阿拉伯文：${path.relative(process.cwd(), f)}`);
}
