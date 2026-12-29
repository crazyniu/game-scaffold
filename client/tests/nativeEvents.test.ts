// Every event the script sends has a listener on both platforms. One without is lost without a word: nine games asked iOS to load ads again
// when the player came back (game.adsReload), and nothing listened there.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'node:test';
import { CLIENT } from './helpers';

const ANDROID_ONLY = ['game.leave', 'game.cloudsignin'];
const IOS_ONLY = ['game.cloudclaim'];

it('every event to the native side has a listener on Android and iOS', () => {
  const read = (p: string): string => readFileSync(join(CLIENT, p), 'utf8');
  const script = read('assets/scripts/platform/platformNative.ts');
  const names = new Map(Array.from(script.matchAll(/^ {2}(\w+): '(game\.\w+)',$/gm), (m) => [m[1], m[2]]));
  const keys = Array.from(script.matchAll(/(?:dispatchEventToNative|replies\.ask)\(EV\.(\w+)/g), (m) => m[1]);
  const sent = Array.from(new Set(keys.map((k) => names.get(k) ?? k))).sort();
  assert.ok(sent.length > 20 && sent.includes('game.consentask'), sent.join(' '));
  const java = read('native/engine/android/app/src/com/cocos/game/GameBridge.java');
  const ios = read('native/engine/ios/game/GameBridge.mm');
  assert.deepEqual(sent.filter((e) => !IOS_ONLY.includes(e) && !java.includes(`addScriptEventListener("${e}"`)), [], 'Android');
  assert.deepEqual(sent.filter((e) => !ANDROID_ONLY.includes(e) && !ios.includes(`addScriptEventListener:@"${e}"`)), [], 'iOS');
});
