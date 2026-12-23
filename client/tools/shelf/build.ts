// Level tool of the shelf gameplay.
//   gen [from] [to]      build boards/shelf/levels/level_XXXX.json from boards/shelf/curriculum.json, and the levels after 50 from the files of
//                        their bases (commit the result). The levels in boards/shelf/fits.json come from fit.ts (boards/shelf/README.md)
//   arrange [--seed=N]   which base every level from `copies.from` on is made from (curriculum.json `copies.order`)
//   verify [from] [to]   every level file is there, fits its parameters or its base, its reference solution wins, and the
//                        stored measure belongs to its deal and sits in its band
//   pick [from] [to] [--redo] [--seeds=N] [--skip=N]
//                        find a deal for every level that has a `tight` band and no seed yet: deals are tried one seed
//                        after another and measured with the solver (boards/shelf/README.md "Difficulty"); writes seed and `got` to curriculum.json
//   measure [from] [to] [--write]
//                        the solver's numbers of every designed level; --write stores them as `got`
//   table                the levels 1-50 table of boards/shelf/LEVELS.md, from curriculum.json and the level files
//   probe [from] [to]    robot pass rates, for reference only: they are not the ruler of difficulty
import { fileURLToPath } from 'node:url';
import { existsSync, mkdirSync, readFileSync, rmdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { passRate } from '../../assets/scripts/core/shelf/bot';
import { build, copyLevel, copyPlan, estimateSeconds, frameOf, generate, iceTooLate, kindOf, paceLimit, paramsFor, sourceOf } from '../../assets/scripts/core/shelf/level';
import { GameState, replay, wanted } from '../../assets/scripts/core/shelf/rules';
import { dealSum, measure } from '../../assets/scripts/core/shelf/solve';
import { Rng } from '../../assets/scripts/core/rng/rng';
import { bases, fits, misfit, unseen } from './fit';
import { STEPS, stepsOf } from './steps';
import { levelFileName, NONE } from '../../assets/scripts/core/shelf/types';
import type { LevelParams, Measured, ShelfLevel, ShelfLevelsConfig } from '../../assets/scripts/core/shelf/types';

const CONFIG = join(dirname(fileURLToPath(import.meta.url)), '../../../boards/shelf');
const OUT = join(CONFIG, 'levels');
const cfg = JSON.parse(readFileSync(join(CONFIG, 'curriculum.json'), 'utf8')) as ShelfLevelsConfig;
const [cmd = 'verify', ...args] = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const hit = args.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  return hit === undefined ? undefined : hit.includes('=') ? hit.slice(hit.indexOf('=') + 1) : '';
};
const [from = 1, to = cfg.total] = args.filter((a) => !a.startsWith('--')).map(Number);
const DESIGNED = cfg.copies ? cfg.copies.from - 1 : cfg.total;
/** Levels between two that share a base */
const GAP = 30;
/** Levels that stand on a base of the shared set */
const MADE = new Map(fits().map((p) => [p.id, p]));

const pct = (x: number): string => `${Math.round(x * 100)}%`.padStart(4);
const read = (id: number): ShelfLevel => JSON.parse(readFileSync(join(OUT, `${levelFileName(id)}.json`), 'utf8')) as ShelfLevel;

/** The file of level `id` from `copies.from` on: its base's file, mirrored and with other pictures */
function copyOf(id: number): ShelfLevel | null {
  if (sourceOf(cfg, id) === NONE) return null;
  const src = unseen(sourceOf(cfg, id)) ?? read(sourceOf(cfg, id));
  return copyLevel(src, copyPlan(cfg, id, src)!, id, kindOf(cfg, id));
}

