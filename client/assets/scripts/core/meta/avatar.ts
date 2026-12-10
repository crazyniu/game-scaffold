// 头像（docs/01 第 4.14 节）：玩家从这款游戏的头像里挑一个（每个一张 AI 画的圆头像，resources/ui/avatar/<id>.png），
// 排行榜上自己那一行、平台真榜上别人看到的都是它。不做自定义昵称（不建服务器），名字用平台账号的。
// 存档 home.avatar 记挑的是哪个（空 = 没挑过，用第一个）。交给平台的是「头像号」：它在 list 里第几个，从 1 起，0 = 没带；
// Game Center 放在分数的 context、Play 游戏服务放在分数的 scoreTag，读榜时带回来（list 只往后加、不改顺序）。
// 纯逻辑：不碰节点、存储。
import { pick } from './rank';
import type { SaveData } from './save';

export interface AvatarConfig {
  /** 头像的顺序（= 头像号 - 1），只往后加 */
  list: string[];
}

/** 现在用的头像：没挑过、挑的那个已经不在表里的用第一个 */
export function current(cfg: AvatarConfig, save: SaveData): string {
  const id = save.home.avatar;
  return cfg.list.includes(id) ? id : (cfg.list[0] ?? '');
}

/** 换成 id 这个头像：表里没有的、本来就是它的不换。换了返回 true */
export function choose(cfg: AvatarConfig, save: SaveData, id: string): boolean {
  if (!cfg.list.includes(id) || current(cfg, save) === id) return false;
  save.home.avatar = id;
  return true;
}

/** 交给平台的头像号：第几个，从 1 起；不在表里是 0 */
export function numberOf(cfg: AvatarConfig, id: string): number {
  return cfg.list.indexOf(id) + 1;
}

/** 平台带回来的头像号 → 头像；认不出（0、超出表、不是整数）返回空串 */
export function byNumber(cfg: AvatarConfig, n: number): string {
  return Number.isInteger(n) && n >= 1 && n <= cfg.list.length ? cfg.list[n - 1] : '';
}

/** 榜上别人的头像：平台带了认得出的头像号就用它；没带的（模拟榜、还没带头像号的老分数）按名字固定挑一个 */
export function forEntry(cfg: AvatarConfig, name: string, n = 0): string {
  return byNumber(cfg, n) || (cfg.list[pick(name, cfg.list.length)] ?? '');
}
