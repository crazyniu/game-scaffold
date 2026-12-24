// 每日计数。日期序号由调用方传入（自 1970-01-01 起的天数），核心层不读时钟。
import type { DailySave, SaveData } from './save';

export function fresh(day: number): DailySave {
  return {
    day,
    freeCoin: 0,
    replay: 0,
    toolFree: {},
  };
}

/** 日期往回走多少天以内当作还是原来那天（跨时区往西飞、手机校时、零点前后来回调时区） */
export const BACK_TOLERANCE_DAYS = 1;

/**
 * 相对上次处理的日期 last，day 算不算新的一天：往后走算；往回走一天以内不算（只要「不相等就重置」，
 * 领满、调回前一天再调回来又能领满一遍）；往回走更多说明原来的时间是错的，按新的一天算，
 * 免得时间调错过的玩家要等到那天才重置
 */
export function isNewDay(last: number, day: number): boolean {
  return day > last || day < last - BACK_TOLERANCE_DAYS;
}

/** 跨天清零每日计数（规则同 isNewDay）。所有每日功能进来先调它 */
export function roll(save: SaveData, day: number): void {
  if (isNewDay(save.daily.day ?? -1, day)) save.daily = fresh(day);
}
