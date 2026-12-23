// What the tools that change a level (craft.ts, mend.ts) read from its reference play.
import { Layout } from '../../assets/scripts/core/tapout/layout';
import { aimedTaps, onRim } from '../../assets/scripts/core/tapout/matters';
import { stirring } from '../../assets/scripts/core/tapout/players';
import { Game } from '../../assets/scripts/core/tapout/rules';
import { exits } from '../../assets/scripts/core/tapout/solver';
import { C } from './make';

/** what the plan does to every piece: bumps it makes and takes, the tap it leaves with */
export function trace(l: Layout, taps: number[]): { hits: number[]; out: number[]; chained: Set<number> } {
  const g = Game.from(l);
  const hits = l.units.map(() => 0);
  const out = l.units.map(() => -1);
  const chained = new Set<number>();
  taps.forEach((t, k) => {
    for (const ev of g.tap(t).concat(g.elapse(C.pressure.pace))) {
      if (ev.type === 'exit' && ev.chain) chained.add(ev.unit);
      if (ev.type === 'bump') {
        hits[ev.unit]++;
        if (ev.hit >= 0) hits[ev.hit]++;
      }
    }
    g.units.forEach((u, i) => {
      if (u.gone && out[i] < 0) out[i] = k + 1;
    });
  });
  return { hits, out, chained };
}

/**
 * pieces a tempting wrong bump would touch while the plan still needs a bump of theirs: a bomb there makes that bump a
 * choice of whose bump is spent
 */
export function lures(l: Layout, taps: number[]): number[] {
  const g = Game.from(l);
  // bumps the plan still makes and takes, per piece, after each tap
  const total = trace(l, taps).hits;
  const done = l.units.map(() => 0);
  const out = new Set<number>();
  for (const t of taps) {
    if (!g.canExit(t)) {
      const before = new Set(exits(g));
      for (const i of stirring(g)) {
        if (i === t) continue;
        const h = g.reach(i).hit;
        const both = h >= 0 ? [i, h] : [i];
        const need = both.filter((j) => total[j] - done[j] > 0);
        if (!need.length) continue;
        const c = g.clone();
        c.tap(i);
        if (c.status === 'won' || exits(c).some((k) => !before.has(k))) for (const j of need) out.add(j);
      }
    }
    for (const ev of g.tap(t).concat(g.elapse(C.pressure.pace))) {
      if (ev.type !== 'bump') continue;
      done[ev.unit]++;
      if (ev.hit >= 0) done[ev.hit]++;
    }
  }
  return Array.from(out);
}

export const BACK: Record<string, string> = { up: 'down', down: 'up', left: 'right', right: 'left' };

export const deepIn = (l: Layout, i: number, dig: number): boolean => aimedTaps(l, i) >= dig && !onRim(l, l.units[i].x, l.units[i].y, l.units[i].w, l.units[i].h);
