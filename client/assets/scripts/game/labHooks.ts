// 游戏接难度调试页（底座 devtools/，docs/10 第 9 节）要给的东西：整体三档改什么、怎么试玩和演示、作弊按钮。
// 整体三档：暂存槽多几格、连击窗口几秒，数在 game_ui.json 的 labTiers（下标 = 档 + 1：困难、标准、简单）。换玩法时改这里
import * as Lives from '../core/meta/lives';
import * as AutoPlay from '../devtools/autoPlay';
import type { LabHooks } from '../devtools/labPage';
import { lab } from '../devtools/levelLab';
import { App } from '../services/app';
import { now } from '../services/clock';
import { ui } from '../ui/shell';
import * as Flow from './flow';

let comboWindow = 0;

/** 整体档变了：连击窗口跟着改（暂存槽在开局时用 labBuffer 改） */
export function applyTier(tier: number): void {
  const eco = App.config.eco;
  if (comboWindow === 0) comboWindow = eco.combo.windowSeconds;
  const w = App.config.ui.labTiers[tier + 1].window;
  eco.combo.windowSeconds = w > 0 ? w : comboWindow;
}

/** 开局的暂存槽按整体档加减几格（不是开发版时是 0） */
export function labTray(): number {
  return lab.enabled ? App.config.ui.labTiers[lab.tier + 1].tray : 0;
}

/**
 * 打出来的测试包里试玩、代打：换成临时存档（App.save.sandbox），进度挪到这一关、生命补满都只在临时存档里，回主页换回真存档。
 * 开发版照旧直接改真存档（开发时要的就是跳进度）
 */
function prepare(id: number): void {
  if (!App.platform.isDevBuild()) {
    App.save.sandbox();
    Lives.add(App.save.data, App.config.eco, App.config.eco.lives.max, now());
  }
  const s = App.save.data;
  // 还没打到的关先把进度设过去，不然结算不认
  if (id > s.level) {
    s.level = id;
    App.save.write();
  }
}

export const labHooks: LabHooks = {
  progress: () => App.save.data.level,
  levelCount: () => App.config.levelCount,
  play: (id) => {
    prepare(id);
    Flow.startLevel(id);
  },
  demo: (id) => Flow.startDemo(id),
  auto: (id) => {
    prepare(id);
    AutoPlay.start(id);
  },
  tierNote: (t) => {
    const b = App.config.ui.labTiers[t + 1].tray;
    return `暂存槽 ${b > 0 ? `多 ${b} 格` : b < 0 ? `少 ${-b} 格` : '照设计'}，连击窗口 ${App.config.eco.combo.windowSeconds} 秒`;
  },
  // 作弊按钮只在开发版和原生测试包出：上架包里谁碰巧打开了测试模式也刷不了金币、生命、进度
  devBuild: () => App.platform.testCheats(),
  extras: [
    {
      label: '金币 +1000',
      devOnly: true,
      run: () => {
        App.save.data.coins += 1000;
        App.save.write();
        ui.refresh();
        ui.toast('金币 +1000');
      },
    },
    {
      label: '生命补满',
      devOnly: true,
      run: () => {
        Lives.add(App.save.data, App.config.eco, App.config.eco.lives.max, now());
        App.save.write();
        ui.toast('生命已补满');
      },
    },
    {
      label: '进度到这关',
      devOnly: true,
      run: (id) => {
        App.save.data.level = id;
        App.save.write();
        ui.toast(`进度已设到第 ${id} 关`);
      },
    },
  ],
};
