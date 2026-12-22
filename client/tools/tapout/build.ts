// Builds boards/tapout/levels from the source layouts and boards/tapout/curriculum.json (README "Making levels").
//   npx tsx tools/tapout/build.ts [from] [to] [--tries N] [--missing | --remake | --copies | --failing]
// Every level: pick a source layout (each level has its own share of the sources), flip it, cut a window of about the
// planned size, keep / add the mechanics drawn for that level (seeded by the level number: random once, fixed after),
// design the countdowns and bombs from the reference play (roles.ts design), check, measure; of several tries keep
// the one closest to the planned grade.
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { Rng } from '../../assets/scripts/core/rng/rng';
import { BoardLevel, FORMAT } from '../../assets/scripts/core/tapout/board';
import { Mechanic, MECHANICS, present } from '../../assets/scripts/core/tapout/adders';
import { checkLevel } from '../../assets/scripts/core/tapout/check';
import { Layout, pruneBlocks } from '../../assets/scripts/core/tapout/layout';
import { idle } from '../../assets/scripts/core/tapout/matters';
import { measure } from '../../assets/scripts/core/tapout/metrics';
import { design } from '../../assets/scripts/core/tapout/roles';
import { C, draw, lateAt, layOut, ORDER, planFor, PRESSURE, ROOT, SHARE } from './make';
import { write } from './write';

const args = process.argv.slice(2);
const nums = args.filter((a) => /^\d+$/.test(a)).map(Number);
const from = nums[0] ?? 1;
const to = nums[1] ?? C.levels.length;
const triesAt = args.indexOf('--tries');
const TRIES = triesAt >= 0 ? Number(args[triesAt + 1]) : 24;
/** --missing: build only the levels that have no file yet (a second pass over a range) */
const MISSING = args.includes('--missing');
/** --remake: build only the mirror copies that are too easy (graded below late.remakeBelow); the other levels stay */
const REMAKE = args.includes('--remake');
/** --copies: build only the levels that are still mirror copies (a second pass after a range was built) */
const COPIES = args.includes('--copies');
/** --failing: build only the levels that no longer pass checkLevel or carry a retired mechanic (curriculum.retired) */
const FAILING = args.includes('--failing');
const RETIRED = new Set(Object.keys(C.retired ?? {}));

interface Made {
  layout: Layout;
  source: number;
  flip: string;
  win: number[];
  has: Mechanic[];
  diff: NonNullable<ReturnType<typeof measure>['difficulty']>;
  solution: number[];
  miss: number;
}

