// 写进原生工程的文字（应用名、iOS 跟踪授权说明）按各自的格式转义（tools/native/apply.mjs 用，client/tests/nativeText.test.ts 守着，issue #7；
// 和 flowersort2 #76、fishsort #329 同一套）。原来直接把原文拼进去：
//   - .strings 里的双引号、反斜杠不转义，文件就坏了（plutil -lint 报错）；
//   - 用 String.replace 的替换串时，原文里的 $1、$& 会被当成替换模式展开，写进去的不是原文（plist、Android 资源可能多出一截标签）。
// 空的、占位值在 apply.mjs 开头已经拦了，这里不再查。

/** XML 文本（plist 的 <string>、Android 资源） */
export const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** .strings 双引号里的值：反斜杠、双引号、换行、制表符转义（转出来的也是合法的 JSON 字符串内容） */
export const stringsValue = (s) =>
  s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t');

/** 一行 .strings：`"键" = "值";` */
export const stringsLine = (key, value) => `"${stringsValue(key)}" = "${stringsValue(value)}";\n`;

/** 读回 .strings 里的键值（只认 stringsLine 写出来的样子和单行的块注释；认不出的行报错）——apply.mjs 写完自查、测试用 */
export function parseStrings(text) {
  const out = {};
  for (const line of text.split('\n')) {
    const t = line.trim();
    if (t === '' || (t.startsWith('/*') && t.endsWith('*/'))) continue;
    const m = /^"((?:[^"\\]|\\.)*)" = "((?:[^"\\]|\\.)*)";$/.exec(t);
    if (!m) throw new Error(`.strings 有一行不合格式：${line}`);
    out[JSON.parse(`"${m[1]}"`)] = JSON.parse(`"${m[2]}"`);
  }
  return out;
}

/** Android 资源里 <string> 的内容：先按 aapt 的规矩转义反斜杠、引号、换行和开头的 @ ?，再做 XML 转义 */
export const androidString = (s) =>
  xml(s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '\\"').replace(/\n/g, '\\n')).replace(/^([@?])/, '\\$1');

/** 把 re 的第 1、2 组中间换成 value。用函数替换：value 里的 $1、$& 照原样写进去 */
export const between = (s, re, value) => s.replace(re, (_m, a, b) => a + value + b);

/** plist 里某个键的 <string> 换成 value（XML 转义） */
export const plistValue = (s, key, value) => between(s, new RegExp(`(<key>${key}</key>\\s*<string>)[^<]*(</string>)`), xml(value));

/** Android strings.xml 里的应用名（game_app_name） */
export const androidLabel = (s, name) => between(s, /(<string name="game_app_name">)[^<]*(<\/string>)/, androidString(name));
