// 排行榜和成就（core/meta/rank.ts、achievements.ts，docs/01 第 4.14 节）：一周从哪算起、分数怎么算、成就什么时候达成、配置和文案对得上。
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { join } from 'node:path';
import type { HomeConfig } from '../assets/scripts/core/config';
import * as Achievements from '../assets/scripts/core/meta/achievements';
import * as PlayerData from '../assets/scripts/core/meta/playerData';
import * as Rank from '../assets/scripts/core/meta/rank';
import * as RankDemo from '../assets/scripts/core/meta/rankDemo';
import { Rng } from '../assets/scripts/core/rng/rng';
import { CONFIG, eco, fresh, readJson, ROOT } from './helpers';

const cfg = (): HomeConfig => readJson<HomeConfig>(join(CONFIG, 'home.json'));
const R: Rank.RankConfig = { top: 50, weekStartUtcHour: 7 };
const at = (iso: string): number => Date.parse(iso);

describe('排行榜：一周从周日 07:00（UTC）算起', () => {
  it('周日 06:59 还是上一周，07:00 换周', () => {
    // 2026-12-06 是周日
    assert.equal(new Date(at('2026-12-06T00:00:00Z')).getUTCDay(), 0);
    const before = Rank.weekOf(at('2026-12-06T06:59:59Z'), R);
    const after = Rank.weekOf(at('2026-12-06T07:00:00Z'), R);
    assert.equal(after, before + 1);
    assert.equal(Rank.weekOf(at('2026-12-13T06:59:59Z'), R), after);
    assert.equal(Rank.weekOf(at('2026-12-13T07:00:00Z'), R), after + 1);
  });

  it('这一周还剩多久：刚换周是整 7 天，换周前一秒剩一秒', () => {
    assert.equal(Rank.weekLeft(at('2026-12-06T07:00:00Z'), R), 7 * 24 * 3600_000);
    assert.equal(Rank.weekLeft(at('2026-12-13T06:59:59Z'), R), 1000);
  });

  it('交上去的周榜分数只到记着的那一周结束为止，通关榜一直有效（#74 复查）', () => {
    const s = fresh(eco(), 1);
    // 周日 06:59 放走 1200 只（第一周），07:01 换周后又放走 18 只
    Rank.addReleased(s, 1200, at('2026-12-13T06:59:00Z'), R);
    assert.equal(Rank.score(s, 'week', at('2026-12-13T06:59:00Z'), R), 1200);
    const first = Rank.until(s, 'week', R);
    assert.equal(first, at('2026-12-13T07:00:00Z'), '旧一周的分数 07:00 以后就扔');
    Rank.addReleased(s, 18, at('2026-12-13T07:01:00Z'), R);
    assert.equal(Rank.score(s, 'week', at('2026-12-13T07:01:00Z'), R), 18);
    assert.equal(Rank.until(s, 'week', R), at('2026-12-20T07:00:00Z'), '新一周的到得晚，原生拿它顶掉旧的');
    assert.equal(Rank.until(s, 'level', R), 0);
  });

  it('手机时间调回上一周：分数还是记着的那一周的，到期也按那一周', () => {
    const s = fresh(eco(), 1);
    Rank.addReleased(s, 30, at('2026-12-14T10:00:00Z'), R);
    assert.equal(Rank.score(s, 'week', at('2026-12-10T10:00:00Z'), R), 30);
    assert.equal(Rank.until(s, 'week', R), at('2026-12-20T07:00:00Z'));
  });
});

