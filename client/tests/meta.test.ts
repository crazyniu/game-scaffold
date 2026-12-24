// 外围系统（core/meta）的规则：数值从 economy.json 读，不在测试里写死，改了数值测试照样过；改了规则要改这里。
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Combo } from '../assets/scripts/core/meta/combo';
import * as Daily from '../assets/scripts/core/meta/daily';
import * as Features from '../assets/scripts/core/meta/features';
import * as Meta from '../assets/scripts/core/meta/meta';
import * as Milestones from '../assets/scripts/core/meta/milestones';
import * as PlayerData from '../assets/scripts/core/meta/playerData';
import * as Settle from '../assets/scripts/core/meta/settle';
import * as Skills from '../assets/scripts/core/meta/skills';
import { ads, eco as loadEco, fresh } from './helpers';

const ECO = loadEco();
const NOW = 3_000_000;
const DAY = 100;

describe('结算与进度', () => {
  it('过当前关：发金币、进度 +1', () => {
    const s = fresh(ECO, 7);
    const r = Settle.win(s, ECO, { level: 7, challenge: false, day: DAY });
    assert.equal(s.level, 8);
    assert.equal(r.coins, ECO.levelCoins);
  });

  it('重玩旧关不推进度', () => {
    const s = fresh(ECO, 20);
    Settle.win(s, ECO, { level: 3, challenge: false, day: DAY });
    assert.equal(s.level, 20);
  });

  it('连败记录只认进度关：重玩旧关不管输赢都不动它，过了那一关才清', () => {
    const s = fresh(ECO, 30);
    const need = ECO.easeAfterFails[0];
    for (let i = 0; i < need; i++) Meta.failProgress(s, ECO, 30);
    const before = { ...s.fails };
    const ease = Meta.easeFor(s, ECO, 30);
    assert.ok(ease > 0);
    assert.equal(Meta.failProgress(s, ECO, 20), 0, '旧关失败');
    Settle.win(s, ECO, { level: 10, challenge: false, day: DAY });
    assert.deepEqual(s.fails, before);
    assert.equal(Meta.easeFor(s, ECO, 30), ease);
    Settle.win(s, ECO, { level: 30, challenge: false, day: DAY });
    assert.deepEqual(s.fails, { level: 0, count: 0 });
  });

  it('progress chest: full right after the win of its level, on a replay the way to the next one', () => {
    const eco = { ...ECO, milestones: { levels: [3, 7], coins: 50 } };
    assert.deepEqual(Milestones.progress(eco, 2), { have: 2, need: 3, got: false });
    assert.deepEqual(Milestones.progress(eco, 3), { have: 3, need: 3, got: true });
    assert.deepEqual(Milestones.progress(eco, 3, false), { have: 0, need: 4, got: false });
    assert.equal(Milestones.progress(eco, 7, false).need, 0);
  });

  it('技能按关开放；写 0 的这个游戏没有', () => {
    const e = { ...ECO, features: { ...ECO.features, skill_none: 0 } };
    for (const f of Object.keys(e.features)) {
      const at = Features.unlockLevel(e, f);
      assert.equal(Features.isUnlocked(e, f, at - 1), false, f);
      assert.equal(Features.isUnlocked(e, f, at || 9999), at > 0, f);
    }
  });

  it('超过关卡总数后只在后一半循环', () => {
    assert.equal(Meta.levelFile(120, 120), 120);
    assert.equal(Meta.levelFile(121, 120), 61);
  });

  it('插屏频控：太早不弹', () => {
    const s = fresh(ECO, 1);
    assert.equal(Meta.shouldShowInterstitial(s, ads(), 1, NOW), false);
  });

  it('前几关不出广告：插屏第 10 关起，Banner 第 6 关起；插屏至少隔 2 关、90 秒，刚看完激励视频不弹', () => {
    const s = fresh(ECO, 1);
    const a = ads();
    assert.equal(Meta.shouldShowInterstitial(s, a, 9, 1000), false);
    assert.equal(Meta.shouldShowInterstitial(s, a, 10, 1000), true);
    Meta.markInterstitial(s, 10, 1000);
    assert.equal(Meta.shouldShowInterstitial(s, a, 11, 2000), false, '至少隔 2 关');
    assert.equal(Meta.shouldShowInterstitial(s, a, 12, 1050), false, '至少隔 90 秒');
    Meta.markRewarded(s, 1990);
    assert.equal(Meta.shouldShowInterstitial(s, a, 12, 2000), false, '刚看完激励视频');
    assert.equal(Meta.shouldShowBanner(s, a, 5), false);
    assert.equal(Meta.shouldShowBanner(s, a, 6), true);
  });
});

