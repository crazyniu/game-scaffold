// 排行榜和成就（core/meta/rank.ts、achievements.ts，docs/01 第 4.14 节）：一周从哪算起、分数怎么算、成就什么时候达成、配置和文案对得上。
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { join } from 'node:path';
import type { HomeConfig } from '../assets/scripts/core/config';
import * as Achievements from '../assets/scripts/core/meta/achievements';
import * as PlayerData from '../assets/scripts/core/meta/playerData';
import * as Rank from '../assets/scripts/core/meta/rank';
import { rankReply } from '../assets/scripts/platform/rankReply';
import * as Boards from '../assets/scripts/services/rank';
import { CONFIG, eco, fresh, readJson, ROOT } from './helpers';

const cfg = (): HomeConfig => readJson<HomeConfig>(join(CONFIG, 'home.json'));
const R: Rank.RankConfig = { weekStartUtcHour: 7 };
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
});

describe('成就', () => {
  const A = cfg().achievements;

  it('新存档一个都没有；过了 10 关拿到「过 10 关」，再查不重复给', () => {
    const s = fresh(eco(), 1);
    assert.deepEqual(Achievements.check(s, A), []);
    s.level = 11;
    assert.deepEqual(
      Achievements.check(s, A).map((d) => d.id),
      ['level_10'],
    );
    assert.deepEqual(Achievements.check(s, A), []);
    assert.deepEqual(s.home.achieved, ['level_10']);
  });

  it('一口气够好几个条件：按清单的顺序都给', () => {
    const s = fresh(eco(), 101);
    s.home.stats.released = 600;
    const got = Achievements.check(s, A).map((d) => d.id);
    assert.deepEqual(got, ['level_10', 'level_50', 'level_100', 'clear_500']);
  });

  it('一次没撞就过关：到了算数的关才记，撞过的不记', () => {
    const s = fresh(eco(), 20);
    Achievements.cleanWin(s, A, A.cleanFrom - 1, 0);
    Achievements.cleanWin(s, A, A.cleanFrom, 2);
    assert.equal(s.home.stats.cleanWins, 0);
    Achievements.cleanWin(s, A, A.cleanFrom, 0);
    assert.equal(s.home.stats.cleanWins, 1);
    assert.ok(Achievements.check(s, A).some((d) => d.id === 'clean_win'));
  });

  it('用道具、连击、每日礼包各看各的数', () => {
    const s = fresh(eco(), 1);
    Achievements.toolUsed(s);
    s.bestCombo = 20;
    s.signin.count = 7;
    const got = Achievements.check(s, A).map((d) => d.id);
    assert.deepEqual(got.sort(), ['combo_20', 'first_tool', 'signin_7']);
  });

  it('进度 0–1；达成过的一直是 1；只有一步的不报进度', () => {
    const s = fresh(eco(), 6);
    const lv10 = A.list.find((d) => d.id === 'level_10')!;
    assert.equal(Achievements.progress(s, lv10), 0.5);
    s.home.achieved.push('level_10');
    assert.equal(Achievements.progress(s, lv10), 1);
    const pending = Achievements.pending(s, A).map(([d]) => d.id);
    assert.ok(!pending.includes('level_10'));
    assert.ok(!pending.includes('first_tool') && !pending.includes('clean_win'));
    assert.ok(pending.includes('level_50'));
  });
});

