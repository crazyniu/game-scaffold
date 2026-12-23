// ./run.sh board-play new <level> <game file> | show <game file> | tap <game file> <piece> [<piece> ...]
// Plays a tap-out level by hand from what the screen shows and nothing else (docs/02 6.0.1, step 4 "Blind play"): the pieces with
// the way they face, the counters, the hearts. No solution, no plan, no level number on show. The clock starts with the first
// tap; every call of `tap` costs --sec seconds a piece (3: what a player who thinks takes), looking costs nothing.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BoardLevel } from '../../assets/scripts/core/tapout/board';
import { deadTap, HEARTS, HEARTS_FROM } from '../../assets/scripts/core/tapout/players';
import { Event, Game } from '../../assets/scripts/core/tapout/rules';

interface Saved { level: number; taps: number[]; sec: number }

const [cmd, a, ...rest] = process.argv.slice(2);
const SEC = 3;
const NAME = (i: number): string => String.fromCharCode(65 + Math.floor(i / 26)) + String.fromCharCode(97 + (i % 26));
const idOf = (s: string): number => (s.charCodeAt(0) - 65) * 26 + s.charCodeAt(1) - 97;
const ARROW = ['^', '>', 'v', '<'];

function replay(s: Saved): { g: Game; hearts: number; last: Event[] } {
  const b = JSON.parse(readFileSync(join(__dirname, '../../../boards/tapout/levels', `level_${String(s.level).padStart(4, '0')}.json`), 'utf8')) as BoardLevel;
  const g = Game.from(b);
  let hearts = s.level >= HEARTS_FROM ? HEARTS : Infinity;
  let last: Event[] = [];
  for (const i of s.taps) {
    if (g.status !== 'play' || hearts <= 0) break;
    last = g.tap(i);
    if (deadTap(last)) hearts--;
    last = last.concat(g.elapse(s.sec));
  }
  return { g, hearts, last };
}

function show(s: Saved): void {
  const { g, hearts, last } = replay(s);
  const say = last.map((e) => {
    if (e.type === 'exit') return `${NAME(e.unit)} left`;
    if (e.type === 'bump') return `${NAME(e.unit)} moved ${e.steps} and bumped into ${e.hit >= 0 ? NAME(e.hit) : 'something'}`;
    if (e.type === 'refuse') return `${NAME(e.unit)} cannot be tapped (${e.why})`;
    if (e.type === 'boom') return `the bomb of ${NAME(e.unit)} went off`;
    if (e.type === 'timeout') return `the countdown of ${NAME(e.unit)} ran out`;
    return '';
  }).filter(Boolean);
  if (say.length) console.log(`last tap: ${say.join('; ')}`);
  if (g.status === 'won') return console.log(`WON after ${g.taps} taps`);
  if (g.status === 'lost') return console.log(`LOST after ${g.taps} taps`);
  if (hearts <= 0) return console.log(`LOST: no hearts left after ${g.taps} taps`);
  if (g.stuck()) return console.log(`JAMMED after ${g.taps} taps: nothing can move any more`);
  const cell: string[] = [];
  for (let c = 0; c < g.cols * g.rows; c++) cell.push(g.hazard[c] ? ' ~~ ' : g.cageAt[c] ? ' ## ' : ' .  ');
  g.units.forEach((u, i) => {
    if (!u.gone) for (const c of g.cellsOf(u)) cell[c] = `${g.cageAt[c] ? '#' : ' '}${NAME(i)}${ARROW[u.dir]}`;
  });
  g.blocks.forEach((b) => {
    if (!b.gone) cell[b.y * g.cols + b.x] = ` []${ARROW[b.dir]}`;
  });
  console.log(`    ${Array.from({ length: g.cols }, (_, x) => String(x).padStart(2).padEnd(4)).join('')}`);
  for (let y = 0; y < g.rows; y++) console.log(`${String(y).padStart(2)}  ${cell.slice(y * g.cols, (y + 1) * g.cols).join('')}`);
  const marks = g.units.map((u, i) => {
    if (u.gone) return '';
    const m = [u.timed ? `countdown ${Math.ceil(u.seconds)} s` : '', u.bomb ? `bomb ${u.bumps}` : '', u.asleep ? 'asleep' : '', u.role === 'patrol' ? 'patrol, walks to and fro' : '', u.role === 'turner' ? 'turns round after a bump' : '', u.role === 'clearer' ? 'clears the mud' : '', u.role === 'leader' ? 'leads its train' : '', u.cage >= 0 ? `in a pen, opens after ${g.cages[u.cage].durability} have left` : ''].filter(Boolean);
    return m.length ? `${NAME(i)}: ${m.join(', ')}` : '';
  }).filter(Boolean);
  if (marks.length) console.log(marks.join('\n'));
  console.log(`hearts ${hearts === Infinity ? '-' : hearts}, ${g.left()} pieces left, ${g.taps} taps so far`);
}

if (cmd === 'new') {
  const s: Saved = { level: Number(a), taps: [], sec: SEC };
  writeFileSync(rest[0], JSON.stringify(s));
  show(s);
} else if (cmd === 'show') show(JSON.parse(readFileSync(a, 'utf8')) as Saved);
else if (cmd === 'tap') {
  const s = JSON.parse(readFileSync(a, 'utf8')) as Saved;
  s.taps.push(...rest.map(idOf));
  writeFileSync(a, JSON.stringify(s));
  show(s);
} else {
  console.error('usage: board-play new <level> <game file> | show <game file> | tap <game file> <piece> ...');
  process.exit(1);
}