describe('连击', () => {
  it('startAt 起算，到档位升档，金币封顶', () => {
    const c = new Combo();
    let coins = 0;
    for (let i = 1; i <= 40; i++) {
      // The strip promises what the next hit that pays brings
      const said = c.nextCoins(ECO.combo);
      const got = c.hit(i * 0.1, ECO.combo).coins;
      if (c.count >= ECO.combo.startAt) assert.equal(got, said);
      else assert.ok(said > 0);
      coins += got;
    }
    assert.equal(c.best, 40);
    assert.equal(coins, ECO.combo.maxCoinsPerLevel);
    assert.equal(c.nextCoins(ECO.combo), 0);
  });

  it('超过窗口断连', () => {
    const c = new Combo();
    c.hit(0, ECO.combo);
    const r = c.hit(ECO.combo.windowSeconds + 1, ECO.combo);
    assert.equal(r.count, 1);
  });
});

describe('技能', () => {
  it('没解锁不能用；没库存、没免费次时要买', () => {
    const id = ECO.skills.order[0];
    const at = Skills.unlockLevel(ECO, id);
    const s = fresh(ECO, Math.max(1, at - 1));
    if (at > 1) assert.equal(Skills.canUse(s, ECO, id, 0), 'locked');
    s.level = (ECO.skills.freeAllUntil ?? 0) + 50;
    s.daily.toolFree = Object.fromEntries(ECO.skills.order.map((k) => [k, true]));
    s.daily.day = DAY;
    assert.equal(Skills.tryUse(s, ECO, id, 0, DAY, s.level, 0).reason, 'empty');
    Skills.add(s, id);
    assert.ok(Skills.tryUse(s, ECO, id, 0, DAY, s.level, 0).ok);
  });

  it('强制教学用送的那一个：扣库存、不占当天的免费次；没库存白送；前几关照旧免费', () => {
    const id = ECO.skills.order[0];
    const level = Math.max(ECO.skills.freeAllUntil ?? 0, ECO.skills.freeLevelUntil ?? 0) + 1;
    const s = fresh(ECO, level);
    s.tools[id] = 1;
    Skills.useForTutorial(s, ECO, id, DAY, level, 0);
    assert.equal(s.tools[id], 0);
    assert.ok(Skills.freeAvailable(s, id, ECO), '当天的免费次还在');
    Skills.useForTutorial(s, ECO, id, DAY, level, 0);
    assert.equal(s.tools[id], 0, '没库存也不变负');
    s.tools[id] = 1;
    Skills.useForTutorial(s, ECO, id, DAY, 1, 0);
    assert.equal(s.tools[id], 1, '前几关本来就免费');
  });
});

describe('手机日期往回调', () => {
  const MON = 4 + 7 * 100;

  it('往回一天以内不算新的一天，往后走、往回走更多都算', () => {
    assert.ok(Daily.isNewDay(MON, MON + 1));
    assert.ok(!Daily.isNewDay(MON, MON));
    assert.ok(!Daily.isNewDay(MON, MON - 1));
    assert.ok(Daily.isNewDay(MON, MON - 2), '原来的时间是错的，按新的一天算，不然要等到那天才重置');
    assert.ok(Daily.isNewDay(-1, MON), '没记过');
  });

  it('来回调不能再领一遍免费金币', () => {
    const s = fresh(ECO, 30);
    while (Meta.takeFreeCoin(s, ECO, MON));
    const coins = s.coins;
    assert.equal(Meta.takeFreeCoin(s, ECO, MON - 1), false, '调回周日');
    assert.equal(Meta.takeFreeCoin(s, ECO, MON), false, '再调回周一');
    assert.equal(s.coins, coins);
    assert.ok(Meta.takeFreeCoin(s, ECO, MON + 1), '往后走照常换天');
  });
});

