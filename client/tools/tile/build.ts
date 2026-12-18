// Level tool of the tile board (boards/tile/README.md): ./run.sh tile-build <command>
//   gen [from] [to]      build boards/tile/levels/level_XXXX.json from boards/tile/plans.json (commit the result)
//   verify [from] [to]   every level file is there, its reference route wins, and the stored measure of every designed
//                        level belongs to its deal and sits in the band of its tier
//   pick [from] [to] [--redo] [--seeds=N] [--skip=N] [--kinds=N]
//                        find a deal for every level that has no measure yet: deals are tried one seed after another
//                        and measured with the solver (boards/tile/README.md "Difficulty"); writes seed (and kinds)
//                        and `got` to plans.json
//   measure [from] [to] [--write]
//                        the solver's numbers of every designed level file; --write stores them as `got`
//   table                the table of boards/tile/LEVELS.md, from plans.json and the level files
//   probe [from] [to]    the robot's pass rates, for reference only: they are not the ruler of difficulty
import { fileURLToPath } from 'node:url';
import { mkdirSync, readdirSync, readFileSync, rmdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Rng } from '../../assets/scripts/core/rng/rng';
import { generate } from '../../assets/scripts/core/tile/generate';
import { compile, copyLevel, copyPlan, levelFileName, type Measured, type Plan, type TileConfig, type TileLevel } from '../../assets/scripts/core/tile/level';
import { pressure } from '../../assets/scripts/core/tile/solve';
import { play } from '../../assets/scripts/core/tile/bot';
import { verify } from '../../assets/scripts/core/tile/rules';