function attempt(n: number, t: number, want: Set<Mechanic>, fewer = 0): Made | string {
  const [planned, gradeWant] = C.levels[n - 1];
  // a fallback round asks for a few units less (late.fallback)
  const units = planned - fewer;
  const hard = C.hard.includes(n);
  const rng = new Rng(n * 1009 + t * 31);
  const fixed = C.fixed[String(n)];
  const source = fixed ? fixed.source : ORDER[((n - 1) * SHARE + (t % SHARE)) % ORDER.length];
  const how = fixed ? '' : rng.pick(['', 'x', 'y', 'xy']);
  // after level 50 fewer windows per try: a layout the solver can't clear in a few windows rarely clears in more
  const laid = layOut({ source, how, units, want, easy: n < C.bumpLesson, hard, fixed: !!fixed, tries: lateAt(n) ? [8, 4] : [24, 12] }, rng, () => planFor(n, want, rng));
  if (typeof laid === 'string') return laid;
  const { win, plan } = laid;
  let l = laid.layout;
  const made = design(l, plan, n * 13 + t);
  if (typeof made === 'string') return `source ${source}: ${made}`;
  l = made.layout;
  let m = measure({ level: n, ...l }, made.solution);
  if (!m.difficulty) return `source ${source}: reference play does not win`;
  // ducks nobody ever runs into go (that does not change the reference play), then measure again
  for (let round = 0; round < 3; round++) {
    const lazy = new Set(idle(l, m.solution).map((s) => /^block (\d+) never/.exec(s)).filter((x) => x !== null).map((x) => Number((x as RegExpExecArray)[1])));
    if (lazy.size === 0) break;
    l.obstacles = l.obstacles.filter((_, k) => !lazy.has(k));
    pruneBlocks(l);
    m = measure({ level: n, ...l }, m.solution);
    if (!m.difficulty) return `source ${source}: the reference play needs an idle duck`;
  }
  const still = idle(l, m.solution);
  if (still.length) return `source ${source}: ${still[0]}`;
  if (!m.difficulty) return `source ${source}: no difficulty`;
  const d = m.difficulty;
  if (n <= 5 && d.bumps > 0) return `source ${source}: level ${n} must need no bump`;
  if (n < C.bumpLesson && d.bumps > 0) return `source ${source}: needs a bump before level ${C.bumpLesson}`;
  if (n === C.bumpLesson && (d.bumps < 1 || d.bumps > 2)) return `source ${source}: the bump lesson needs 1–2 bumps (${d.bumps})`;
  const has = MECHANICS.filter((k) => present(l)[k] > 0);
  const lacking = Array.from(want).filter((k) => !has.includes(k));
  if (lacking.length) return `source ${source}: lost ${lacking.join(',')}`;
  const nUnits = l.units.filter((u) => u.role !== 'patrol').length;
  // a first-show level, the bump lesson included: gentle (few casual plays lose)
  const fresh = MECHANICS.some((k) => C.intro[k] === n) || n === C.bumpLesson;
  // hard, not hopeless: some casual plays still win
  const late = lateAt(n);
  if (late && d.grade < late.minGrade) return `source ${source}: grade ${d.grade}, below ${late.minGrade} after level ${late.from - 1}`;
  if (d.trap > (late ?? C).trapMax[hard ? 'hard' : 'normal']) return `source ${source}: locks ${d.trap} of casual plays`;
  if (fresh && n < 20 && d.trap > C.introTrapMax) return `source ${source}: a first-show level locks ${d.trap} of casual plays`;
  const miss = (fresh ? d.trap * 10 : 0) + Math.abs(d.grade - gradeWant) * 10 + Math.abs(nUnits - units) / 4 + (hard && d.grade < gradeWant ? 15 : 0);
  const out: Made = { layout: l, source, flip: how, win, has, diff: d, solution: m.solution, miss };
  const bad = checkLevel(toLevel(n, out), n);
  if (bad.length) return `source ${source}: ${bad[0]}`;
  return out;
}

function toLevel(n: number, best: Made): BoardLevel {
  const fresh = MECHANICS.find((k) => C.intro[k] === n);
  return {
    format: FORMAT,
    level: n,
    cols: best.layout.cols,
    rows: best.layout.rows,
    tier: C.hard.includes(n) ? 'hard' : 'normal',
    ...(fresh ? { teaches: fresh } : n === C.bumpLesson ? { teaches: 'bump' } : n === 1 ? { teaches: 'tap' } : {}),
    has: best.has,
    difficulty: best.diff,
    solution: best.solution,
    source: { set: 'littlejoy-board/1', level: best.source, ...(best.flip ? { flip: best.flip } : {}), cut: best.win },
    units: best.layout.units,
    obstacles: best.layout.obstacles,
    overlays: best.layout.overlays,
  };
}

mkdirSync(join(ROOT, 'levels'), { recursive: true });
const seen = new Map<Mechanic, number>();
// what the levels before `from` show: their files when built (so one level rebuilds exactly as in a full run), else the draw
for (let n = 1; n < from; n++) {
  const f = join(ROOT, 'levels', `level_${String(n).padStart(4, '0')}.json`);
  const has = existsSync(f) ? ((JSON.parse(readFileSync(f, 'utf8')) as BoardLevel).has ?? []) : Array.from(draw(n, seen));
  for (const m of has) seen.set(m as Mechanic, n);
}
/** the mechanic a fallback round leaves out: the one the failed tries blame most, else the first of late.dropOrder */
function dropOne(want: Set<Mechanic>, why: string[]): Mechanic | undefined {
  const blame = new Map<Mechanic, number>();
  for (const w of why) {
    const m = /(?:could not add|after adding|lost) ([a-z]+)/.exec(w)?.[1] ?? (/ducks pruned away|idle duck/.test(w) ? 'duck' : undefined);
    if (m && want.has(m as Mechanic) && !PRESSURE.includes(m as Mechanic)) blame.set(m as Mechanic, (blame.get(m as Mechanic) ?? 0) + 1);
  }
  const blamed = Array.from(blame.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];
  return blamed ?? (C.late?.dropOrder ?? []).find((m) => want.has(m));
}

