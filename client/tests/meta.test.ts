// 外围系统（core/meta）的规则：数值从 economy.json 读，不在测试里写死，改了数值测试照样过；改了规则要改这里。
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as Album from '../assets/scripts/core/meta/album';
import { Combo } from '../assets/scripts/core/meta/combo';
import * as Daily from '../assets/scripts/core/meta/daily';
import * as DailyChallenge from '../assets/scripts/core/meta/dailyChallenge';
import * as Features from '../assets/scripts/core/meta/features';
import * as LevelChest from '../assets/scripts/core/meta/levelChest';
import * as Lives from '../assets/scripts/core/meta/lives';
import * as Meta from '../assets/scripts/core/meta/meta';
import * as PlayerData from '../assets/scripts/core/meta/playerData';
import * as Settle from '../assets/scripts/core/meta/settle';
import * as Skills from '../assets/scripts/core/meta/skills';
import * as Stars from '../assets/scripts/core/meta/stars';
import * as Tasks from '../assets/scripts/core/meta/tasks';
import * as Wheel from '../assets/scripts/core/meta/wheel';
import { Rng } from '../assets/scripts/core/rng/rng';
import type { EconomyConfig } from '../assets/scripts/core/config';
import { join } from 'node:path';
import { CONFIG, ads, cards, eco as loadEco, fresh, readJson } from './helpers';

const ECO = loadEco();
/** The star rules a game can turn on (economy.json `stars`; off in the scaffold since 2026-12-12, as in Animal Out) */
const STARS: NonNullable<EconomyConfig['stars']> = {
  twoStarLine: { normal: 1, hard: 2, boss: 3 },
  first3: { normal: { coins: 10 }, hard: { coins: 20, card: 'uncommon' }, boss: { coins: 30, skill: 1 } },
  earlyUntil: 20,
  earlyCoins: 10,
};
const CARDS = cards();
const NOW = 3_000_000;
const DAY = 100;

describe('生命', () => {
  it('按 regenSeconds 恢复，离线只恢复到上限', () => {
    const s = fresh(ECO, 30);
    s.lives.count = 0;
    s.lives.stamp = NOW;
    s.lives.lastNow = NOW;
    assert.equal(Lives.count(s, ECO, NOW + ECO.lives.regenSeconds), 1);
    assert.equal(Lives.count(s, ECO, NOW + ECO.lives.regenSeconds * 100), ECO.lives.max);
  });

  it('前几关不扣命；无限生命期间不扣', () => {
    const s = fresh(ECO, 30);
    assert.equal(Lives.lose(s, ECO, ECO.lives.freeUntilLevel, true, NOW), false);
    Lives.grantUnlimited(s, 600, NOW);
    assert.equal(Lives.lose(s, ECO, 30, true, NOW + 10), false);
  });

  it('金币补满：不比一条条买缺的那几条贵，缺得多了才是整价', () => {
    const { max, buyOneCoins, refillCoins } = ECO.lives;
    const s = fresh(ECO, 30);
    assert.equal(Lives.refillPrice(s, ECO, NOW), 0, '满命');
    for (let missing = 1; missing <= max; missing++) {
      s.lives.count = max - missing;
      s.lives.stamp = NOW;
      s.lives.lastNow = NOW;
      const price = Lives.refillPrice(s, ECO, NOW);
      assert.equal(price, Math.min(refillCoins, missing * buyOneCoins), `缺 ${missing} 条`);
      s.coins = price;
      assert.ok(Lives.buyRefill(s, ECO, NOW));
      assert.equal(s.coins, 0);
      assert.equal(Lives.count(s, ECO, NOW), max);
    }
    s.coins = 100000;
    assert.equal(Lives.buyRefill(s, ECO, NOW), false, '满命不能买');
  });
});

