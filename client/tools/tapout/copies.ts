// ./run.sh board-copies [--dry]: writes the levels after 50 as looks of the good ones (curriculum "copies", ~/.claude/rules/levels.md):
// a base flipped left-right, up-down or both. Flipping changes no rule, so the way through, the key steps and the tier
// carry over: the way is replayed with the real rules, nothing is searched. A base that stands after level 50 keeps its place.
// `--to <folder> --flip x --seed 2`: the same set for another game: every level after `plain` flipped once more, the
// levels after 50 in another order, the ones before too as far as the pieces are known (players come from one game to the next).
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Rng } from '../../assets/scripts/core/rng/rng';
import { BoardLevel } from '../../assets/scripts/core/tapout/board';
import { checkLevel } from '../../assets/scripts/core/tapout/check';
import { flip } from '../../assets/scripts/core/tapout/layout';
import { write } from './write';

const ROOT = join(__dirname, '../../../boards/tapout');

export interface Copies {
  from: number;
  to: number;
  /** levels at least this far apart when they show the same board */
  gap: number;
  /** the good levels the others are looks of, by tier; one after `from` keeps its place */
  bases: { normal: number[]; hard: number[] };
  /** levels before `from` that show a base from further on (board-mend --take): level -> base */
  shown?: Record<string, number>;
}

export interface CopyOf {
  level: number;
  flip: string;
}

/** one flip after the other */
const both = (a: string, b: string): string => ['x', 'y'].filter((c) => a.includes(c) !== b.includes(c)).join('');

/** which base every level after `from` shows, and how it is flipped; bases in their own place are left out */
export function copyPlan(c: Copies, hard: readonly number[], seed = 1, places: ReadonlyMap<number, number> = new Map()): Map<number, CopyOf> {
  const now = (n: number): number => places.get(n) ?? n;
  const rng = new Rng(seed);
  const out = new Map<number, CopyOf>();
  const homes = new Set([...c.bases.normal, ...c.bases.hard]);
  /** places a base stands at already */
  const at = new Map<number, number[]>(Array.from(homes, (b) => [b, [now(b)]]));
  for (const [n, b] of Object.entries(c.shown ?? {})) at.get(b)?.push(now(Number(n)));
  const looks = new Map<number, string[]>();
  for (let n = c.from; n <= c.to; n++) {
    if (homes.has(n)) continue;
    const pool = hard.includes(n) ? c.bases.hard : c.bases.normal;
    const far = (b: number): number => Math.min(...(at.get(b) as number[]).map((x) => Math.abs(x - n)));
    // used least, then the one not seen for longest among a few drawn at random: every round has another order
    // within the first 100 a board stands twice at most
    const free = pool.filter((b) => far(b) >= c.gap && (n > 100 || (at.get(b) as number[]).filter((x) => x <= 100).length < 2));
    const least = Math.min(...free.map((b) => (at.get(b) as number[]).length));
    const next = free.filter((b) => (at.get(b) as number[]).length === least);
    if (!next.length) throw new Error(`level ${n}: no base ${c.gap} levels away`);
    const b = rng.pick(next);
    (at.get(b) as number[]).push(n);
    // its three other looks and its own, in an order of its own
    if (!looks.get(b)?.length) {
      const next4 = looks.has(b) ? ['x', 'y', 'xy', ''] : ['x', 'y', 'xy'];
      rng.shuffle(next4);
      looks.set(b, next4);
    }
    out.set(n, { level: b, flip: (looks.get(b) as string[]).shift() as string });
  }
  return out;
}

/**
 * Another order of the levels up to `from` for another game: level -> its place there. The levels that show a piece and the
 * ones right after stay (the tutorials go by number), hard ones only change with hard ones, no piece comes before the level
 * that shows it, and the easy ones (up to `easyTo`) stay among themselves.
 */
