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
import { addCage, addDucks, addMud, makeLarge, makePatrol, makeTrain, Mechanic, MECHANICS, present, strip } from '../../assets/scripts/core/tapout/adders';
import { checkLevel } from '../../assets/scripts/core/tapout/check';
import { centre, cut, flip, fromSource, Layout, pruneBlocks } from '../../assets/scripts/core/tapout/layout';
import { aimedTaps, idle, INSIDE, largeWorks, onRim, quickOut } from '../../assets/scripts/core/tapout/matters';
import { measure } from '../../assets/scripts/core/tapout/metrics';
import { design, DesignPlan } from '../../assets/scripts/core/tapout/roles';
import { Game } from '../../assets/scripts/core/tapout/rules';
import { solve, takeExits } from '../../assets/scripts/core/tapout/solver';
import { write } from './write';

const ROOT = join(__dirname, '..', '..', '..', 'boards', 'tapout');
const C = JSON.parse(readFileSync(join(ROOT, 'curriculum.json'), 'utf8')) as Curriculum;

interface Curriculum {
  intro: Record<Mechanic, number>;
  hard: number[];
  bumpLesson: number;
  fixed: Record<string, { source: number }>;
  pick: { normal: number; intro: number; hard: number; forceAfter: number; max: { normal: number; intro: number; hard: number } };
  counts: Record<Mechanic, number[]>;
  hardCounts: Record<Mechanic, number[]>;
  introTrapMax: number;
  trapMax: { normal: number; hard: number };
  cageDurability: number[];
  pressure: {
    timers: Tiered;
    hold: Tiered;
    ropes: Tiered;
    sleepBombs: Tiered;
    bombs: Tiered;
    pace: number;
    rescueShare: number;
    slack: Record<'intro' | 'normal' | 'hard', number>;
    margin: Record<'intro' | 'normal' | 'hard', number>;
    minDig: number[][];
  };
  levels: number[][];
  /** mechanics no level carries any more (the rules stay in the code), with the reason */
  retired?: Record<string, string>;
  /** from level `from` on: more mechanics on a level and casual plays may lose more (owner: harder after level 50) */
  late?: {
    from: number;
    max: { normal: number; hard: number };
    trapMax: { normal: number; hard: number };
    minGrade: number;
    /** --remake: a mirror copy (curriculum.copies) below this grade is too easy after level 50 and is built anew */
    remakeBelow: number;
    goodEnough: number;
    fallback: { tries: number[]; fewerUnits: number };
    dropOrder: Mechanic[];
  };
}

/** the late block when level n is in it */
const lateAt = (n: number): Curriculum['late'] | undefined => (C.late && n >= C.late.from ? C.late : undefined);

/** rows [from level, min, max] per tier */
type Tiered = Record<'normal' | 'hard', number[][]>;

/** the row of `rows` for level n: [min, max] of the last row starting at or before n, else [0, 0] */
function row(rows: number[][], n: number): number[] {
  let out = [0, 0];
  for (const r of rows) if (r[0] <= n) out = [r[1], r[2] ?? r[1]];
  return out;
}

const PRESSURE: Mechanic[] = ['timer', 'bomb'];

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

type Src = { cols: number; rows: number; units: BoardLevel['units']; obstacles: { type: string }[]; overlays: BoardLevel['overlays']; mirrorOf?: unknown };
const SOURCES: Src[] = [];
for (let k = 1; k <= 1500; k++) SOURCES[k] = JSON.parse(readFileSync(join(ROOT, 'source', `level_${String(k).padStart(4, '0')}.json`), 'utf8')) as Src;

// each level draws from its own share of the hand-made sources (1–1140, no mirrors): the first ~54 levels share no layout
const ORDER: number[] = [];
for (let k = 2; k <= 1140; k++) if (!SOURCES[k].mirrorOf && !odd(SOURCES[k])) ORDER.push(k);
new Rng(20261214).shuffle(ORDER);
/** sources each level may try; past the end of the list the sources come round again (another window, flip and mechanics) */
const SHARE = 20;

function odd(s: Src): boolean {
  return s.units.some((u) => u.role === 'patrol' && ((u.path ?? []).length > 2 || u.w === u.h));
}

const LAYOUT_M: Mechanic[] = ['duck', 'large', 'patrol', 'mud', 'train', 'cage'];

/**
 * the mechanics level n shows, drawn once from the level number: the new one, then the ones not seen for longest that
 * are due (forceAfter), then a random pick of the rest; at most pick.max of them, at least 2
 */
