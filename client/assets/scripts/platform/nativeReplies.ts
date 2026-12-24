// 原生桥的请求和回复怎么对上（platformNative.ts 的 ask）。不碰 cc，单测直接测（tests/cloud.test.ts）。
//
// 每个请求带一个编号 req，原生回复时原样带回来（云存档的读、写带了：Android GameCloud.java、iOS GameBridge.mm）。
// 带编号的回复只交给发出这个编号的那一个请求：等太久放弃了的请求，回复迟到时不能算到下一个同名请求头上——
// 不然上一次没传成的云存档迟到一句「传成了」，会把这一次（还没回）当成传成了，这一次真没传成也不再重传。
// 原生没带编号的回复（广告、分享、登录）照旧交给正在等的那一个（同一种请求同时只有一个）。

export type NativeReply = Record<string, unknown>;

interface Waiter {
  req: number;
  done: (reply: NativeReply) => void;
}

export class NativeReplies {
  private seq = 0;
  /** 每种事件正在等回复的那一个 */
  private readonly waiting = new Map<string, Waiter>();
  /** 等太久放弃了、回复迟到了还想知道的（插屏：超时后才播出来也要算） */
  private readonly late = new Map<string, Waiter>();

  /** send：把事件和 JSON 发给原生 */
  constructor(private readonly send: (ev: string, payload: string) => void) {}

  /** 这种请求正在等回复 */
  busy(ev: string): boolean {
    return this.waiting.has(ev);
  }

  /**
   * 发一个事件，等同名的回复。同一种请求同时只有一个（广告一次只播一个），上一个还没回就返回 { busy: true }。
   * timeoutSec 是 0 就不限时；等太久返回 { timeout: true }，之后才到的回复交给 late
   */
  ask(ev: string, payload: Record<string, unknown>, timeoutSec = 0, late?: (reply: NativeReply) => void): Promise<NativeReply> {
    return new Promise((resolve) => {
      if (this.waiting.has(ev)) {
        resolve({ busy: true });
        return;
      }
      this.late.delete(ev);
      const req = ++this.seq;
      const timer =
        timeoutSec > 0
          ? setTimeout(() => {
              this.waiting.delete(ev);
              if (late) this.late.set(ev, { req, done: late });
              resolve({ timeout: true });
            }, timeoutSec * 1000)
          : null;
      this.waiting.set(ev, {
        req,
        done: (reply) => {
          if (timer !== null) clearTimeout(timer);
          resolve(reply);
        },
      });
      this.send(ev, JSON.stringify({ ...payload, req }));
    });
  }

  /** 原生回了 ev。带编号的只交给同一个编号的请求，对不上的（放弃了的请求迟到的回复）丢掉 */
  receive(ev: string, reply: NativeReply): void {
    const req = typeof reply.req === 'number' ? reply.req : null;
    for (const map of [this.waiting, this.late]) {
      const w = map.get(ev);
      if (!w || (req !== null && req !== w.req)) continue;
      map.delete(ev);
      w.done(reply);
      return;
    }
    if (req !== null) console.info(`[原生] ${ev} 第 ${req} 号的回复来晚了，那次请求已经放弃，不算`);
  }
}