export function places(levels: readonly BoardLevel[], c: { intro: Record<string, number>; bumpLesson: number; hard: number[]; easyTo: number }, seed: number): Map<number, number> {
  const rng = new Rng(seed);
  const intro = [...Object.values(c.intro), c.bumpLesson];
  const fixed = (n: number): boolean => n <= 10 || intro.includes(n) || intro.includes(n - 1);
  const group = (n: number): string => (c.hard.includes(n) ? 'hard' : n <= c.easyTo ? 'easy' : 'medium');
  const from = (b: BoardLevel): number => Math.max(1, ...(b.has ?? []).map((m) => c.intro[m] ?? 1));
  const out = new Map<number, number>();
  for (const g of ['hard', 'easy', 'medium']) {
    const free = levels.filter((b) => !fixed(b.level) && group(b.level) === g);
    // of many shuffles that keep the pieces in order, the one that moves the most
    let best: number[] = free.map((b) => b.level);
    let moved = -1;
    for (let t = 0; t < 4000; t++) {
      const to = free.map((b) => b.level);
      rng.shuffle(to);
      if (!free.every((b, k) => to[k] >= from(b))) continue;
      const m = free.filter((b, k) => Math.abs(to[k] - b.level) >= 3).length * 100 + free.filter((b, k) => to[k] !== b.level).length;
      if (m > moved) [moved, best] = [m, to];
    }
    free.forEach((b, k) => out.set(b.level, best[k]));
  }
  return out;
}

export function look(o: BoardLevel, n: number, how: string): BoardLevel {
  const l = flip({ cols: o.cols, rows: o.rows, units: o.units, obstacles: o.obstacles, overlays: o.overlays }, how);
  const { units: _u, obstacles: _o, overlays: _v, copyOf: _c, ...rest } = o;
  void [_u, _o, _v, _c];
  return { ...rest, level: n, units: l.units, obstacles: l.obstacles, overlays: l.overlays };
}

/** level n as a look of a base: the tier is the one of its place, and it teaches nothing any more */
export function copyLevel(o: BoardLevel, n: number, p: CopyOf, hard: readonly number[]): BoardLevel {
  const { teaches: _t, ...b } = look(o, n, p.flip);
  void _t;
  return { ...b, tier: hard.includes(n) ? 'hard' : 'normal', copyOf: { level: p.level, flip: p.flip } };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const opt = (name: string, d: string): string => (args.includes(name) ? args[args.indexOf(name) + 1] : d);
  const cur = JSON.parse(readFileSync(join(ROOT, 'curriculum.json'), 'utf8')) as { copies: Copies; hard: number[]; intro: Record<string, number>; bumpLesson: number; keySteps: { easyTo: number } };
  const C = cur.copies;
  const own = join(ROOT, 'levels');
  const to = opt('--to', own);
  const extra = opt('--flip', '');
  /** the first levels carry the tutorial: they look the same in every game */
  const plain = Number(opt('--plain', '10'));
  const name = (n: number): string => `level_${String(n).padStart(4, '0')}.json`;
  const seed = Number(opt('--seed', '1'));
  const read = (n: number): BoardLevel => JSON.parse(readFileSync(join(own, name(n)), 'utf8')) as BoardLevel;
  // the shared set keeps its order; every other seed is another game's
  const moved = seed === 1 ? new Map<number, number>() : places(Array.from({ length: C.from - 1 }, (_, k) => read(k + 1)), { ...cur, easyTo: cur.keySteps.easyTo }, seed);
  const at = new Map(Array.from(moved, ([a, b]) => [b, a]));
  const plan = copyPlan(C, cur.hard, seed, moved);
  let bad = 0;
  for (let n = 1; n <= C.to; n++) {
    const p = plan.get(n);
    const how = both(p?.flip ?? '', n > plain ? extra : '');
    if (!p && !how && to === own) continue;
    const o = read(p?.level ?? at.get(n) ?? n);
    const b = p ? { ...copyLevel(o, n, { level: p.level, flip: how }, cur.hard), copyOf: p } : look(o, n, how);
    const why = checkLevel(b, n);
    if (why.length) {
      bad++;
      console.log(`✗ level ${n} (level ${p?.level ?? n} flipped ${how || '-'}): ${why[0]}`);
      continue;
    }
    if (!args.includes('--dry')) writeFileSync(join(to, name(n)), write(b));
  }
  if (moved.size) console.log(`up to ${C.from - 1}, level -> place here: ${Array.from(moved, ([a, b]) => `${a}->${b}`).join(' ')}`);
  console.log(`${plan.size} levels from ${C.from} to ${C.to} are looks of ${C.bases.normal.length + C.bases.hard.length} bases${extra ? `, all after ${plain} flipped ${extra}` : ''}, ${bad} failed`);
  if (bad) process.exitCode = 1;
}
