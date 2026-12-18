// Level tool of the shelf board (boards/shelf/README.md): ./run.sh shelf-build <command>
//   gen [from] [to]      build boards/shelf/levels/level_XXXX.json from boards/shelf/curriculum.json (commit the result)
//   verify [from] [to]   every level file is there, fits its parameters, its reference solution wins, and the stored
//                        measure of every designed level belongs to its deal and sits in its band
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
import { build, estimateSeconds, frameOf, generate, paceLimit, paramsFor } from '../../assets/scripts/core/shelf/level';
import { GameState, replay, wanted } from '../../assets/scripts/core/shelf/rules';
import { dealSum, measure } from '../../assets/scripts/core/shelf/solve';
import { levelFileName } from '../../assets/scripts/core/shelf/types';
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
const DESIGNED = cfg.copies?.to ?? cfg.total;

const pct = (x: number): string => `${Math.round(x * 100)}%`.padStart(4);
const read = (id: number): ShelfLevel => JSON.parse(readFileSync(join(OUT, `${levelFileName(id)}.json`), 'utf8')) as ShelfLevel;

if (cmd === 'gen') {
  if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true });
  for (let id = from; id <= to; id++) {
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
      const m = measured(b.level);
      if (!m) continue;
      tried++;
      const gap = (x: number): number => (x < lo ? lo - x : x > hi ? x - hi : 0);
      if (!near || gap(m.tight) < gap(near.m.tight)) near = { seed, m };
      console.log(`level ${id} seed ${seed}: parks ${m.parks} tight ${m.tight} forced ${m.forced}${gap(m.tight) === 0 ? '  <- picked' : ''}`);
      if (gap(m.tight) === 0) break;
    }
    if (!near || near.m.tight < lo || near.m.tight > hi) {
      console.log(`level ${id}: no deal with ${lo}-${hi} tight decisions in ${tried} deals (nearest ${near?.m.tight ?? 'none'}, seed ${near?.seed ?? '-'}); change the shelf or run with more --seeds`);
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
  console.log('| Level | Label | Tier | New | Set | Shelf | Faces | Deepest | Kinds | Items | Orders | Paper / ice / ? | Rocket | Magic | Linked ice | Parks | Tight | Forced | Sec |');
  console.log('|---:|---|---|---|---|---|---:|---:|---:|---:|---:|---|---|---|---|---:|---:|---:|---:|');
  for (let id = 1; id <= DESIGNED; id++) {
    const p = paramsFor(cfg, id);
    const lv = read(id);
    const g = p.got;
    const yes = (b: unknown): string => (b ? 'yes' : '–');
    console.log(
      `| ${id} | ${lv.kind === 'boss' ? 'super hard' : lv.kind === 'hard' ? 'hard' : '–'} | ${p.tier ?? 0} ${cfg.tiers[p.tier ?? 0].name} | ${lessons[id] ?? '–'} | ${lv.set.toUpperCase()} | ${lv.cols}x${lv.rows} | ${lv.sides ?? 1}` +
        ` | ${Math.max(...lv.cells.map((c) => c?.length ?? 0))} | ${lv.kinds} | ${lv.ref.length} | ${lv.orders.length} | ${lv.cover?.length ?? 0} / ${lv.frost?.length ?? 0} / ${lv.mystery?.length ?? 0}` +
        ` | ${yes(lv.rocket !== undefined)} | ${yes(lv.magic)} | ${yes(lv.chainIce)} | ${g?.parks ?? '–'} | ${g?.tight ?? '–'} | ${g?.forced ?? '–'} | ${Math.round(estimateSeconds(cfg, lv))} |`,
    );
  }
} else if (cmd === 'verify') {
  let bad = 0;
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
    const p = paramsFor(cfg, id);
    const f = frameOf(p);
    if (lv.id !== id) fail(id, `file says id ${lv.id}`);
    if (lv.cells.length !== f.gap.length) fail(id, 'cell count differs from the parameters (run level-gen)');
    if (lv.cols !== p.cols || lv.rows !== p.rows || lv.sides !== p.sides || lv.rocket !== p.rocket || lv.magic !== p.magic || lv.chainIce !== p.chainIce
      || lv.set !== p.set || lv.kinds !== p.kinds || lv.kind !== (p.kind ?? 'normal')) fail(id, 'level settings differ from the parameters');
    const paper = f.cover.flatMap((c, i) => c && !f.frost.includes(i) ? [i] : []);
    const matches = (a: number[] = [], b: number[] = []): boolean => a.length === b.length && a.every((v, i) => v === b[i]);
    if (!matches(lv.cover, paper) || !matches(lv.frost, f.frost) || !matches(lv.mystery, f.mystery) || !matches(lv.cuts, p.cuts)
      || lv.cells.some((c, i) => (c === null) !== f.gap[i] || (c?.length ?? 0) !== f.depth[i])) fail(id, 'shelf layout differs from the map');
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
    const sec = estimateSeconds(cfg, lv);
    if (sec > paceLimit(cfg, lv.kind)) fail(id, `about ${Math.round(sec)} s, over the ${paceLimit(cfg, lv.kind)} s cap`);
  }
  if (bad > 0) process.exit(1);
  console.log(`✓ levels ${from}-${to}: files present, reference solutions win`);
} else {
  console.error('usage: shelf-build gen|verify|pick|measure|table|probe [from] [to]');
  process.exit(1);
}

/** What a deal must be besides its difficulty: every kind used, something to take at the start on the first face, not too long */
function fair(lv: ShelfLevel): boolean {
  return (
    new Set(lv.cells.flatMap((c) => c ?? [])).size === lv.kinds &&
    wanted(new GameState(lv, cfg.rules)).some((c) => c < lv.cols * lv.rows) &&
    estimateSeconds(cfg, lv) <= paceLimit(cfg, lv.kind)
  );
}

function measured(lv: ShelfLevel): Measured | null {
  const m = measure(lv, cfg.rules);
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
