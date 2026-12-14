/**
 * Checks one version-2 level (boards/tapout/README.md "Checks"). Returns the problems; an empty list means the level is
 * fine. Used by the tests and by tools/tapout/build.ts.
 */
import { BoardLevel, dirOf, FORMAT, footprint } from './board';
import { MECHANICS, present } from './adders';
import { pruneBlocks } from './layout';
import { idle } from './matters';
import { grade } from './metrics';
import { wokenByBump } from './roles';
import { Game } from './rules';
import { solve, SOLVE_DEFAULT } from './solver';

const ROLES_BY_SIZE: Record<string, string[]> = {
  small: ['plain', 'bomb', 'timer', 'sleeper', 'turner', 'clearer', 'patrol'],
  large: ['plain'],
  tiny: ['leader', 'follower'],
};

export function checkLevel(b: BoardLevel, n: number, firstEasy = 5): string[] {
  const bad: string[] = [];
  if (b.format !== FORMAT) bad.push(`format ${b.format}`);
  if (b.level !== n) bad.push(`level ${b.level} in file ${n}`);
  const seen = new Map<number, string>();
  const mark = (x: number, y: number, what: string): void => {
    if (x < 0 || y < 0 || x >= b.cols || y >= b.rows) bad.push(`${what} off the board`);
    const c = y * b.cols + x;
    if (seen.has(c)) bad.push(`${what} overlaps ${seen.get(c)}`);
    seen.set(c, what);
  };
  b.units.forEach((u, i) => {
    const fp = footprint(u.size, dirOf(u.facing));
    if (fp.w !== u.w || fp.h !== u.h) bad.push(`unit ${i}: footprint`);
    const allowed: string[] = ROLES_BY_SIZE[u.size] ?? [];
    if (!allowed.includes(u.role)) bad.push(`unit ${i}: ${u.size} ${u.role}`);
    if (u.role === 'bomb' && !(u.bumps !== undefined && u.bumps >= 1 && u.bumps <= 3)) bad.push(`unit ${i}: bomb bumps`);
    if (u.role === 'timer' && !(u.seconds !== undefined && u.seconds > 0)) bad.push(`unit ${i}: timer seconds`);
    if (u.role === 'patrol') {
      const p = u.path ?? [];
      const straight = p.length === 2 && (dirOf(u.facing) % 2 === 1 ? p.every((q) => q[1] === u.y) : p.every((q) => q[0] === u.x));
      if (!straight) bad.push(`unit ${i}: patrol road must be straight along its facing`);
    }
    for (let y = u.y; y < u.y + u.h; y++) for (let x = u.x; x < u.x + u.w; x++) mark(x, y, `unit ${i}`);
  });
  b.obstacles.forEach((o, k) => mark(o.x, o.y, `block ${k}`));
  if (bad.length) return bad;

  // the reference solution clears it, and the solver finds a way too
  const g = Game.from(b);
  for (const i of b.solution) {
    g.tap(i);
    g.elapse(SOLVE_DEFAULT.secPerTap);
  }
  if (g.status !== 'won') bad.push(`reference solution ends ${g.status}`);
  if (!solve(Game.from(b)).won) bad.push('the solver finds no way without boosters');

  // every piece matters
  const pruned = pruneBlocks({ cols: b.cols, rows: b.rows, units: b.units, obstacles: b.obstacles.slice(), overlays: b.overlays });
  if (pruned.obstacles.length !== b.obstacles.length) bad.push(`${b.obstacles.length - pruned.obstacles.length} block(s) cannot matter`);
  if (b.units.some((u) => u.role === 'sleeper') && !wokenByBump(b, b.solution)) bad.push('a sleeper is not woken by a unit running into it');
  bad.push(...idle(b, b.solution));
  // looks: ducks side by side read as one thing; mud lies in patches, not lone cells
  b.obstacles.forEach((o, k) => {
    if (b.obstacles.some((a, j) => j < k && Math.abs(a.x - o.x) + Math.abs(a.y - o.y) <= 1)) bad.push(`block ${k} right next to another`);
  });
  const mud = b.overlays.filter((o) => o.type === 'hazard');
  mud.forEach((o) => {
    if (!mud.some((a) => a !== o && Math.abs(a.x - o.x) + Math.abs(a.y - o.y) === 1)) bad.push(`a lone mud cell at ${o.x},${o.y}`);
  });
  const start = Game.from(b);
  b.units.forEach((u, i) => {
    if (u.role !== 'bomb') return;
    const hit = start.reach(i).hit >= 0 || b.units.some((_, j) => j !== i && start.reach(j).hit === i);
    if (!hit && start.reach(i).out) bad.push(`unit ${i}: a bomb nothing can bump`);
  });
  const has = MECHANICS.filter((m) => present(b)[m] > 0);
  if ((b.has ?? []).join(',') !== has.join(',')) bad.push(`has says ${(b.has ?? []).join(',')}, level has ${has.join(',')}`);

  // difficulty
  if (b.difficulty.grade !== grade(b.difficulty.score)) bad.push('grade does not match the score');
  if (n <= firstEasy && (b.difficulty.bumps > 0 || has.length > 0)) bad.push(`level ${n} must be plain and need no bump`);
  return bad;
}