const BOARD = join(dirname(fileURLToPath(import.meta.url)), '../../../boards/tile');
const OUT = join(BOARD, 'levels');
const pathOf = (id: number): string => join(OUT, levelFileName(id) + '.json');
const cfg: TileConfig = JSON.parse(readFileSync(join(BOARD, 'curriculum.json'), 'utf8'));
const [mode, ...rest] = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const hit = rest.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  return hit === undefined ? undefined : hit.includes('=') ? hit.slice(hit.indexOf('=') + 1) : '';
};
const [from, to] = rest.filter((a) => !a.startsWith('--'));
const PLANS = join(BOARD, 'plans.json');
const all: Plan[] = JSON.parse(readFileSync(PLANS, 'utf8'));
/** The tight decisions a level must have: its own band, else the band of its tier */
const bandOf = (p: Plan): [number, number] => p.tight ?? cfg.tiers[p.tier].tight;
/** Opening picks without a tight decision that a fair deal leaves the player (a trap on the first taps is not difficulty) */
const CALM = 4;
/** Change one plan in plans.json. Several picks may run at once, so the file is read again under a lock */
function store(id: number, patch: Partial<Plan>): void {
  const lock = PLANS + '.lock';
  for (let i = 0; ; i++) {
    try {
      mkdirSync(lock);
      break;
    } catch {
      if (i > 2000) throw Error('plans.json is locked');
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
  }
  try {
    const plans: Plan[] = JSON.parse(readFileSync(PLANS, 'utf8'));
    const at = plans.findIndex((p) => p.id === id);
    const { rows, piles, ice, keys, locks, back, ...head } = { ...plans[at], ...patch };
    // rows and obstacles stay last, so a line reads id, kind, tier, numbers, then the drawing
    plans[at] = { ...head, rows, ...(piles ? { piles } : {}), ...(ice ? { ice } : {}), ...(keys ? { keys } : {}), ...(locks ? { locks } : {}), ...(back ? { back } : {}) };
    writeFileSync(PLANS, '[\n' + plans.map((p) => '  ' + JSON.stringify(p)).join(',\n') + '\n]\n');
  } finally {
    rmdirSync(lock);
  }
}
const measured = (lv: TileLevel): { m: ReturnType<typeof pressure>; got: Measured } => {
  const b = compile(lv);
  const m = pressure(b, lv.ref);
  return { m, got: { picks: m.picks, tight: m.tight, forced: m.forced, hash: b.hash } };
};
const lo = Number(from ?? 1),
  hi = Number(to ?? Infinity);
const plans = all.filter((p) => p.id >= lo && p.id <= hi);
// Plans cover the designed levels; the rest of the catalog mirrors them (copyPlan).
if (!plans.length || all.length !== (cfg.copies?.to ?? cfg.total) || all.length !== cfg.fixed.length)
  throw Error('Unexpected level range');
if (mode === 'pick') {
  const seeds = Number(flag('seeds') ?? 60);
  const skip = Number(flag('skip') ?? 0);
  for (const plan of plans) {
    if (plan.got && flag('redo') === undefined) continue;
    const kinds = Number(flag('kinds') ?? plan.kinds);
    const [lo, hi] = bandOf(plan);
    let done = false;
    for (let k = skip; k < skip + seeds && !done; k++) {
      const { got: _old, ...base } = plan;
      const trial: Plan = { ...base, kinds, seed: plan.id * 100003 + k * 7919 };
      const t = Date.now();
      let lv: TileLevel;
      try {
        lv = generate(trial);
      } catch {
        continue;
      }
      const { m, got } = measured(lv);
      const fits = m.tight >= lo && m.tight <= hi && (m.tight === 0 || m.calm >= CALM);
      console.log(`level ${plan.id} kinds ${kinds} seed ${trial.seed}: picks ${m.picks} tight ${m.tight} forced ${m.forced} calm ${m.calm} | band ${lo}-${hi} ${fits ? 'TAKEN' : ''} ${Date.now() - t} ms`);
      if (!fits) continue;
      store(plan.id, { seed: trial.seed, kinds, got });
      done = true;
    }
    if (!done) console.log(`level ${plan.id}: NO deal in ${lo}-${hi} among seeds ${skip}..${skip + seeds - 1} at ${kinds} kinds`);
  }
  process.exit(0);
}
if (mode === 'measure') {
  for (const plan of plans) {
    const lv: TileLevel = JSON.parse(readFileSync(pathOf(plan.id), 'utf8'));
    const t = Date.now();
    const { m, got } = measured(lv);
    const [lo, hi] = bandOf(plan);
    console.log(`level ${plan.id} ${plan.kind} tier ${plan.tier} kinds ${plan.kinds}: picks ${m.picks} edge ${m.edge} tight ${m.tight} forced ${m.forced} calm ${m.calm} open ${m.open.toFixed(2)} | band ${lo}-${hi}${m.tight < lo || m.tight > hi ? ' OUTSIDE' : ''} ${Date.now() - t} ms`);
    if (flag('write') !== undefined) store(plan.id, { got });
  }
  process.exit(0);
}
if (mode === 'table') {
  console.log('| Level | Label | Tier | Layout | Tiles | Layers | Pictures | Obstacles | Decisions | Tight | Forced |');
  console.log('| ---: | --- | --- | --- | ---: | ---: | ---: | --- | ---: | ---: | ---: |');
  for (const p of all) {
    const lv: TileLevel = JSON.parse(readFileSync(pathOf(p.id), 'utf8'));
    const obstacles = [
      lv.tiles.some((t) => t.back && !t.pile) ? 'face-down' : '',
      lv.tiles.some((t) => t.pile) ? 'piles' : '',
      lv.tiles.some((t) => t.ice) ? 'ice' : '',
      lv.tiles.some((t) => t.lock !== undefined) ? 'chains' : '',
    ].filter(Boolean);
    const first = Object.entries(cfg.intro ?? {}).filter(([, id]) => id === p.id).map(([name]) => name);
    console.log(
      `| ${p.id} | ${p.kind === 'normal' ? '–' : p.kind === 'boss' ? '**boss**' : '**hard**'} | ${p.tier} ${cfg.tiers[p.tier].name} | ${p.layout} | ${lv.tiles.length} | ${new Set(lv.tiles.map((t) => t.z)).size} | ${p.kinds} | ${obstacles.join(', ') || '–'}${first.length ? ' (debut)' : ''} | ${p.got?.picks ?? '–'} | ${p.got?.tight ?? '–'} | ${p.got?.forced ?? '–'} |`,
    );
  }
  process.exit(0);
}
const ids = Array.from({ length: cfg.total }, (_, i) => i + 1);
const report = [
  'level,layout,band,tiles,layers,faces,hash,slip,plays,win_percent,mean_seconds,mean_peak,mean_loss_move,continue_offers',
];
for (const [i, p] of all.entries()) {
  const m = cfg.fixed[i];
  if (p.id !== i + 1 || p.id !== m?.id || p.layout !== m.layout || p.kind !== m.kind || p.tier !== m.tier) {
    throw Error('Catalog mismatch at ' + (i + 1));
  }
}
for (const plan of plans) {
  const path = pathOf(plan.id);
  if (mode === 'gen') {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify(generate(plan)) + '\n');
  }
  const lv: TileLevel = JSON.parse(readFileSync(path, 'utf8'));
  if (lv.id !== plan.id || lv.kind !== plan.kind || lv.seed !== plan.seed) throw Error('Wrong level ' + path);
  const board = verify(lv);
  // The stored measure is the one of this deal, and the deal is as hard as its tier says (boards/tile/README.md "Difficulty").
  const [lo, hi] = bandOf(plan);
  if (!plan.got) throw Error('Level ' + plan.id + ' has no measure: run ./run.sh tile-build pick or measure --write');
  if (plan.got.hash !== board.hash) throw Error('The measure of level ' + plan.id + ' belongs to another deal');
  if (plan.got.tight < lo || plan.got.tight > hi) throw Error(`Level ${plan.id} has ${plan.got.tight} tight decisions, outside ${lo}-${hi}`);
  const layers = new Set(lv.tiles.map((t) => t.z)).size;
  const kinds = new Set(lv.tiles.flatMap((t) => (t.face === 'key' ? [] : [t.face]))).size;
  if (kinds !== plan.kinds) throw Error('Wrong number of faces ' + path);
  console.log(
    'Level',
    lv.id,
    lv.layout,
    lv.tiles.length,
    'tiles,',
    layers,
    'layers,',
    kinds,
    'faces, verified without assistance',
    board.hash,
  );
  if (mode === 'probe') {
    const { games, tapSeconds, slip } = cfg.probe;
    for (const error of [0, slip, 1]) {
      const runs = Array.from({ length: games }, (_, i) => play(board, new Rng(lv.seed + i), error));
      const losses = runs.filter((g) => !g.won);
      const mean = (values: number[]) => (values.reduce((a, b) => a + b, 0) / Math.max(1, values.length)).toFixed(1);
      const row = [
        lv.id,
        lv.layout,
        plan.tier,
        lv.tiles.length,
        layers,
        kinds,
        board.hash,
        error,
        games,
        ((100 * (games - losses.length)) / games).toFixed(1),
        mean(runs.map((g) => g.route.length * tapSeconds)),
        mean(runs.map((g) => g.peak)),
        losses.length ? mean(losses.map((g) => g.route.length)) : '',
        losses.filter((g) => g.canContinue).length,
      ];
      report.push(row.join(','));
      console.log(report[report.length - 1]);
    }
  }
}
for (let id = all.length + 1; id <= Math.min(cfg.total, hi); id++) {
  const plan = copyPlan(cfg, id)!;
  const path = pathOf(id);
  if (mode === 'gen') {
    const source: TileLevel = JSON.parse(readFileSync(pathOf(plan.source), 'utf8'));
    writeFileSync(path, JSON.stringify(copyLevel(source, id, plan)) + '\n');
  }
  if (id < lo) continue;
  const lv: TileLevel = JSON.parse(readFileSync(path, 'utf8'));
  if (lv.id !== id) throw Error('Wrong level ' + path);
  verify(lv);
}
if (mode !== 'probe') console.log('Levels', Math.max(lo, all.length + 1), 'to', Math.min(cfg.total, hi), 'mirror their designs, verified');
for (const file of readdirSync(OUT)) {
  if (file.endsWith('.json') && !ids.some((id) => file === levelFileName(id) + '.json')) throw Error('Foreign puzzle: ' + file);
}