describe('排行榜：分数', () => {
  it('通关榜是过了多少关（存档的 level 是接着要打的那一关）', () => {
    assert.equal(Rank.score(fresh(eco(), 1), 'level', 0, R), 0);
    assert.equal(Rank.score(fresh(eco(), 38), 'level', 0, R), 37);
  });

  it('放走的只数记进累计和本周；换周本周清零、累计不动', () => {
    const s = fresh(eco(), 10);
    const mon = at('2026-12-07T12:00:00Z');
    Rank.addReleased(s, 20, mon, R);
    Rank.addReleased(s, 15, mon + 3600_000, R);
    assert.equal(Rank.score(s, 'week', mon, R), 35);
    assert.equal(s.home.stats.released, 35);
    // 下一周
    const next = at('2026-12-14T12:00:00Z');
    assert.equal(Rank.score(s, 'week', next, R), 0);
    Rank.addReleased(s, 8, next, R);
    assert.equal(Rank.score(s, 'week', next, R), 8);
    assert.equal(s.home.stats.released, 43);
  });

  it('手机时间调回上一周：本周的数不清，调回来还是原来那些', () => {
    const s = fresh(eco(), 10);
    const now = at('2026-12-09T12:00:00Z');
    Rank.addReleased(s, 30, now, R);
    const back = at('2026-12-01T12:00:00Z');
    assert.equal(Rank.score(s, 'week', back, R), 30);
    Rank.addReleased(s, 5, back, R);
    assert.equal(Rank.score(s, 'week', now, R), 35);
  });

  it('0 只、负数不记', () => {
    const s = fresh(eco(), 10);
    Rank.addReleased(s, 0, at('2026-12-09T12:00:00Z'), R);
    Rank.addReleased(s, -3, at('2026-12-09T12:00:00Z'), R);
    assert.equal(s.home.stats.released, 0);
    assert.equal(s.home.stats.week, -1);
  });

  it('同一个名字每次挑到同一个头像，落在范围里', () => {
    for (const name of ['Mia', '小田', 'يوسف', '']) {
      const i = Rank.pick(name, 27);
      assert.equal(i, Rank.pick(name, 27));
      assert.ok(i >= 0 && i < 27);
    }
    assert.equal(Rank.pick('x', 0), 0);
  });
});

describe('排行榜：模拟榜（用户 2026-12-08：先用模拟数据，别人的数都偏高）', () => {
  const rc = (): Rank.RankConfig => cfg().rank;

  it('配置：榜单页画模拟榜；名字够 top 个、不重名', () => {
    const r = rc();
    assert.equal(r.source, 'demo');
    const names = r.demo!.names;
    assert.ok(names.length >= r.top, `名字 ${names.length} 个，少于 top ${r.top}`);
    assert.equal(new Set(names).size, names.length, '有重名');
  });

  it('前 top 名、从高到低、名次从 1 连着排；同一时刻每次一样', () => {
    const r = rc();
    const now = at('2026-12-20T12:00:00Z');
    for (const board of Rank.BOARDS) {
      const a = RankDemo.demoList(r, board, now, 0, r.top);
      assert.equal(a.rows.length, r.top);
      assert.equal(a.me, null, '没分不上榜');
      a.rows.forEach((row, i) => {
        assert.equal(row.rank, i + 1);
        if (i > 0) assert.ok(row.score <= a.rows[i - 1].score, `${board} 第 ${i + 1} 名比上一名高`);
      });
      assert.deepEqual(RankDemo.demoList(r, board, now, 0, r.top), a);
    }
  });

  it('自己按分数插进去；排在 top 名以外也有名次，同分别人在前', () => {
    const r = rc();
    const now = at('2026-12-20T12:00:00Z');
    const low = RankDemo.demoList(r, 'level', now, 19, r.top);
    assert.ok(low.me && low.me.rank > r.top, '刚开排行榜的第 19 关排在前 50 名以外');
    assert.ok(!low.rows.some((x) => x.me));
    const high = RankDemo.demoList(r, 'level', now, 100000, r.top);
    assert.equal(high.me?.rank, 1);
    assert.equal(high.rows[0].me, true);
    const tie = RankDemo.demoList(r, 'level', now, high.rows[1].score, r.top);
    const other = tie.rows.find((x) => !x.me && x.score === tie.me!.score);
    assert.ok(other && other.rank < tie.me!.rank);
  });

  it('别人的数都偏高：通关榜从配置的数起，日子越往后越高', () => {
    const r = rc();
    const d = r.demo!;
    const start = RankDemo.demoList(r, 'level', at(`${d.level.from}T00:00:00Z`), 0, r.top);
    assert.ok(Math.abs(start.rows[0].score - d.level.top) <= 1);
    assert.ok(start.rows[r.top - 1].score >= d.level.bottom);
    const later = RankDemo.demoList(r, 'level', at(`${d.level.from}T00:00:00Z`) + 30 * 86_400_000, 0, r.top);
    assert.ok(later.rows[0].score > start.rows[0].score + 20, '一个月后第一名多过了二十多关');
    assert.ok(later.rows[r.top - 1].score > start.rows[r.top - 1].score);
  });

  it('本周榜：周初小、周末大，换周换一批排名', () => {
    const r = rc();
    const sun = at('2026-12-13T07:00:00Z');
    const early = RankDemo.demoList(r, 'week', sun + 3600_000, 0, r.top);
    const late = RankDemo.demoList(r, 'week', sun + 6.9 * 86_400_000, 0, r.top);
    assert.ok(early.rows[0].score > 0);
    assert.ok(late.rows[0].score > early.rows[0].score * 5);
    assert.ok(late.rows[0].score <= r.demo!.week.top * 1.15 + 1);
    const next = RankDemo.demoList(r, 'week', sun + 7 * 86_400_000 + 6.9 * 86_400_000, 0, r.top);
    assert.notDeepEqual(next.rows.slice(0, 5).map((x) => x.name), late.rows.slice(0, 5).map((x) => x.name));
  });
});

