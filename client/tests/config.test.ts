// 配置、图、文案对得上：每加一个技能、任务、功能、卡、章节，对应的图和文案都要有（漏了这里会报出来）。
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { CLIENT, ROOT, cards, eco as loadEco, readJson, ui } from './helpers';

const ECO = loadEco();
const UI = join(CLIENT, 'assets/resources/ui');
const strings = readJson<Record<string, Record<string, string>>>(join(CLIENT, 'assets/resources/i18n/strings.json'));
const game = readJson<{ codeName: string; name: Record<string, string>; languages: { app: string[]; wechat: string[] }; ios: { trackingText: Record<string, string> } }>(join(ROOT, 'game.json'));

function hasKey(key: string): boolean {
  return Object.values(strings).some((lang) => key in lang);
}

describe('配置和资源对得上', () => {
  it('每个技能有图标和名字', () => {
    for (const id of ECO.skills.order) {
      assert.ok(existsSync(join(UI, 'icon', `skill_${id}.png`)), `icon/skill_${id}.png`);
      assert.ok(id in ECO.toolPrice, `toolPrice.${id}`);
      assert.ok(`skill_${id}` in ECO.features, `features.skill_${id}`);
    }
  });

  it('每张卡有图和名字', () => {
    for (const c of cards()) {
      assert.ok(existsSync(join(CLIENT, 'assets/resources/card', `${c.id}.png`)), `card/${c.id}.png`);
      assert.ok(hasKey(`CARD_${c.id.toUpperCase()}`), `文案 CARD_${c.id.toUpperCase()}`);
    }
  });

  it('chapters: every picture exists, the name key exists, ids unique, starts rising (docs/09 §7)', () => {
    const n = ui().chapterPictures;
    assert.ok(n >= 1);
    for (let i = 1; i <= n; i++) assert.ok(existsSync(join(UI, 'bg', `chapter_${i}.jpg`)), `bg/chapter_${i}.jpg`);
    assert.ok(hasKey('CHAPTER_N'), '文案 CHAPTER_N');
    const all = ECO.chapters ?? [];
    assert.equal(new Set(all.map((c) => c.id)).size, all.length);
    all.forEach((c, i) => assert.ok(i === 0 ? c.levelFrom === 1 : c.levelFrom > all[i - 1].levelFrom, c.id));
  });

  it('商店文案：App Store 关键词不超过 100 字节（UTF-8，中日韩一个字 3 字节）', () => {
    for (const [, words] of readFileSync(join(ROOT, 'store/listing.md'), 'utf8').matchAll(/^\| Keywords \| (.*?) \|/gm)) {
      if (words.startsWith('TODO')) continue;
      assert.ok(Buffer.byteLength(words) <= 100, `${Buffer.byteLength(words)} 字节：${words}`);
    }
  });

  it('App 的每种语言都有应用名和允许跟踪弹窗的说明', () => {
    for (const lang of game.languages.app) {
      for (const [what, v] of [['name', game.name[lang]], ['ios.trackingText', game.ios.trackingText[lang]]]) {
        assert.ok(typeof v === 'string' && !/^\s*(undefined|null)?\s*$/i.test(v), `game.json 的 ${what}.${lang}`);
      }
    }
  });

  it('the checked-in runtime locale list matches the game manifest', () => {
    const platform = readJson<{ languages: typeof game.languages }>(join(CLIENT, 'assets/resources/config/platform.json'));
    assert.deepEqual(platform.languages.app, game.languages.app);
    assert.deepEqual(platform.languages.wechat, game.languages.wechat);
  });

  it('每个每日任务有文案', () => {
    for (const t of ECO.tasks?.pool ?? []) assert.ok(hasKey(`TASK_NAME_${t.id.toUpperCase()}`), `文案 TASK_NAME_${t.id.toUpperCase()}`);
  });

  it('the pictures of the result page exist', () => {
    for (const h of ui().heroes) assert.ok(existsSync(join(CLIENT, 'assets/resources', h.startsWith('card/') ? '' : 'ui', `${h}.png`)), h);
  });

  it('game.json 的语言在文案表里都有一列', () => {
    const csvHead = readFileSync(join(ROOT, 'i18n/strings.csv'), 'utf8').split('\n')[0].split(',');
    for (const l of new Set([...game.languages.app, ...game.languages.wechat])) assert.ok(csvHead.includes(l), `strings.csv 缺 ${l} 列`);
  });

  // 漏了的话界面上直接显示键名（「金币不足」弹窗的看广告键显示成过 H_WATCH_AD）。拼出来的键（tr(`X_${id}`)）不在这里查
  it("代码里写死的文案键 tr('KEY') 文案表里都有", () => {
    const lost: string[] = [];
    const scan = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, e.name);
        if (e.isDirectory()) scan(path);
        else if (e.name.endsWith('.ts')) {
          for (const m of readFileSync(path, 'utf8').matchAll(/\btr\(\s*'([A-Z0-9_]+)'/g)) if (!hasKey(m[1])) lost.push(`${m[1]}（${e.name}）`);
        }
      }
    };
    scan(join(CLIENT, 'assets/scripts'));
    assert.deepEqual(lost, []);
  });
});
