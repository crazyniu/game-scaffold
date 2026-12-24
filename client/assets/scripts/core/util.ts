// 整数和浮点小工具（结果在各平台一致）。核心层不 import 'cc'，不碰时间、存储、全局随机。

/** 整除：向零取整 */
export function idiv(a: number, b: number): number {
  return Math.trunc(a / b);
}

/** 取模，结果总是非负 */
export function posmod(a: number, b: number): number {
  return ((a % b) + b) % b;
}

/** 四舍五入远离零（C 的 round），不是 Math.round */
export function roundi(x: number): number {
  return x < 0 ? -Math.round(-x) : Math.round(x);
}

export function clampi(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** 线性插值：from + (to - from) * t */
export function lerpf(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

/** 纯 JSON 数据的深拷贝（存档、配置片段） */
export function deepCopy<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

export function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
