// 启动时按运行环境挑一个平台实现（docs/04 第 5 节）：iOS / Android 原生包 → native，其余（浏览器试玩、截图）→ debug。
import { sys } from 'cc';
import { PlatformBase } from './platformBase';
import { PlatformDebug } from './platformDebug';
import { PlatformNative } from './platformNative';

let one: PlatformBase | null = null;

/**
 * The platform of this run, one object from the first line of the loading page on. Before App.start has called init() it may be asked for
 * three things only, none of which needs it: the system language, statistics, errors nobody caught (Boot)
 */
export function thePlatform(): PlatformBase {
  if (!one) one = sys.isNative && (sys.os === sys.OS.IOS || sys.os === sys.OS.ANDROID) ? new PlatformNative() : new PlatformDebug();
  return one;
}