describe('成就', () => {
  const A = cfg().achievements;
  const facts = { collection: 9 };

  it('新存档一个都没有；过了 10 关拿到「过 10 关」，再查不重复给', () => {
    const s = fresh(eco(), 1);
    assert.deepEqual(Achievements.check(s, A, facts), []);
    s.level = 11;
    assert.deepEqual(
      Achievements.check(s, A, facts).map((d) => d.id),
      ['level_10'],
    );
    assert.deepEqual(Achievements.check(s, A, facts), []);
    assert.deepEqual(s.home.achieved, ['level_10']);
  });

  it('一口气够好几个条件：按清单的顺序都给', () => {
    const s = fresh(eco(), 101);
    s.home.stats.released = 600;
    const got = Achievements.check(s, A, facts).map((d) => d.id);
    // four done: the first honor tier (3 others done) comes last in the same pass
    assert.deepEqual(got, ['level_10', 'level_50', 'level_100', 'clear_500', 'honor_3']);
  });

  it('一次没撞就过关：到了算数的关才记，撞过的不记', () => {
    const s = fresh(eco(), 20);
    Achievements.cleanWin(s, A, A.cleanFrom - 1, 0);
    Achievements.cleanWin(s, A, A.cleanFrom, 2);
    assert.equal(s.home.stats.cleanWins, 0);
    Achievements.cleanWin(s, A, A.cleanFrom, 0);
    assert.equal(s.home.stats.cleanWins, 1);
    assert.ok(Achievements.check(s, A, facts).some((d) => d.id === 'clean_win'));
  });

  it('用道具、连击、签到、收藏各看各的数', () => {
    const s = fresh(eco(), 1);
    Achievements.toolUsed(s);
    s.bestCombo = 20;
    s.signin.count = 7;
    const got = Achievements.check(s, A, { collection: 10 }).map((d) => d.id);
    assert.deepEqual(got.sort(), ['collect_10', 'combo_20', 'first_tool', 'honor_3', 'signin_7']);
  });

  it('进度 0–1；达成过的一直是 1；只有一步的不报进度', () => {
    const s = fresh(eco(), 6);
    const lv10 = A.list.find((d) => d.id === 'level_10')!;
    assert.equal(Achievements.progress(s, lv10, facts), 0.5);
    s.home.achieved.push('level_10');
    assert.equal(Achievements.progress(s, lv10, facts), 1);
    const pending = Achievements.pending(s, A, facts).map(([d]) => d.id);
    assert.ok(!pending.includes('level_10'));
    assert.ok(!pending.includes('first_tool') && !pending.includes('clean_win'));
    assert.ok(pending.includes('level_50'));
  });
});