for (let n = from; n <= to; n++) {
  const file = join(ROOT, 'levels', `level_${String(n).padStart(4, '0')}.json`);
  const keep = (): boolean => {
    if (!existsSync(file)) return false;
    if (MISSING) return true;
    const b = JSON.parse(readFileSync(file, 'utf8')) as BoardLevel;
    if (COPIES) return !b.copyOf;
    if (FAILING) return b.copyOf !== undefined || (checkLevel(b, n).length === 0 && !(b.has ?? []).some((m) => RETIRED.has(m)));
    return !(b.copyOf && b.difficulty.grade < (C.late?.remakeBelow ?? 0));
  };
  if ((MISSING || REMAKE || COPIES || FAILING) && keep()) {
    for (const m of (JSON.parse(readFileSync(file, 'utf8')) as BoardLevel).has ?? []) seen.set(m as Mechanic, n);
    continue;
  }
  // --failing repairs a level: the mechanics it already has but the retired ones, not a fresh draw (a range built in chunks lacks the levels before it)
  const old = FAILING && existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as BoardLevel) : null;
  const want = old ? new Set(((old.has ?? []) as Mechanic[]).filter((m) => !RETIRED.has(m))) : draw(n, seen);
  const t0 = Date.now();
  let best: Made | null = null;
  const why: string[] = [];
  const late = lateAt(n);
  // after level 50: when nothing fits, a round with one mechanic fewer and a few units less, then another
  const rounds = late ? [TRIES, ...late.fallback.tries] : [TRIES];
  const dropped: Mechanic[] = [];
  for (let round = 0, t = 0; round < rounds.length && !best; round++) {
    if (round > 0) {
      const m = dropOne(want, why.slice(-rounds[round - 1]));
      if (!m) break;
      want.delete(m);
      dropped.push(m);
    }
    const fewer = round * (late?.fallback.fewerUnits ?? 0);
    for (let k = 0; k < rounds[round]; k++, t++) {
      const r = attempt(n, t, want, fewer);
      if (typeof r === 'string') {
        why.push(r);
        if (process.env.VERBOSE) console.log(`  try ${t}: ${r}`);
        continue;
      }
      if (process.env.VERBOSE) console.log(`  try ${t}: source ${r.source} grade ${r.diff.grade} units ${r.layout.units.length} miss ${r.miss.toFixed(1)}`);
      if (!best || r.miss < best.miss) best = r;
      if (best.miss < (late?.goodEnough ?? 2)) break;
    }
  }
  const secs = Math.round((Date.now() - t0) / 1000);
  if (!best) {
    console.log(`✗ level ${n}: nothing fits (${Array.from(want).join(',')}${dropped.length ? `; left out ${dropped.join(',')}` : ''}): ${why.slice(-4).join(' | ')} · ${secs} s`);
    continue;
  }
  for (const m of best.has) seen.set(m, n);
  const b = toLevel(n, best);
  writeFileSync(file, write(b));
  const d = best.diff;
  console.log(`✓ level ${n}: grade ${d.grade} (want ${C.levels[n - 1][1]}), ${b.units.length} units, has ${best.has.join(',') || '-'}${dropped.length ? ` (left out ${dropped.join(',')})` : ''}; score ${d.score} taps ${d.taps} bumps ${d.bumps} timers ${d.timers} links ${d.links} spare ${d.spare} trap ${d.trap} · ${secs} s`);
}