describe('结算与进度', () => {
  it('过当前关：发金币、进度 +1、当天首胜送转盘次数和无限生命', () => {
    const s = fresh(ECO, 7);
    const r = Settle.win(s, ECO, { level: 7, challenge: false, day: DAY, now: NOW });
    assert.equal(s.level, 8);
    assert.equal(r.coins, ECO.levelCoins);
    assert.ok(r.first_win);
    assert.ok(Wheel.spinsLeft(s, ECO, DAY) > 0);
  });

  it('重玩旧关不推进度', () => {
    const s = fresh(ECO, 20);
    Settle.win(s, ECO, { level: 3, challenge: false, day: DAY, now: NOW });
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
    Settle.win(s, ECO, { level: 10, challenge: false, day: DAY, now: NOW });
    assert.deepEqual(s.fails, before);
    assert.equal(Meta.easeFor(s, ECO, 30), ease);
    Settle.win(s, ECO, { level: 30, challenge: false, day: DAY, now: NOW });
    assert.deepEqual(s.fails, { level: 0, count: 0 });
  });

  it('功能按关开放', () => {
    for (const f of Object.keys(ECO.features)) {
      const at = Features.unlockLevel(ECO, f);
      if (Features.isOff(ECO, f)) {
        assert.equal(Features.isUnlocked(ECO, f, 9999), false, f);
        continue;
      }
      assert.equal(Features.isUnlocked(ECO, f, at - 1), false, f);
      assert.equal(Features.isUnlocked(ECO, f, at), true, f);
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
    const rng = new Rng(1);
    let coins = 0;
    for (let i = 1; i <= 40; i++) coins += c.hit(i * 0.1, ECO.combo, rng, false).coins;
    assert.equal(c.best, 40);
    assert.equal(coins, ECO.combo.maxCoinsPerLevel);
  });

  it('超过窗口断连', () => {
    const c = new Combo();
    const rng = new Rng(1);
    c.hit(0, ECO.combo, rng);
    const r = c.hit(ECO.combo.windowSeconds + 1, ECO.combo, rng);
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
  // 1970-01-05 是周一（weekOf 从周一起算）：往回调一天会跨周
  const MON = 4 + 7 * 100;

  it('往回一天以内不算新的一天，往后走、往回走更多都算', () => {
    assert.ok(Daily.isNewDay(MON, MON + 1));
    assert.ok(!Daily.isNewDay(MON, MON));
    assert.ok(!Daily.isNewDay(MON, MON - 1));
    assert.ok(Daily.isNewDay(MON, MON - 2), '原来的时间是错的，按新的一天算，不然要等到那天才重置');
    assert.ok(Daily.isNewDay(-1, MON), '没记过');
  });

  it('来回调不能再领一遍免费金币，本周积分和宝箱不清', () => {
    const s = fresh(ECO, 30);
    while (Meta.takeFreeCoin(s, ECO, MON));
    const coins = s.coins;
    s.week.points = 120;
    s.week.taskClaimed = [0];
    assert.equal(Meta.takeFreeCoin(s, ECO, MON - 1), false, '调回周日');
    assert.equal(Meta.takeFreeCoin(s, ECO, MON), false, '再调回周一');
    assert.equal(s.coins, coins);
    assert.equal(s.week.points, 120);
    assert.deepEqual(s.week.taskClaimed, [0]);
    assert.ok(Meta.takeFreeCoin(s, ECO, MON + 1), '往后走照常换天');
  });

  it('每日任务、赢过的每日挑战同理', () => {
    const s = fresh(ECO, 30);
    const rng = new Rng(5);
    const ids = Tasks.list(s, ECO, MON).map((t) => t.id);
    Tasks.add(s, ECO, MON, ids[0], 1);
    const done = Tasks.progress(s, ECO, ids[0], MON);
    assert.equal(Tasks.progress(s, ECO, ids[0], MON - 1), done);

    DailyChallenge.win(s, ECO, CARDS, MON, NOW, rng);
    const coins = s.coins;
    assert.equal(DailyChallenge.enter(s, ECO, MON - 1, 'free'), false);
    assert.deepEqual(DailyChallenge.win(s, ECO, CARDS, MON - 1, NOW, rng).prizes, []);
    assert.equal(s.coins, coins);
    assert.ok(!DailyChallenge.wonToday(s, MON + 1), '正常换日');
  });
});

describe('转盘、任务、宝箱、星级、收藏、每日挑战', () => {
  it('转盘：每天的免费次用完就没有了', () => {
    const s = fresh(ECO, 30);
    const rng = new Rng(3);
    const n = Wheel.spinsLeft(s, ECO, DAY);
    for (let i = 0; i < n; i++) Wheel.spin(s, ECO, CARDS, rng, DAY, NOW, 'spin');
    assert.equal(Wheel.spinsLeft(s, ECO, DAY), 0);
  });

  it('转盘概率加起来 100%', () => {
    const sum = Wheel.odds(ECO).reduce((a, o) => a + o.percent, 0);
    const pity = Wheel.pityOdds(ECO);
    assert.ok(pity.length > 0);
    assert.ok(pity.every((o) => o.rarity === 'epic' || o.rarity === 'legend'));
    assert.ok(Math.abs(pity.reduce((a, o) => a + o.percent, 0) - 100) < 0.001);
    assert.ok(Math.abs(sum - 100) < 0.01);
  });

  it('每日任务：每天 count 项，做完能领积分宝箱', () => {
    const s = fresh(ECO, 30);
    const list = Tasks.list(s, ECO, DAY);
    assert.equal(list.length, ECO.tasks?.count);
    for (const t of list) Tasks.add(s, ECO, DAY, t.id, t.goal);
    assert.ok(Tasks.claimable(s, ECO, DAY) > 0);
  });

  it('当天广告没了（平台层把它筛出池子）：看广告那项腾出来补一项，别的任务和进度不动；广告又回来也不多发', () => {
    const noAds = structuredClone(ECO);
    const tc = noAds.tasks;
    assert.ok(tc);
    tc.pool = tc.pool.filter((t) => t.cap === undefined);
    const s = fresh(ECO, 35);
    const before = Tasks.list(s, ECO, DAY).map((t) => t.id);
    assert.ok(before.some((id) => !tc.pool.some((t) => t.id === id)), '原来有看广告的任务');
    Tasks.add(s, ECO, DAY, before[0], 1);
    const week = s.week.points;
    const now = Tasks.list(s, noAds, DAY).map((t) => t.id);
    assert.equal(now.length, before.length);
    assert.equal(new Set(now).size, now.length);
    const kept = before.filter((id) => tc.pool.some((t) => t.id === id));
    assert.deepEqual(now.slice(0, kept.length), kept);
    assert.equal(Tasks.progress(s, noAds, before[0], DAY), 1);
    assert.equal(s.week.points, week);
    assert.deepEqual(Tasks.list(s, ECO, DAY).map((t) => t.id), now, '广告又回来：还是这几项');
    assert.deepEqual(Tasks.list(s, ECO, DAY + 1).map((t) => t.id), Tasks.pick(ECO, DAY + 1, 35), '第二天重新定表');
  });

  it('过关宝箱：收藏开放前不出卡', () => {
    const s = fresh(ECO, 2);
    const rng = new Rng(4);
    for (let i = 0; i < 30; i++) assert.notEqual(LevelChest.open(s, ECO, CARDS, 2, false, rng).kind, 'card');
  });

  it('星级：不用道具三颗星', () => {
    assert.equal(Stars.starsFor(ECO, 'normal', 0), 3);
  });

  it('收藏：每一册的卡都在 cards.json 里，开放后卡池只出开放的册子', () => {
    const ids = new Set(CARDS.map((c) => c.id));
    for (const b of ECO.album.books) for (const id of b.cards) assert.ok(ids.has(id), `${id} 不在 cards.json`);
    const pool = Album.pool(ECO, CARDS, ECO.album.books[0].unlock);
    assert.deepEqual(new Set(pool.map((c) => c.id)), new Set(ECO.album.books[0].cards));
  });

  it('每日挑战：当天免费一次，第一步走了才记', () => {
    const s = fresh(ECO, 30);
    assert.ok(DailyChallenge.canStartFree(s, DAY));
    DailyChallenge.enter(s, ECO, DAY, 'free');
    assert.equal(DailyChallenge.isFree(s, DAY), false);
  });

  it('每日挑战：当天进过就定了是哪一关，主线往前打了也不换', () => {
    const s = fresh(ECO, 30);
    const step = ECO.dailyChallenge.levelStep;
    const first = DailyChallenge.todayLevel(s, DAY, step, 200);
    DailyChallenge.enter(s, ECO, DAY, 'free', first);
    s.level = 120;
    assert.equal(DailyChallenge.todayLevel(s, DAY, step, 200), first);
    assert.equal(DailyChallenge.todayLevel(s, DAY + 1, step, 200), DailyChallenge.levelFor(DAY + 1, 120, step, 200));
  });

  it('每日挑战：看完的重试广告记在存档里，进成关才用掉，只当天有效', () => {
    const s = fresh(ECO, 30);
    DailyChallenge.enter(s, ECO, DAY, 'free');
    assert.equal(DailyChallenge.adPaid(s, DAY), false);
    DailyChallenge.markAd(s, DAY);
    assert.ok(DailyChallenge.adPaid(s, DAY));
    assert.equal(DailyChallenge.adPaid(s, DAY + 1), false);
    assert.ok(DailyChallenge.enter(s, ECO, DAY, 'ad'));
    assert.equal(DailyChallenge.adPaid(s, DAY), false);
  });

  it('读档：版本不对开新档，缺的字段补默认值', () => {
    const s = PlayerData.load({ version: -1 }, ECO);
    assert.equal(s.level, 1);
    const raw = JSON.parse(JSON.stringify(PlayerData.create(ECO))) as Record<string, unknown>;
    delete raw.stars;
    assert.deepEqual(PlayerData.load(raw, ECO).stars, {});
  });

  it('读档：类型不对的字段改好，写成字符串的数字转回来，救不回来的用默认值，别的照旧', () => {
    const base = PlayerData.create(ECO);
    const [skill, other] = ECO.skills.order;
    const [a, b] = CARDS.map((c) => c.id);
    base.level = 42;
    base.cards = { [a]: 3, [b]: 1 };
    base.tasks.ids = ['win'];
    const raw = JSON.parse(JSON.stringify(base)) as Record<string, Record<string, unknown>> & Record<string, unknown>;
    raw.coins = '60' as never;
    raw.bestCombo = null as never;
    raw.lives.count = 'x';
    raw.tools[skill] = '7';
    raw.tools[other] = null;
    raw.cards[b] = -1;
    raw.settings.sound = 1;
    raw.settings.lang = 5;
    raw.album.claimed = [1, '2'];
    raw.tasks.ids = ['win', 3];
    raw.avatar = {} as never;
    raw.savedAt = -5 as never;
    const bad: string[] = [];
    const back = PlayerData.load(raw, ECO, bad);
    const def = PlayerData.create(ECO);
    assert.equal(back.coins + 10, 70, '加法不会变成接字符串');
    assert.equal(back.bestCombo, 0);
    assert.equal(back.lives.count, def.lives.count);
    assert.equal(back.tools[skill], 7);
    assert.equal(back.tools[other], def.tools[other]);
    assert.deepEqual(back.cards, { [a]: 3 });
    assert.equal(back.settings.sound, true);
    assert.ok(!('lang' in back.settings) && !('avatar' in back));
    assert.deepEqual(back.album.claimed, [1]);
    assert.deepEqual(back.tasks.ids, ['win']);
    assert.equal(back.savedAt, 0);
    assert.equal(back.level, 42, '好的字段不动');
    assert.equal(bad.length, 12);
    assert.deepEqual(PlayerData.load(structuredClone(back), ECO), back, '再读一遍不变');
  });

  it('读档：好存档一个字段都不改；打到第几关读不出来就从星级记录推', () => {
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

describe('Meta loop defaults (scaffold #29)', () => {
  const albumOn = (): typeof ECO => ({ ...ECO, features: { ...ECO.features, album: 8 } });

  it('free gift, wheel, weekly task tiers and the album are off by default', () => {
    const home = readJson<{ side: string[] }>(join(CONFIG, 'home.json'));
    assert.equal(home.side.includes('gift'), false);
    assert.equal(Features.isOff(ECO, 'wheel'), true);
    assert.equal(Features.isOff(ECO, 'album'), true);
    assert.deepEqual(Tasks.tiers(ECO, 'week'), []);
  });

  it('level chest by chest.kinds (hard / super hard here; the default [] = none); missing chest.kinds = every kind', () => {
    const hard = { ...ECO, chest: { ...ECO.chest, kinds: ['hard', 'boss'] as ('hard' | 'boss')[] } };
    for (const [args, ok] of [
      [{ challenge: false }, false],
      [{ challenge: true }, true],
      [{ challenge: true, boss: true }, true],
    ] as const) {
      const s = fresh(ECO, 30);
      assert.equal(Settle.win(s, hard, { level: 30, day: DAY, now: NOW, ...args }).chest_ok, ok, JSON.stringify(args));
      assert.equal(Settle.win(fresh(ECO, 30), ECO, { level: 30, day: DAY, now: NOW, ...args }).chest_ok, false);
    }
    const all = { ...ECO, chest: { ...ECO.chest, kinds: undefined } };
    assert.equal(Settle.win(fresh(all, 30), all, { level: 30, challenge: false, day: DAY, now: NOW }).chest_ok, true);
  });

  it('album off: chest, daily challenge, task tiers and 3-star rewards give boosters, never cards', () => {
    const s = fresh(ECO, 60);
    const rng = new Rng(7);
    for (let i = 0; i < 20; i++) {
      const r = LevelChest.open(s, ECO, CARDS, 60 + i, true, rng);
      assert.equal(r.kind, 'skill');
    }
    const d = DailyChallenge.win(s, ECO, CARDS, DAY, NOW, rng);
    assert.ok(d.prizes.every((p) => p.kind !== 'card'));
    assert.ok(d.prizes.some((p) => p.kind === 'skill'));
    const t = fresh(ECO, 60);
    const tiers = Tasks.tiers(ECO, 'day');
    const k = tiers.findIndex((x) => x.card);
    if (k >= 0) {
      for (const x of Tasks.list(t, ECO, DAY)) Tasks.add(t, ECO, DAY, x.id, 999);
      assert.ok(Tasks.canClaim(t, ECO, 'day', k, DAY));
      const got = Tasks.claim(t, ECO, CARDS, 'day', k, DAY, NOW, rng);
      assert.ok(got.length > 0 && got.every((p) => p.kind !== 'card'));
    }
    const st = fresh(ECO, 60);
    const before = Object.values(st.tools).reduce((a, b) => a + b, 0);
    // stars are off by default (Animal Out); a game that turns them on gets boosters instead of cards while the album is off
    const se = { ...ECO, stars: STARS };
    const r = Stars.record(st, se, 40, 'hard', 0, Album.pool(se, CARDS, 60), rng, false);
    assert.equal(r.first3?.card, null);
    assert.equal(Object.values(st.tools).reduce((a, b) => a + b, 0) - before, (STARS.first3.hard.skill ?? 0) + (STARS.first3.hard.card ? 1 : 0));
  });

  it('album on: the same rewards still give cards', () => {
    const e = albumOn();
    const s = fresh(e, 60);
    const d = DailyChallenge.win(s, e, CARDS, DAY, NOW, new Rng(7));
    assert.ok(d.prizes.some((p) => p.kind === 'card'));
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
