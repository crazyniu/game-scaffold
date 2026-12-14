// Writes the levels after the made ones as mirror copies (curriculum "copies", README "Making levels"):
//   npx tsx tools/tapout/copies.ts
// Level n is an earlier level flipped (x, y or xy); flipping changes no rule, so the reference play, the difficulty
// and the tier carry over. Rebuild these after changing the copied levels. A level after 50 that was built anew
// (no `copyOf`: build.ts --remake replaced a copy that was too easy) stays.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BoardLevel } from '../../assets/scripts/core/tapout/board';
import { checkLevel } from '../../assets/scripts/core/tapout/check';
import { flip } from '../../assets/scripts/core/tapout/layout';
import { write } from './write';

const ROOT = join(__dirname, '../../../boards/tapout');
interface Copies {
  from: number;
  to: number;
  of: [number, number];
  flips: string[];
}
const C = (JSON.parse(readFileSync(join(ROOT, 'curriculum.json'), 'utf8')) as { copies: Copies }).copies;
const file = (n: number): string => join(ROOT, 'levels', `level_${String(n).padStart(4, '0')}.json`);

/** which level n copies, and how it is flipped */
function copyOf(n: number, c: Copies = C): { level: number; flip: string } {
  const span = c.of[1] - c.of[0] + 1;
  return { level: c.of[0] + ((n - c.from) % span), flip: c.flips[Math.floor((n - c.from) / span) % c.flips.length] };
}

let bad = 0;
let made = 0;
for (let n = C.from; n <= C.to; n++) {
  if (existsSync(file(n)) && !(JSON.parse(readFileSync(file(n), 'utf8')) as BoardLevel).copyOf) {
    made++;
    continue;
  }
  const at = copyOf(n);
  const o = JSON.parse(readFileSync(file(at.level), 'utf8')) as BoardLevel;
  const l = flip({ cols: o.cols, rows: o.rows, units: o.units, obstacles: o.obstacles, overlays: o.overlays }, at.flip);
  const b: BoardLevel = {
    format: o.format,
    level: n,
    cols: o.cols,
    rows: o.rows,
    tier: o.tier,
    has: o.has,
    difficulty: o.difficulty,
    solution: o.solution,
    ...(o.source ? { source: o.source } : {}),
    copyOf: at,
    units: l.units,
    obstacles: l.obstacles,
    overlays: l.overlays,
  };
  const why = checkLevel(b, n);
  if (why.length) {
    bad++;
    console.log(`✗ level ${n} (level ${at.level} flipped ${at.flip}): ${why[0]}`);
    continue;
  }
  writeFileSync(file(n), write(b));
}
console.log(`levels ${C.from}–${C.to}: ${C.to - C.from + 1 - bad - made} copies written, ${made} built levels kept, ${bad} failed`);
if (bad) process.exitCode = 1;