function draw(n: number, seen: Map<Mechanic, number>): Set<Mechanic> {
  const rng = new Rng(n * 7717);
  const out = new Set<Mechanic>();
  if (n <= 5) return out;
  const hard = C.hard.includes(n);
  const fresh = MECHANICS.find((m) => C.intro[m] === n);
  const late = lateAt(n);
  const max = hard ? (late ?? C.pick).max.hard : fresh ? C.pick.max.intro : (late ?? C.pick).max.normal;
  const p = hard ? C.pick.hard : fresh ? C.pick.intro : C.pick.normal;
  if (fresh) out.add(fresh);
  // the pressure is on every level from its first show; the cap counts the other mechanics
  for (const m of PRESSURE) if (C.intro[m] <= n) out.add(m);
  const others = (): number => Array.from(out).filter((m) => !PRESSURE.includes(m) && m !== fresh).length + (fresh && !PRESSURE.includes(fresh) ? 1 : 0);
  const learned = MECHANICS.filter((m) => C.intro[m] < n && !PRESSURE.includes(m));
  const last = (m: Mechanic): number => seen.get(m) ?? C.intro[m];
  const due = learned.filter((m) => n - last(m) > C.pick.forceAfter).sort((a, b) => last(a) - last(b));
  for (const m of due) if (others() < max) out.add(m);
  for (const m of learned) if (others() < max && !out.has(m) && rng.randf() < p) out.add(m);
  const rest = learned.filter((m) => !out.has(m));
  while (out.size < Math.min(2, out.size + rest.length)) out.add(rest.splice(rng.rangeI(0, rest.length - 1), 1)[0]);
  return out;
}

/**
 * Pieces of the source layout that would do nothing (README "Every piece matters"): large units that are free at the
 * start or in nobody's way go, so do trains whose leader is free at the start; mud whose clearer is free is lifted;
 * of ducks side by side only one stays.
 */
function dropIdle(l: Layout): void {
  // ducks side by side read as one thing: keep the first of each heap
  l.obstacles = l.obstacles.filter((b, k) => !l.obstacles.slice(0, k).some((a) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) <= 1));
  // pieces on the rim of the herd look outside (owner: "they must sit inside")
  l.obstacles = l.obstacles.filter((b) => !onRim(l, b.x, b.y));
  for (let changed = true; changed; ) {
    changed = false;
    const quick = quickOut(l);
    const bad = l.units.findIndex((u, i) => (u.size === 'large' && (!largeWorks(l, i) || aimedTaps(l, i) < INSIDE || onRim(l, u.x, u.y, u.w, u.h))) || (u.role === 'leader' && quick.has(i)));
    if (bad >= 0) {
      const u = l.units[bad];
      l.units = l.units.filter((v, j) => j !== bad && !(u.train !== undefined && v.train === u.train));
      changed = true;
      continue;
    }
    if (l.units.some((u, i) => u.role === 'clearer' && quick.has(i)) || l.overlays.some((o) => o.type === 'hazard' && onRim(l, o.x, o.y))) {
      l.overlays = l.overlays.filter((o) => o.type !== 'hazard');
      for (const u of l.units) if (u.role === 'clearer') u.role = 'plain';
      changed = true;
    }
  }
}

function windows(target: number, src: Layout): number[][][] {
  const all: number[][] = [];
  for (const [w, h] of [[12, 18], [12, 16], [12, 14], [12, 12], [12, 10], [12, 8], [12, 6], [10, 14], [10, 12], [10, 10], [8, 10]]) {
    for (let y0 = 0; y0 + h <= 18; y0 += 1) for (let x0 = 0; x0 + w <= 12; x0 += 2) all.push([x0, y0, x0 + w - 1, y0 + h - 1]);
  }
  const scored = all.map((win) => ({ win, n: cut(src, win).units.length }));
  return [scored.filter((s) => Math.abs(s.n - target) <= Math.max(3, target * 0.12)).map((s) => s.win)];
}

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