describe('排行榜和成就：配置、存档、文案对得上', () => {
  it('成就的编号不重复、门槛是正数；每个成就都有名字（ACH_<编号>）', () => {
    const A = cfg().achievements;
    const ids = A.list.map((d) => d.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const d of A.list) assert.ok(d.need > 0, d.id);
    const strings = readFileSync(join(ROOT, 'i18n/strings.csv'), 'utf8');
    for (const id of ids) assert.ok(strings.includes(`\nACH_${id.toUpperCase()},`), `strings.csv 缺 ACH_${id.toUpperCase()}`);
  });

  it('商店后台用的成就说明、点数、图标（store/）和成就清单对得上', () => {
    const A = cfg().achievements;
    const lines = readFileSync(join(ROOT, 'store/achievements.csv'), 'utf8').trim().split('\n');
    const head = lines[0].split(',');
    assert.equal(head.length, 20, '编号、点数 + 18 种语言');
    const rows = lines.slice(1).map((l) => l.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/));
    // honor tiers (local) are in-game only, not in the store consoles
    assert.deepEqual(
      rows.map((r) => r[0]),
      A.list.filter((d) => !d.local).map((d) => d.id),
    );
    let total = 0;
    for (const r of rows) {
      assert.equal(r.length, 20, `${r[0]} 少了哪种语言`);
      for (const cell of r) assert.ok(cell.trim() !== '', `${r[0]} 有空着的`);
      const points = Number(r[1]);
      // 两个平台的规矩：每个最多 100 点、Play 要 5 的倍数、合计不超过 1000
      assert.ok(points >= 5 && points <= 100 && points % 5 === 0, `${r[0]} 的点数 ${points}`);
      total += points;
      assert.ok(existsSync(join(ROOT, `store/achievements/${r[0]}.png`)), `store/achievements/${r[0]}.png 没有`);
      // 说明里写的数就是门槛（「一次没撞」写的是从第几关起算）
      const d = A.list.find((x) => x.id === r[0])!;
      const n = d.kind === 'clean' ? A.cleanFrom : d.need;
      if (d.need > 1 || d.kind === 'clean') assert.ok(r[head.indexOf('zh_CN')].includes(String(n)), `${r[0]} 的说明里没有 ${n}`);
    }
    assert.ok(total <= 1000);
  });

  it('商店后台用的榜名、图标（store/）：两个榜、18 种语言都有，苹果的不超 30 个字', () => {
    const lines = readFileSync(join(ROOT, 'store/leaderboards.csv'), 'utf8').trim().split('\n');
    const head = lines[0].split(',');
    assert.equal(head.length, 20, '编号、哪个商店 + 18 种语言');
    const rows = lines.slice(1).map((l) => l.split(','));
    // 通关榜两个商店同名；周榜各一条（苹果的是每期一周的榜，Play 的同一个榜还能看「全部」，名字不能叫「本周」）
    assert.deepEqual(
      rows.map((r) => `${r[0]}/${r[1]}`),
      ['level/both', 'week/ios', 'week/android'],
    );
    for (const r of rows) {
      assert.equal(r.length, 20, `${r[0]}/${r[1]} 少了哪种语言`);
      for (const cell of r) assert.ok(cell.trim() !== '', `${r[0]}/${r[1]} 有空着的`);
      // App Store Connect 的榜名最长 30 个字，Play 是 100
      const max = r[1] === 'android' ? 100 : 30;
      for (const name of r.slice(2)) assert.ok([...name].length <= max, `${r[0]}/${r[1]} 的「${name}」超过 ${max} 个字`);
      assert.ok(existsSync(join(ROOT, `store/leaderboards/${r[0]}.png`)), `store/leaderboards/${r[0]}.png 没有`);
    }
  });

  it('game.json 里填了后台编号的那一端：两个榜和清单上的成就都有编号，编号不重', () => {
    type Games = { leaderboards: Record<string, string>; achievements: Record<string, string> };
    const game = readJson<{ ios: { gameCenter: Games }; android: { playGames: Games } }>(join(ROOT, 'game.json'));
    const ids = cfg().achievements.list.filter((d) => !d.local).map((d) => d.id);
    for (const [where, g] of [
      ['ios.gameCenter', game.ios.gameCenter],
      ['android.playGames', game.android.playGames],
    ] as const) {
      if (!g.leaderboards.level && !g.leaderboards.week) continue; // 这一端还没建
      const all = [g.leaderboards.level, g.leaderboards.week, ...ids.map((id) => g.achievements[id])];
      for (const [i, v] of all.entries()) assert.ok(v, `${where} 缺 ${['level', 'week', ...ids][i]} 的编号`);
      assert.equal(new Set(all).size, all.length, `${where} 有重复的编号`);
    }
  });

  it('收藏数的成就够得着：卡牌总数不比门槛少', () => {
    const c = cfg();
    const cards = readJson<{ cards: unknown[] }>(join(CONFIG, 'cards.json')).cards;
    const need = Math.max(...c.achievements.list.filter((d) => d.kind === 'collection').map((d) => d.need));
    assert.ok(cards.length >= need);
  });

  it('新存档带着排行榜的数和成就；老存档（没有这两样）读进来补上', () => {
    const e = eco();
    const s = PlayerData.create(e);
    assert.deepEqual(s.home.stats, Rank.fresh());
    assert.deepEqual(s.home.achieved, []);
    const old = JSON.parse(JSON.stringify(s)) as { home: Record<string, unknown> };
    delete old.home.stats;
    delete old.home.achieved;
    const back = PlayerData.load(old, e);
    assert.deepEqual(back.home.stats, Rank.fresh());
    assert.deepEqual(back.home.achieved, []);
  });

  it('存档里的成就名单混进了不是字符串的东西：读进来去掉', () => {
    const e = eco();
    const raw = JSON.parse(JSON.stringify(PlayerData.create(e))) as { home: { achieved: unknown[] } };
    raw.home.achieved = ['level_10', 5, null];
    assert.deepEqual(PlayerData.load(raw, e).home.achieved, ['level_10']);
  });
});