if (cmd === 'gen') {
  if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true });
  for (let id = from; id <= to; id++) {
    if (MADE.has(id)) continue;
    const copy = copyOf(id);
    if (copy) {
      writeFileSync(join(OUT, `${levelFileName(id)}.json`), JSON.stringify(copy) + '\n');
      continue;
    }
    const t = Date.now();
    const r = generate(cfg, id);
    const lv = r.level;
    writeFileSync(join(OUT, `${levelFileName(id)}.json`), JSON.stringify(lv) + '\n');
    const cells = lv.cells.filter((c) => c !== null).length;
    console.log(
      `level ${String(id).padStart(2)} ${lv.kind.padEnd(6)} ${lv.cols}x${lv.rows}x${lv.sides ?? 1} cells ${cells} items ${lv.ref.length} orders ${lv.orders.length} kinds ${lv.kinds} cover ${lv.cover?.length ?? 0} frost ${lv.frost?.length ?? 0} mystery ${lv.mystery?.length ?? 0}` +
        ` | ref tray peak ${r.peak}, ~${Math.round(estimateSeconds(cfg, lv))} s, ${r.tries} candidates` +
        `${r.pass !== undefined ? `, robot ${pct(r.pass)}${r.off ? ' OUTSIDE its band' : ''}` : ''}, ${Date.now() - t} ms`,
    );
  }
} else if (cmd === 'arrange') {
  arrange();
} else if (cmd === 'probe') {
  console.log('level | reader | careful | average | random   (share of games won without continuing)');
  for (let id = from; id <= to; id++) {
    const lv = read(id);
    // Measure how often a player who reads every visible clue can win by simply prioritizing matches.
    const reader = passRate(lv, cfg.rules, id, 400, { slip: 0.025, peek: 1 });
    const careful = passRate(lv, cfg.rules, id, 400, { slip: cfg.pick.slip, peek: cfg.pick.peek });
    const average = passRate(lv, cfg.rules, id, 400, { slip: 0.15, peek: 0.2 });
    const random = passRate(lv, cfg.rules, id, 400, { slip: 1, peek: 0 });
    console.log(`${String(id).padStart(5)} | ${pct(reader)}   | ${pct(careful)}    | ${pct(average)}    | ${pct(random)}`);
  }
} else if (cmd === 'pick') {
  const redo = flag('redo') !== undefined;
  const seeds = Number(flag('seeds') ?? 400);
  const skip = Number(flag('skip') ?? 0);
  for (let id = from; id <= Math.min(to, DESIGNED); id++) {
    const entry = cfg.fixed.find((p) => p.id === id);
    if (!entry?.tight || (entry.seed !== undefined && !redo)) continue;
    const [lo, hi] = entry.tight;
    const p: LevelParams = { ...entry, seed: undefined, pass: undefined };
    const t = Date.now();
    let near: { seed: number; m: Measured } | null = null;
    let tried = 0;
    for (let n = skip; n < skip + seeds; n++) {
      const seed = id * 100003 + n;
      const b = build(p, cfg.rules, seed);
      if (!b || !fair(b.level)) continue;
      tried++;
      const m = measured(b.level, lo);
      if (!m) continue;
      const gap = (x: number): number => (x < lo ? lo - x : x > hi ? x - hi : 0);
      if (!near || gap(m.tight) < gap(near.m.tight)) near = { seed, m };
      console.log(`level ${id} seed ${seed}: parks ${m.parks} tight ${m.tight} forced ${m.forced}${gap(m.tight) === 0 ? '  <- picked' : ''}`);
      if (gap(m.tight) === 0) break;
    }
    if (!near || near.m.tight < lo || near.m.tight > hi) {
      console.log(`level ${id}: no deal with ${lo}-${hi} tight decisions in ${tried} deals (nearest above ${near?.m.tight ?? 'none'}, seed ${near?.seed ?? '-'}); change the shelf or run with more --seeds`);
      continue;
    }
    store(id, { seed: near.seed, got: near.m });
    console.log(`level ${id} -> seed ${near.seed}, parks ${near.m.parks} tight ${near.m.tight} forced ${near.m.forced} (${tried} deals, ${Math.round((Date.now() - t) / 1000)} s)`);
  }
} else if (cmd === 'measure') {
  const write = flag('write') !== undefined;
  console.log('level | tier           | items | parks | tight (wanted) | forced');
  for (let id = from; id <= Math.min(to, DESIGNED); id++) {
    const entry = cfg.fixed.find((p) => p.id === id);
    if (!entry) continue;
    const lv = generate(cfg, id).level;
    const m = measured(lv);
    const tier = cfg.tiers[entry.tier ?? 0];
    const band = entry.tight ?? tier.tight;
    const off = !m || m.tight < band[0] || m.tight > band[1];
    console.log(
      `${String(id).padStart(5)} | ${`${entry.tier ?? 0} ${tier.name}`.padEnd(14)} | ${String(lv.ref.length).padStart(5)} | ${String(m?.parks ?? '-').padStart(5)} | ${String(m?.tight ?? '-').padStart(5)} (${band.join('-')})${off ? ' OFF' : ''} | ${m?.forced ?? '-'}`,
    );
    if (write && m && entry.tier) store(id, { got: m });
  }
} else if (cmd === 'table') {
  const lessons: Record<number, string> = {
    1: 'Tap what a suitcase wants', 2: 'Find the targets', 3: 'Stacks', 4: 'First tray use', 5: 'Paper', 7: 'Split boards', 8: 'Magnet',
    12: 'Rocket', 13: 'Shuffle', 15: 'Bag', 17: 'Ice', 21: 'Mystery parcel', 26: 'Two faces', 32: 'Magic Box', 36: 'Linked ice',
  };
  console.log('| Level | Label | Tier | New | Set | Shelf | Faces | Deepest | Kinds | Items | Orders | Paper / ice (thaws after) / ? | Rocket | Magic | Linked ice | Parks | Tight | Forced | Sec |');
  console.log('|---:|---|---|---|---|---|---:|---:|---:|---:|---:|---|---|---|---|---:|---:|---:|---:|');
  for (const { id } of cfg.fixed) {
    const p = paramsFor(cfg, id);
    const lv = read(id);
    const g = p.got;
    const n = lv.thaw?.length ? ` (${Array.from(new Set(lv.thaw)).sort().join(', ')})` : '';
    const yes = (b: unknown): string => (b ? 'yes' : '–');
    console.log(
      `| ${id} | ${lv.kind === 'boss' ? 'super hard' : lv.kind === 'hard' ? 'hard' : '–'} | ${p.tier ?? 0} ${cfg.tiers[p.tier ?? 0].name} | ${lessons[id] ?? '–'} | ${lv.set.toUpperCase()} | ${lv.cols}x${lv.rows} | ${lv.sides ?? 1}` +
        ` | ${Math.max(...lv.cells.map((c) => c?.length ?? 0))} | ${lv.kinds} | ${lv.ref.length} | ${lv.orders.length} | ${lv.cover?.length ?? 0} / ${lv.frost?.length ?? 0}${n} / ${lv.mystery?.length ?? 0}` +
        ` | ${yes(lv.rocket !== undefined)} | ${yes(lv.magic)} | ${yes(lv.chainIce)} | ${g?.parks ?? '–'} | ${g?.tight ?? '–'} | ${g?.forced ?? '–'} | ${Math.round(estimateSeconds(cfg, lv))} |`,
    );
  }
} else if (cmd === 'verify') {
  let bad = 0;
  const SET = bases();
  const fail = (id: number, why: string): void => {
    bad++;
    console.error(`✗ level ${id}: ${why}`);
  };
  for (let id = from; id <= to; id++) {
    const path = join(OUT, `${levelFileName(id)}.json`);
    if (!existsSync(path)) {
      fail(id, 'no level file');
      continue;
    }
    const lv = read(id);
    const sec = estimateSeconds(cfg, lv);
    if (sec > paceLimit(cfg, lv.kind)) fail(id, `about ${Math.round(sec)} s, over the ${paceLimit(cfg, lv.kind)} s cap`);
    if (lv.kind !== kindOf(cfg, id)) fail(id, 'its label differs from curriculum.json `labels`: players would get another reward than the screen says');
    const made = MADE.get(id);
    if (made) {
      for (const why of misfit(made, lv, SET)) fail(id, why);
      continue;
    }
    const copy = copyOf(id);
    if (copy) {
      if (JSON.stringify(lv) !== JSON.stringify(copy)) fail(id, `is no copy of level ${sourceOf(cfg, id)} (./run.sh shelf-build gen ${id} ${id})`);
      else if (!replay(lv, cfg.rules, lv.ref).ok) fail(id, 'the reference solution does not win');
      continue;
    }
    const p = paramsFor(cfg, id);
    const f = frameOf(p);
    if (lv.id !== id) fail(id, `file says id ${lv.id}`);
    if (lv.cells.length !== f.gap.length) fail(id, 'cell count differs from the parameters (run shelf-build gen)');
    if (lv.cols !== p.cols || lv.rows !== p.rows || lv.sides !== p.sides || lv.rocket !== p.rocket || lv.magic !== p.magic || lv.chainIce !== p.chainIce
      || lv.set !== p.set || lv.kinds !== p.kinds || lv.kind !== (p.kind ?? 'normal')) fail(id, 'level settings differ from the parameters');
    const paper = f.cover.flatMap((c, i) => c && !f.frost.includes(i) ? [i] : []);
    const matches = (a: number[] = [], b: number[] = []): boolean => a.length === b.length && a.every((v, i) => v === b[i]);
    if (!matches(lv.cover, paper) || !matches(lv.frost, f.frost) || !matches(lv.thaw, f.thaw) || !matches(lv.mystery, f.mystery) || !matches(lv.cuts, p.cuts)
      || lv.cells.some((c, i) => (c === null) !== f.gap[i] || (c?.length ?? 0) !== f.depth[i])) fail(id, 'shelf layout differs from the map');
    const late = iceTooLate(f, cfg.rules);
    if (late >= 0) fail(id, `the ice on cell ${late} thaws too late: the shelf can run dry before it`);
    const items = lv.cells.reduce((a, c) => a + (c ? c.length : 0), 0);
    if (items !== lv.orders.length * cfg.rules.need) fail(id, `${items} items for ${lv.orders.length} orders`);
    const r = replay(lv, cfg.rules, lv.ref);
    if (!r.ok) fail(id, 'the reference solution does not win');
    else if ((lv.magic || lv.chainIce) && !replay({ ...lv, magic: undefined, chainIce: undefined }, cfg.rules, lv.ref).ok) fail(id, 'the route depends on automatic unlocks');
    else if (r.peak >= cfg.rules.tray) fail(id, 'the reference solution fills the tray');
    const entry = cfg.fixed.find((x) => x.id === id);
    if (entry?.tier) {
      const band = entry.tight ?? cfg.tiers[entry.tier].tight;
      const tier = cfg.tiers[entry.tier].tight;
      if (!entry.got) fail(id, 'no stored measure (./run.sh shelf-build pick or shelf-build measure --write)');
      else if (entry.got.sum !== dealSum(lv)) fail(id, 'the stored measure belongs to another deal (./run.sh shelf-build measure --write)');
      else if (entry.got.tight < band[0] || entry.got.tight > band[1] || band[0] < tier[0] || band[1] > tier[1])
        fail(id, `${entry.got.tight} tight decisions, wanted ${band.join('-')} inside the tier's ${tier.join('-')}`);
    }
  }
  if (bad > 0) process.exit(1);
  console.log(`✓ levels ${from}-${to}: files present, reference solutions win`);
} else {
  console.error('usage: shelf-build gen|arrange|verify|pick|measure|table|probe [from] [to], shelf-build fit ...');
  process.exit(1);
}

