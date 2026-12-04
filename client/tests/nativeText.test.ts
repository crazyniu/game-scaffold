// 写进原生工程的文字（tools/native/text.mjs，apply.mjs 用，issue #7；和 flowersort2 #76 同一套）：带引号、反斜杠、换行、$1、$& 的原文
// 写进 iOS 的 Info.plist、各语言 InfoPlist.strings 和 Android 的 strings.xml 以后，格式要对，读回来要和原文一样。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
// @ts-expect-error 工具是 .mjs，没有类型声明
import { androidLabel, parseStrings, plistValue, stringsLine } from '../../tools/native/text.mjs';
import { CLIENT } from './helpers';

const NATIVE = join(CLIENT, 'native/engine');
const infoPlist = readFileSync(join(NATIVE, 'ios/Info.plist'), 'utf8');
const androidStrings = readFileSync(join(NATIVE, 'android/res/values/strings.xml'), 'utf8');

/** 会出事的原文：引号、反斜杠、换行、替换模式、XML 特殊字符、开头的 @ */
const NASTY = [
  'Test $1',
  'Text $& example',
  'He said "hi" (\'ok\')',
  'back\\slash',
  'two\nlines\ttab',
  'Fish & <Chips>',
  '@home',
  'এতে আমরা তোমাকে "পছন্দের" বিজ্ঞাপন দেখাতে পারি।',
];

const unxml = (s: string): string => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/** plist 里某个键的 <string> 读回来 */
function plistRead(s: string, key: string): string {
  const m = new RegExp(`<key>${key}</key>\\s*<string>([^<]*)</string>`).exec(s);
  assert.ok(m, `plist 里没有 ${key}`);
  return unxml(m[1]);
}

/** Android 资源 <string> 读回来（aapt 的转义：\\ \' \" \n \@ \?） */
function androidRead(s: string): string {
  const m = /<string name="game_app_name">([^<]*)<\/string>/.exec(s);
  assert.ok(m, '没有 game_app_name');
  return unxml(m[1]).replace(/\\(.)/g, (_x, c: string) => (c === 'n' ? '\n' : c));
}

describe('原生工程里的文字（issue #7）', () => {
  it('InfoPlist.strings：带引号、反斜杠、换行的原文写出来格式对，读回来一样', () => {
    for (const v of NASTY) {
      const text = '/* 注释 */\n' + stringsLine('NSUserTrackingUsageDescription', v) + stringsLine('CFBundleDisplayName', 'My Game');
      assert.deepEqual(parseStrings(text), { NSUserTrackingUsageDescription: v, CFBundleDisplayName: 'My Game' }, v);
    }
  });

  it('没转义的引号读不回来（自查拦得住坏文件）', () => {
    assert.throws(() => parseStrings('"NSUserTrackingUsageDescription" = "a "b" c";\n'));
  });

  it('Info.plist 的应用名和授权说明：$1、$& 不被展开，XML 字符转义，读回来一样', () => {
    for (const v of NASTY) {
      const s = plistValue(plistValue(infoPlist, 'CFBundleDisplayName', v), 'NSUserTrackingUsageDescription', v);
      assert.equal(plistRead(s, 'CFBundleDisplayName'), v);
      assert.equal(plistRead(s, 'NSUserTrackingUsageDescription'), v);
      assert.equal(s.split('<string>').length, infoPlist.split('<string>').length, `${v}：多出了 <string>`);
    }
  });

  it('Android 默认应用名：$1 不展开，引号、反斜杠、开头的 @ 按 aapt 转义，读回来一样', () => {
    for (const v of NASTY) {
      const s = androidLabel(androidStrings, v);
      assert.equal(androidRead(s), v);
      assert.equal(s.split('<string').length, androidStrings.split('<string').length, `${v}：多出了 <string`);
      assert.doesNotMatch(/<string name="game_app_name">([^<]*)</.exec(s)?.[1] ?? '', /(^|[^\\])['"]/, `${v}：引号没转义`);
    }
  });
});