describe('In-game achievements page: rewards and honor tiers (scaffold #26)', () => {
  const A = cfg().achievements;
  const E = eco();
  const facts = { collection: 0 };

  it('every achievement has a reward; honor tiers are local and the last needs all the others', () => {
    for (const d of A.list) assert.ok(d.reward && Object.keys(d.reward).length > 0, d.id);
    const honors = A.list.filter((d) => d.kind === 'honor');
    assert.ok(honors.length > 0 && honors.every((d) => d.local));
    assert.equal(Math.max(...honors.map((d) => d.need)), A.list.filter((d) => d.kind !== 'honor').length);
  });

  it('claim once: only when done; boosters / coins granted; red-dot count drops', () => {
    const s = fresh(E, 11);
    assert.equal(Achievements.claim(s, A, 'level_10', 0, E, new Rng(1)), null, 'not done yet');
    Achievements.check(s, A, facts);
    assert.equal(Achievements.claimable(s, A), 1);
    const coins = s.coins;
    const tools = Object.values(s.tools).reduce((a, b) => a + b, 0);
    const got = Achievements.claim(s, A, 'level_10', 0, E, new Rng(1));
    assert.ok(got && got.length > 0);
    const r = A.list.find((d) => d.id === 'level_10')!.reward!;
    assert.equal(s.coins - coins, r.coins ?? 0);
    assert.ok(Object.values(s.tools).reduce((a, b) => a + b, 0) > tools);
    assert.equal(Achievements.claim(s, A, 'level_10', 0, E, new Rng(1)), null, 'twice');
    assert.equal(Achievements.claimable(s, A), 0);
  });

  it('page order: claimable, then in progress (closest first), claimed last', () => {
    const s = fresh(E, 11);
    Achievements.check(s, A, facts);
    Achievements.toolUsed(s);
    Achievements.check(s, A, facts);
    Achievements.claim(s, A, 'first_tool', 0, E, new Rng(1));
    const ids = Achievements.order(s, A, facts).map((d) => d.id);
    assert.equal(ids[0], 'level_10');
    assert.equal(ids[ids.length - 1], 'first_tool');
    assert.ok(ids.indexOf('level_50') < ids.indexOf('level_100'), 'closer first');
  });

  it('old saves without achClaimed load and can claim', () => {
    const raw = JSON.parse(JSON.stringify(fresh(E, 11))) as { home: Record<string, unknown> };
    delete raw.home.achClaimed;
    const s = PlayerData.load(raw, E);
    assert.deepEqual(s.home.achClaimed, []);
    Achievements.check(s, A, facts);
    assert.ok(Achievements.claim(s, A, 'level_10', 0, E, new Rng(1)));
  });
});
