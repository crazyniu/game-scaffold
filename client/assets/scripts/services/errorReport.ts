// 出错报一条统计 app_error（docs/05 第 7 节）：正式包里脚本出了错原来哪里都看不到（没接崩溃上报），玩家卡住了也不知道卡在哪。
// 只报三样：哪一步（stage）、什么错（reason）、出在代码的哪一行（at）。路径、网址只留文件名，长数字、长串编号、
// 引号里的内容都换掉——报上去的只有代码自己的信息，不带玩家的任何东西。
// 同一个错一次运行只报一次，一次运行最多报 MAX_REPORTS 条（出错的地方可能每帧都进来）。

/** 发统计的地方（PlatformBase 就是它）。写成结构类型，单测能直接用替身（tests/errorReport.test.ts） */
export interface ErrorSink {
  track(event: string, params: Record<string, unknown>): void;
}

/** 一次运行最多报几条。启动时就要用，那时还读不到配置，所以写在这里 */
const MAX_REPORTS = 5;
/** 统计的参数值最长 100 个字符，超出的会被整条丢掉 */
const MAX_TEXT = 100;
/** 调用栈报最上面几层 */
const MAX_FRAMES = 3;

/** 只留文件名：去掉目录、网址前面的部分、? 和 # 后面的参数 */
function baseName(path: string): string {
  const parts = path.split(/[?#]/)[0].split(/[\\/]/);
  return parts[parts.length - 1];
}

/** 引号里的内容：像属性名、文件名的留着（看得出是哪个字段），别的换成省略号（可能是读进来的数据） */
function keepQuoted(inner: string): string {
  return /^[\w$.-]{1,32}$/.test(inner) ? inner : '…';
}

/** 错误说明里不该带出去的都换掉，只留第一行 */
export function scrub(text: string): string {
  return (
    text
      .split('\n')[0]
      // 网址、带目录的路径：只留最后一段
      .replace(/[^\s'"`()<>,;]*[\\/][^\s'"`()<>,;]*/g, baseName)
      // 引号里的内容（前面是字母的撇号不算引号：can't）
      .replace(/(^|[^\w])(['"`])(.*?)\2/g, (_m, pre: string, q: string, inner: string) => `${pre}${q}${keepQuoted(inner)}${q}`)
      // 邮箱；长串编号（带横线的 uuid、字母数字混着 16 个以上）、8 位以上的十六进制、5 位以上的数字
      .replace(/\S+@\S+\.\S+/g, '#')
      .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '#')
      .replace(/\b(?=\w*\d)(?=\w*[a-zA-Z])[\w-]{16,}\b/g, '#')
      .replace(/\b(?=[0-9a-f]*\d)[0-9a-f]{8,}\b/gi, '#')
      .replace(/\d{5,}/g, '#')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX_TEXT)
  );
}

/** 调用栈最上面几层的「文件名:行:列」（文件只留名字），用 < 连起来；没有栈返回空串 */
export function framesOf(stack: string): string {
  const out: string[] = [];
  for (const line of stack.split('\n')) {
    const m = /([^\s()@]+):(\d+):(\d+)\)?:?\s*$/.exec(line);
    if (!m) continue;
    out.push(`${baseName(m[1])}:${m[2]}:${m[3]}`);
    if (out.length >= MAX_FRAMES) break;
  }
  return out.join('<').slice(0, MAX_TEXT);
}

function field(o: object, key: string): string {
  const v: unknown = Reflect.get(o, key);
  return typeof v === 'string' ? v : '';
}

/** 一个错误 → 什么错、出在哪一行。e 可以是 Error、原生给的 {message, stack, location}、或者随便什么被 reject 出来的东西 */
export function describeError(e: unknown): { reason: string; at: string } {
  if (typeof e !== 'object' || e === null) return { reason: scrub(String(e)), at: '' };
  const name = field(e, 'name');
  const message = field(e, 'message');
  const text = message ? (name && !message.startsWith(name) ? `${name}: ${message}` : message) : name || Object.prototype.toString.call(e);
  return { reason: scrub(text), at: framesOf(field(e, 'stack')) || framesOf(field(e, 'location')) };
}

export class ErrorReporter {
  private seen = new Set<string>();

  /** sink 每次现取：平台对象启动到一半才建好 */
  constructor(private readonly sink: () => ErrorSink) {}

  /** stage：出在哪一步（docs/05 第 7 节的表） */
  report(stage: string, e: unknown): void {
    try {
      if (this.seen.size >= MAX_REPORTS) return;
      const { reason, at } = describeError(e);
      const key = `${stage}|${reason}|${at}`;
      if (this.seen.has(key)) return;
      this.seen.add(key);
      this.sink().track('app_error', at ? { stage, reason, at } : { stage, reason });
    } catch {
      // 报错的地方自己不能再抛
    }
  }
}