/** the pressure of level n (curriculum "pressure") for the mechanics it shows */
function planFor(n: number, want: Set<Mechanic>, rng: Rng): DesignPlan {
  const P = C.pressure;
  const tier = C.hard.includes(n) ? 'hard' : 'normal';
  const pick = (t: Tiered): number => {
    const [a, b] = row(t[tier], n);
    return rng.rangeI(a, b);
  };
  const timers = want.has('timer') ? pick(P.timers) : 0;
  // countdowns that can't move yet, by whatever holds the level shows (sleepers and cages after their first show)
  const kinds = (['rope', 'sleeper', 'cage'] as Mechanic[]).filter((k) => want.has(k) && C.intro[k] < n);
  const hold = { rope: 0, sleeper: 0, cage: 0 };
  const nHold = kinds.length ? Math.min(timers, pick(P.hold)) : 0;
  for (let k = 0; k < nHold; k++) hold[rng.pick(kinds) as 'rope' | 'sleeper' | 'cage']++;
  let sleepBombs = want.has('sleeper') && want.has('bomb') && C.intro.sleeper < n ? pick(P.sleepBombs) : 0;
  const ropes = want.has('rope') ? Math.max(hold.rope > 0 ? 0 : 1, pick(P.ropes)) : 0;
  // a level that shows sleepers has at least one
  const sleepers = want.has('sleeper') && hold.sleeper === 0 && sleepBombs === 0 ? (C.intro.sleeper === n ? rng.rangeI(1, 2) : 1) : 0;
  if (want.has('sleeper') && C.intro.sleeper === n) sleepBombs = 0;
  const intro = (m: Mechanic): boolean => C.intro[m] === n;
  return {
    timers,
    hold,
    ropes,
    sleepBombs,
    bombs: want.has('bomb') ? pick(P.bombs) : 0,
    sleepers,
    turners: want.has('turner') ? 1 : 0,
    pace: P.pace,
    slack: P.slack[intro('timer') ? 'intro' : tier],
    margin: P.margin[intro('bomb') ? 'intro' : tier],
    minDig: row(P.minDig, n)[0] || 2,
    rescueShare: P.rescueShare,
    cageDurability: C.cageDurability,
  };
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
  let l = flip(fromSource(SOURCES[source]), how);
  let win = [0, 0, l.cols - 1, l.rows - 1];
  const easy = n < C.bumpLesson;
  if (!fixed) {
    const wins = windows(Math.round(units * 1.1), l)[0];
    rng.shuffle(wins);
    // a window whose plain layout clears by taking only free units (before the bump lesson) or that the solver clears
    // the solver's usual effort first; on big layouts, where it often gives up too soon, once more with more effort
    const ok = (cap: number) => (w: number[]) => {
      const c = centre(cut(l, w));
      return easy ? peels(c) : solve(Game.from(c), { cap, secPerTap: 2 }).won;
    };
    // after level 50 fewer windows per try: a layout the solver can't clear in a few windows rarely clears in more
    const [few, more] = lateAt(n) ? [8, 4] : [24, 12];
    const pickWin = wins.slice(0, few).find(ok(1500)) ?? (easy ? undefined : wins.slice(0, more).find(ok(5000)));
    if (!pickWin) return `source ${source}: no ${easy ? 'bump-free' : 'solvable'} window of ~${units}`;
    win = pickWin;
    l = centre(cut(l, win));
  } else l = centre(l);
  const counts = hard ? C.hardCounts : C.counts;
  const max: Partial<Record<Mechanic, number>> = {};
  for (const m of MECHANICS) max[m] = (counts[m] ?? [0, 0])[1];
  const plan = planFor(n, want, rng);
  strip(l, new Set(Array.from(want).filter((m) => LAYOUT_M.includes(m))), max, rng);
  dropIdle(l);
  pruneBlocks(l);
  const have = present(l);
  // still clears: without a bump before the bump lesson, else the solver finds a way
  const fits = (t: Layout): boolean => (easy ? peels(t) : solve(Game.from(t), { cap: 1500, secPerTap: 2 }).won);
  for (const m of LAYOUT_M) {
    if (!want.has(m)) continue;
    const need = rng.rangeI(counts[m][0], counts[m][1]);
    // a mechanic that breaks the level is put somewhere else (up to 4 places) before the try is given up
    let done = false;
    for (let k = 0; k < 4 && !done; k++) {
      const t = copy(l);
      let ok = true;
      if (m === 'large') for (let j = have.large; j < need && ok; j++) ok = makeLarge(t, rng);
      if (m === 'train' && have.train === 0) ok = makeTrain(t, need, rng);
      if (m === 'patrol' && have.patrol === 0) ok = makePatrol(t, rng);
      if (m === 'mud' && have.mud === 0) ok = addMud(t, need, rng);
      if (m === 'cage' && have.cage === 0 && plan.hold.cage === 0) ok = addCage(t, rng.rangeI(C.cageDurability[0], Math.max(C.cageDurability[0], Math.min(C.cageDurability[1], Math.floor(t.units.length / 6)))), rng);
      if (m === 'duck' && have.duck < counts.duck[0]) ok = addDucks(t, need - have.duck, rng) >= counts.duck[0] - have.duck;
      if (!ok) return `source ${source}: could not add ${m}`;
      pruneBlocks(t);
      if (m === 'duck' && t.obstacles.length === 0) continue;
      if (!fits(t)) continue;
      l = t;
      done = true;
    }
    if (!done) return `source ${source}: layout not solvable after adding ${m}`;
  }
  pruneBlocks(l);
  if (want.has('duck') && l.obstacles.length === 0) return `source ${source}: ducks pruned away`;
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

function copy(l: Layout): Layout {
  return { cols: l.cols, rows: l.rows, units: l.units.map((u) => ({ ...u })), obstacles: l.obstacles.map((o) => ({ ...o })), overlays: l.overlays.map((o) => ({ ...o })) };
}

/** clears by tapping only units that can leave: no bump needed */
function peels(l: Layout): boolean {
  const g = Game.from(l);
  takeExits(g, [], 0);
  return g.status === 'won';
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