describe('排行榜和成就：配置、存档、文案对得上', () => {
  it('成就的编号不重复、门槛是正数；每个成就都有名字（store/achievement-names.csv）', () => {
    const A = cfg().achievements;
    const ids = A.list.map((d) => d.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const d of A.list) assert.ok(d.need > 0, d.id);
    const names = readFileSync(join(ROOT, 'store/achievement-names.csv'), 'utf8').trim().split('\n').slice(1).map((l) => l.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/));
    assert.deepEqual(names.map((n) => n[0]), ids);
    for (const n of names) assert.ok(n.length === 19 && n.every((c) => c.trim() !== ''), `${n[0]}: a name in each of the 18 languages`);
  });

  /** Icons are drawn only by a game with platform boards (tools/store/achievements.py): once there is one, none may be missing */
  const icon = (folder: string, id: string): void => {
    if (existsSync(join(ROOT, 'store', folder))) assert.ok(existsSync(join(ROOT, 'store', folder, `${id}.png`)), `store/${folder}/${id}.png 没有`);
  };

  it('商店后台用的成就说明、点数、图标（store/）和成就清单对得上', () => {
    const A = cfg().achievements;
    const lines = readFileSync(join(ROOT, 'store/achievements.csv'), 'utf8').trim().split('\n');
    const head = lines[0].split(',');
    assert.equal(head.length, 20, '编号、点数 + 18 种语言');
    const rows = lines.slice(1).map((l) => l.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/));
    assert.deepEqual(
      rows.map((r) => r[0]),
      A.list.map((d) => d.id),
    );
    let total = 0;
    for (const r of rows) {
      assert.equal(r.length, 20, `${r[0]} 少了哪种语言`);
      for (const cell of r) assert.ok(cell.trim() !== '', `${r[0]} 有空着的`);
      const points = Number(r[1]);
      // 两个平台的规矩：每个最多 100 点、Play 要 5 的倍数、合计不超过 1000
      assert.ok(points >= 5 && points <= 100 && points % 5 === 0, `${r[0]} 的点数 ${points}`);
      total += points;
      icon('achievements', r[0]);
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
      icon('leaderboards', r[0]);
    }
  });

  it('game.json 里填了后台编号的那一端：两个榜和清单上的成就都有编号，编号不重', () => {
    type Games = { leaderboards: Record<string, string>; achievements: Record<string, string> };
    const game = readJson<{ ios: { gameCenter: Games }; android: { playGames: Games } }>(join(ROOT, 'game.json'));
    const ids = cfg().achievements.list.map((d) => d.id);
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

describe('Reading the platform boards (services/rank.ts): no page, nothing by itself', () => {
  const list: Boards.RankList = { status: 'ok', rows: [{ rank: 1, name: 'A', score: 9, me: false }], me: { rank: 7, name: 'Me', score: 3, me: true }, stale: false };
  /** A platform that writes down what it is asked */
  const source = (has: boolean, answer: () => Promise<Boards.RankList> = async () => list): Boards.RankSource & { asked: string[] } => {
    const asked: string[] = [];
    return {
      asked,
      hasCapability: () => has,
      getRankList: (board, top) => (asked.push(`${board} ${top}`), answer()),
      rankSignIn: async () => (asked.push('sign in'), true),
    };
  };

  it('without board ids nothing is asked of the platform, no sign-in either', async () => {
    const p = source(false);
    assert.deepEqual(await Boards.read(p, 'level'), { status: 'none', rows: [], me: null, stale: false });
    assert.equal(await Boards.signIn(p), false);
    assert.deepEqual(p.asked, []);
  });

  it('reads both boards, 1 to 100 places; signing in is its own call', async () => {
    const p = source(true);
    assert.deepEqual(await Boards.read(p, 'level'), list);
    await Boards.read(p, 'week', 5000);
    await Boards.read(p, 'week', 0);
    assert.deepEqual(p.asked, ['level 50', 'week 100', 'week 1']);
    assert.equal(await Boards.signIn(p), true);
  });

  it('a platform that throws is an error, not a crash', async () => {
    const got = await Boards.read(source(true, () => Promise.reject(new Error('x'))), 'week');
    assert.deepEqual(got, { status: 'error', rows: [], me: null, stale: false });
  });

  it('the own score needs no platform', () => {
    assert.equal(Boards.own(fresh(eco(), 38), 'level', 0, R), 37);
  });

  it('native answers: rows as they are, the own row marked, broken rows left out', () => {
    const got = rankReply({
      req: 1,
      status: 'ok',
      stale: true,
      rows: [{ rank: 1, name: 'A', score: 90, me: false }, { rank: 0, name: 'no place', score: 1 }, { rank: 2, score: 'x' }, null, { rank: 2, score: 80, me: true }],
      me: { rank: 2, name: 'Me', score: 80 },
    });
    assert.deepEqual(got, {
      status: 'ok',
      stale: true,
      rows: [{ rank: 1, name: 'A', score: 90, me: false }, { rank: 2, name: '', score: 80, me: true }],
      me: { rank: 2, name: 'Me', score: 80, me: true },
    });
    assert.deepEqual(rankReply({ status: 'ok', rows: [], me: null }), { status: 'ok', rows: [], me: null, stale: false }, 'nobody on the board yet');
    for (const s of ['signed_out', 'offline', 'error'] as const) assert.equal(rankReply({ status: s, rows: [], me: null }).status, s);
    for (const bad of [{}, { status: 'what' }, { status: 5 }]) assert.equal(rankReply(bad).status, 'error');
  });
});