/**
 * The order of the bases after 50 (~/.claude/rules/levels.md §1). The labels stand still: the installed app holds them and pays by them, so every fifth level is
 * a hard or super hard one; after it comes one with few key steps; nothing easy. Each time the base that has been used least and was seen longest ago
 */
function arrange(): void {
  const c = cfg.copies!;
  const rng = new Rng(Number(process.argv.find((a) => a.startsWith('--seed='))?.slice(7) ?? 20261223));
  const list = fits().filter((p) => p.got && stepsOf(p.got) >= STEPS.medium[0]);
  const hard = list.filter((p) => p.tier === 'hard' || p.tier === 'super');
  const rest = list.filter((p) => !hard.includes(p));
  const mild = rest.filter((p) => stepsOf(p.got!) <= STEPS.medium[1]);
  const seen = new Map(list.map((p) => [p.id, p.id > cfg.total ? -GAP : p.id]));
  const used = new Map(list.map((p) => [p.id, 0]));
  const order: number[] = [];
  // what a level looks like: its obstacles and pieces
  const look = (p?: { id: number }): string => {
    const lv = p && (unseen(p.id) ?? read(p.id));
    return lv ? [lv.cover && 'paper', lv.frost && 'ice', lv.mystery && 'marks', lv.sides && 'faces'].filter(Boolean).join() : '';
  };
  const looks = new Map(list.map((p) => [p.id, look(p)]));
  for (let id = c.from; id <= cfg.total; id++) {
    const peak = id in cfg.labels;
    const after = id - 1 in cfg.labels;
    const pool = peak ? hard : after ? mild : rest;
    const free = pool.filter((p) => id - seen.get(p.id)! >= GAP);
    if (!free.length) throw new Error(`level ${id}: every base came less than ${GAP} levels ago`);
    const last = looks.get(order[order.length - 1]);
    const pick = rng.pick(free.sort((x, y) => used.get(x.id)! - used.get(y.id)! || Number(looks.get(x.id) === last) - Number(looks.get(y.id) === last) || seen.get(x.id)! - seen.get(y.id)!).slice(0, 2));
    order.push(pick.id);
    seen.set(pick.id, id);
    used.set(pick.id, used.get(pick.id)! + 1);
  }
  writeFileSync(join(CONFIG, 'curriculum.json'), formatConfig({ ...cfg, copies: { ...c, order } }));
  console.log(`${list.length} bases (${hard.length} hard), levels ${c.from}-${cfg.total}; a base comes ${Math.min(...used.values())}-${Math.max(...used.values())} times`);
}

