// ./run.sh board-measure [from] [to] [--games N] [--slips N] [--json]: how each level plays for people who do not think and for people who
// do (core/tapout/players.ts, boards/tapout/README.md "Is it hard, and hard for the right reason").
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BoardLevel } from '../../assets/scripts/core/tapout/board';
import { End, HEARTS, HEARTS_FROM, planFrom, playPlanner, playThoughtless, THOUGHTLESS } from '../../assets/scripts/core/tapout/players';
import { losingOpenings, moments } from '../../assets/scripts/core/tapout/moments';
import { Game } from '../../assets/scripts/core/tapout/rules';
import { Rng } from '../../assets/scripts/core/rng/rng';

const args = process.argv.slice(2);
const flag = (n: string, d: number): number => (args.includes(n) ? Number(args[args.indexOf(n) + 1]) : d);
const nums = args.filter((a, i) => /^\d+$/.test(a) && !String(args[i - 1] ?? '').startsWith('--')).map(Number);
const [from, to] = [nums[0] ?? 1, nums[1] ?? nums[0] ?? 100];
const GAMES = flag('--games', 60);
const SLIPS = flag('--slips', 10);
const DIR = join(__dirname, '../../../boards/tapout/levels');

const pct = (x: number): string => `${Math.round(x * 100)}%`.padStart(4);
const why = (e: Map<End, number>): string => Array.from(e).filter(([k]) => k !== 'won').sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}${v}`).join(' ');

for (let n = from; n <= to; n++) {
  const b = JSON.parse(readFileSync(join(DIR, `level_${String(n).padStart(4, '0')}.json`), 'utf8')) as BoardLevel;
  const g = Game.from(b);
  const hearts = n >= HEARTS_FROM ? HEARTS : 0;
  const wins: Record<string, number> = {};
  const ends: Record<string, string> = {};
  for (const who of THOUGHTLESS) {
    const e = new Map<End, number>();
    for (let k = 0; k < GAMES; k++) {
      const r = playThoughtless(g, who, new Rng(n * 1000 + k), hearts);
      e.set(r, (e.get(r) ?? 0) + 1);
    }
    wins[who] = (e.get('won') ?? 0) / GAMES;
    ends[who] = why(e);
  }
  const plan = planFrom(g);
  let slip = 0;
  if (plan) for (let k = 0; k < SLIPS; k++) if (playPlanner(g, new Rng(n * 1000 + k), 0.1, plan) === 'won') slip++;
  const ms = plan && args.includes('--moments') ? moments(g, plan) : [];
  const lo = args.includes('--moments') ? losingOpenings(g) : null;
  const worst = Math.max(...THOUGHTLESS.map((w) => wins[w]));
  if (args.includes('--json')) console.log(JSON.stringify({ n, tier: b.tier, units: b.units.length, wins, ends, plan: plan ? plan.taps.length : 0, slip: SLIPS ? slip / SLIPS : 0, moments: ms, open: lo }));
  else console.log(`${String(n).padStart(3)} ${b.tier[0]} u${String(b.units.length).padStart(3)}  thoughtless ${pct(worst)} (${THOUGHTLESS.map((w) => `${w}${pct(wins[w])}`).join(' ')})  plan ${plan ? String(plan.taps.length).padStart(3) : ' no'}  slip ${SLIPS ? pct(slip / SLIPS) : '-'}  ${ms.map((m) => `${m.at}:${m.kind}${m.seen ? '' : '?'}${m.wrong.length}/${m.open}`).join(' ')}${lo ? ` open ${lo.exits}+${lo.bumps}/${lo.of}` : ''}  free: ${ends.free} | near: ${ends.near}`);
}
