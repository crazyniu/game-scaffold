/**
 * Checks one version-2 level (boards/tapout/README.md "Checks"). Returns the problems; an empty list means the level is
 * fine. Used by the tests and by tools/tapout/build.ts.
 */
import { BoardLevel, dirOf, FORMAT, footprint } from './board';
import { MECHANICS, present } from './adders';
import { pruneBlocks } from './layout';
import { goneDigging } from './focus';
import { aimedTaps, idle, INSIDE, onRim } from './matters';

import { grade } from './metrics';
import { wokenByBump } from './roles';
import { Game } from './rules';

/**
 * roles that sit off the rim of the herd like countdowns, bombs and large units (owner 2026-12-14: obstacles, small
 * ones too, inside). Not turners: a turner leaves backwards along a lane that is open by design, so it mostly stands
 * near the edge; not clearers: a clearer's way out runs through the mud inside the herd
 */
const ROLES_INSIDE = new Set<string>(['sleeper', 'tied', 'leader']);
import { SOLVE_DEFAULT } from './solver';

const ROLES_BY_SIZE: Record<string, string[]> = {
  small: ['plain', 'bomb', 'timer', 'sleeper', 'tied', 'turner', 'clearer', 'patrol'],
  large: ['plain'],
  tiny: ['leader', 'follower'],
};

export { INSIDE };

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
    const carrier = u.role === 'sleeper' || u.role === 'tied';
    if (u.role === 'bomb' && u.bumps === undefined) bad.push(`unit ${i}: bomb bumps`);
    if (u.bumps !== undefined && (!(u.role === 'bomb' || carrier) || u.bumps < 1 || u.bumps > 5)) bad.push(`unit ${i}: bumps 1–5 on a bomb, sleeper or tied unit`);
    if (u.role === 'timer' && u.seconds === undefined) bad.push(`unit ${i}: timer seconds`);
    if (u.seconds !== undefined && (!(u.role === 'timer' || carrier) || u.seconds <= 0)) bad.push(`unit ${i}: seconds on a timer, sleeper or tied unit`);
    if (u.seconds !== undefined && u.bumps !== undefined) bad.push(`unit ${i}: a countdown and a bomb on one unit`);
    if (u.role === 'tied') {
      const a = u.rope === undefined ? undefined : b.units[u.rope];
      if (!a || u.rope === i || a.role === 'patrol' || a.role === 'follower') bad.push(`unit ${i}: rope must be held by another unit`);
    }
    if (u.role === 'patrol') {
      const p = u.path ?? [];
      const straight = p.length === 2 && (dirOf(u.facing) % 2 === 1 ? p.every((q) => q[1] === u.y) : p.every((q) => q[0] === u.x));
      if (!straight) bad.push(`unit ${i}: patrol road must be straight along its facing`);
    }
    for (let y = u.y; y < u.y + u.h; y++) for (let x = u.x; x < u.x + u.w; x++) mark(x, y, `unit ${i}`);
  });
  b.obstacles.forEach((o, k) => mark(o.x, o.y, `block ${k}`));
  if (bad.length) return bad;

  // the reference solution clears it without boosters (owner: "we only guarantee the reference play")
  const g = Game.from(b);
  for (const i of b.solution) {
    g.tap(i);
    g.elapse(SOLVE_DEFAULT.secPerTap);
  }
  if (g.status !== 'won') bad.push(`reference solution ends ${g.status}`);
  if (bad.length) return bad;

  // countdowns, bombs and large units sit inside
  b.units.forEach((u, i) => {
    const what = u.size === 'large' ? 'large' : u.seconds !== undefined ? 'countdown' : u.bumps !== undefined ? 'bomb' : '';
    if (what && aimedTaps(b, i) < INSIDE) bad.push(`unit ${i} (${what}) is out within ${INSIDE - 1} aimed taps`);
    if (what && onRim(b, u.x, u.y, u.w, u.h)) bad.push(`unit ${i} (${what}) is on the rim of the herd`);
    // owner 2026-12-14: obstacles and small pieces inside, too
    if (!what && ROLES_INSIDE.has(u.role) && onRim(b, u.x, u.y, u.w, u.h)) bad.push(`unit ${i} (${u.role}) is on the rim of the herd`);
  });
  b.obstacles.forEach((o, k) => {
    if (onRim(b, o.x, o.y)) bad.push(`block ${k} is on the rim of the herd`);
  });
  if (b.overlays.some((o) => o.type === 'hazard' && onRim(b, o.x, o.y))) bad.push('mud on the rim of the herd');

  // every piece matters
  const pruned = pruneBlocks({ cols: b.cols, rows: b.rows, units: b.units, obstacles: b.obstacles.slice(), overlays: b.overlays });
  if (pruned.obstacles.length !== b.obstacles.length) bad.push(`${b.obstacles.length - pruned.obstacles.length} block(s) cannot matter`);
  if (b.units.some((u) => u.role === 'sleeper') && !wokenByBump(b, b.solution)) bad.push('a sleeper is not woken by a unit running into it');
  bad.push(...idle(b, b.solution));
  // a rope holds: its holder does not go anyway while the tied unit is dug out (owner 2026-12-14: "the rope seems to do nothing")
  const g0 = Game.from(b);
  b.units.forEach((u, i) => {
    if (u.role !== 'tied' || u.rope === undefined) return;
    const dug = goneDigging(g0, i, SOLVE_DEFAULT);
    if (!dug || dug.has(u.rope)) bad.push(`unit ${i}: its rope does nothing (the holder goes anyway while it is dug out)`);
  });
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
    if (u.bumps === undefined) return;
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