/** What a deal must be besides its difficulty: every kind used, something to take at the start on the first face, not too long */
function fair(lv: ShelfLevel): boolean {
  return (
    new Set(lv.cells.flatMap((c) => c ?? [])).size === lv.kinds &&
    wanted(new GameState(lv, cfg.rules)).some((c) => c < lv.cols * lv.rows) &&
    estimateSeconds(cfg, lv) <= paceLimit(cfg, lv.kind)
  );
}

/** null = no route proved, or fewer than `atLeast` tight decisions */
function measured(lv: ShelfLevel, atLeast = 0): Measured | null {
  const m = measure(lv, cfg.rules, 40000, atLeast);
  return m ? { parks: m.parks, tight: m.tight, forced: m.forced, sum: dealSum(lv) } : null;
}

/** Change one level's entry in curriculum.json. Several picks may run at once, so the file is read again under a lock */
function store(id: number, patch: Partial<LevelParams>): void {
  const file = join(CONFIG, 'curriculum.json');
  const lock = `${file}.lock`;
  for (let i = 0; ; i++) {
    try {
      mkdirSync(lock);
      break;
    } catch {
      if (i > 2000) throw new Error('curriculum.json is locked');
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    }
  }
  try {
    const now = JSON.parse(readFileSync(file, 'utf8')) as ShelfLevelsConfig;
    const entry = now.fixed.find((p) => p.id === id);
    if (!entry) throw new Error(`curriculum.json has no level ${id}`);
    Object.assign(entry, patch);
    writeFileSync(file, formatConfig(now));
    Object.assign(cfg.fixed.find((p) => p.id === id) as LevelParams, patch);
  } finally {
    rmdirSync(lock);
  }
}

/** curriculum.json as it is kept in git: the settings indented, one line per level */
function formatConfig(c: ShelfLevelsConfig): string {
  const inline = (v: unknown): string =>
    Array.isArray(v) ? `[${v.map(inline).join(', ')}]`
      : v && typeof v === 'object' ? `{${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${inline(x)}`).join(', ')}}`
        : JSON.stringify(v);
  const { fixed, ...head } = c;
  const top = JSON.stringify(head, null, 2).replace(/\[\s+([\d.,\s]+?)\s+\]/g, (_m, list: string) => `[${list.split(/,\s*/).join(', ')}]`);
  return `${top.slice(0, -2)},\n  "fixed": [\n${fixed.map((p) => `    ${inline(p)}`).join(',\n')}\n  ]\n}\n`;
}
