import { readFileSync } from 'node:fs';
import { again, silent, without } from './mend';
import { Rng } from '../../assets/scripts/core/rng/rng';
import { Game } from '../../assets/scripts/core/tapout/rules';
import { moments } from '../../assets/scripts/core/tapout/moments';
import { planFrom } from '../../assets/scripts/core/tapout/players';
import { asks, compare, side, waysThrough, TwinKind } from './twin';
const [n, kind, tries] = [Number(process.argv[2]), process.argv[3] as TwinKind, Number(process.argv[4] ?? 40)];
let b = JSON.parse(readFileSync(`../boards/tapout/levels/level_${String(n).padStart(4, '0')}.json`, 'utf8'));
for (const k of silent(b, n, 30)) if (k !== kind) { console.log('drop', k); b = without(b, k); }
const rng = new Rng(5);
let none = 0, noplan = 0;
for (let k = 0; k < tries; k++) {
  const l = again(b, kind, rng);
  if (!l) { none++; continue; }
  const g = Game.from(l);
  if (!planFrom(g)) { noplan++; continue; }
  const ms = moments(g, planFrom(g)!).map((m) => `${m.kind}${m.seen ? '' : '?'}`).join(' ');
  const real = side(g, n, waysThrough(g, 5, n * 100), 15, 3);
  const v = compare(l, n, kind, real, g, 15, 5, 3)!;
  const o = v.open;
  console.log(`${kind} ${JSON.stringify(l.overlays.filter((x) => x.type === 'cage').map((x) => x.durability))} real ${Math.round(real.won * 100)}% won ${Math.round(v.won * 100)} mom ${v.moments.toFixed(1)} blind ${v.blind}/${v.ways} ${o ? `free ${Math.round(o.free * 100)} gate ${Math.round(o.gate * 100)} at ${Math.round(o.at * 100)}` : ''} ${v.bites ? 'BITES' : ''} ${ms} asks ${asks(l, n, kind, 15)}`);
}
console.log({ none, noplan });