describe('读档', () => {
  it('版本不对开新档，缺的字段补默认值', () => {
    const s = PlayerData.load({ version: -1 }, ECO);
    assert.equal(s.level, 1);
    const raw = JSON.parse(JSON.stringify(PlayerData.create(ECO))) as Record<string, unknown>;
    delete raw.tools;
    assert.deepEqual(PlayerData.load(raw, ECO).tools, PlayerData.create(ECO).tools);
  });

  it('类型不对的字段改好，写成字符串的数字转回来，救不回来的用默认值，别的照旧', () => {
    const base = PlayerData.create(ECO);
    const [skill, other] = ECO.skills.order;
    base.level = 42;
    base.paid = { t1: 3, t2: 1 };
    base.home.achieved = ['level_10'];
    const raw = JSON.parse(JSON.stringify(base)) as Record<string, Record<string, unknown>> & Record<string, unknown>;
    raw.coins = '60' as never;
    raw.bestCombo = null as never;
    raw.signin.count = 'x';
    raw.tools[skill] = '7';
    raw.tools[other] = null;
    raw.paid.t2 = -1;
    raw.settings.sound = 1;
    raw.settings.lang = 5;
    raw.home.achieved = ['level_10', 3];
    (raw.home.market as Record<string, unknown>).bought = [1, '2'];
    raw.savedAt = -5 as never;
    const bad: string[] = [];
    const back = PlayerData.load(raw, ECO, bad);
    const def = PlayerData.create(ECO);
    assert.equal(back.coins + 10, 70, '加法不会变成接字符串');
    assert.equal(back.bestCombo, 0);
    assert.equal(back.signin.count, def.signin.count);
    assert.equal(back.tools[skill], 7);
    assert.equal(back.tools[other], def.tools[other]);
    assert.deepEqual(back.paid, { t1: 3 });
    assert.equal(back.settings.sound, true);
    assert.ok(!('lang' in back.settings));
    assert.deepEqual(back.home.market.bought, [1]);
    assert.deepEqual(back.home.achieved, ['level_10']);
    assert.equal(back.savedAt, 0);
    assert.equal(back.level, 42, '好的字段不动');
    assert.equal(bad.length, 11);
    assert.deepEqual(PlayerData.load(structuredClone(back), ECO), back, '再读一遍不变');
  });

  it('好存档一个字段都不改；打到第几关读不出来就从星级记录推', () => {
    const bad: string[] = [];
    const s = PlayerData.create(ECO);
    assert.deepEqual(PlayerData.load(structuredClone(s), ECO, bad), s);
    assert.deepEqual(bad, [], '没记过的日子是 -1，不算错');
    for (const level of [null, 'x', 0, -3, 2.5]) {
      assert.equal(PlayerData.load({ ...PlayerData.create(ECO), level, stars: { 1: 3, 57: 1 } }, ECO).level, 58, String(level));
      assert.equal(PlayerData.load({ ...PlayerData.create(ECO), level }, ECO).level, 1);
    }
    assert.equal(PlayerData.load({ ...PlayerData.create(ECO), level: '20' }, ECO).level, 20);
  });
});

describe('Launch count (direct start only on the very first launch, owner 2026-12-10)', () => {
  it('a new save has never been opened', () => {
    assert.equal(PlayerData.create(ECO).opens, 0);
  });
  it('a save written before launches were counted counts as opened', () => {
    const old = JSON.parse(JSON.stringify(PlayerData.create(ECO))) as Record<string, unknown>;
    delete old.opens;
    assert.equal(PlayerData.load(old, ECO).opens, 1);
  });
  it('a counted save keeps its count', () => {
    const s = PlayerData.create(ECO);
    s.opens = 4;
    assert.equal(PlayerData.load(JSON.parse(JSON.stringify(s)), ECO).opens, 4);
  });
});
