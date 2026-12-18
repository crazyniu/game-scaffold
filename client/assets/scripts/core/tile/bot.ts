import type { Rng } from '../rng/rng';
import type { Board, Picture } from './level';
import { act, isKey, openIds, start, type State } from './rules';

/** The player sees uncovered faces, tray faces and which tiles a pick will release. */
export function botMove(b: Board, s: State, rng: Rng, slip = 0): number {
  const choices = openIds(b, s);
  if (rng.randf() < slip) return rng.pick(choices);
  // A key costs no seat and opens chains: always worth taking.
  const key = choices.find((i) => isKey(s, i));
  if (key !== undefined) return key;
  const visible = new Map<Picture, number>();
  for (const i of choices) visible.set(s.faces[i], (visible.get(s.faces[i]) ?? 0) + 1);
  let best = -1,
    move = -1;
  for (const id of choices) {
    const n = s.tray.filter((i) => s.faces[id] === s.faces[i]).length;
    const group = visible.get(s.faces[id])! + n;
    const releases = b.below[id].filter((i) => s.live[i] && s.blockers[i] === 1).length;
    const score = (n === 2 ? 100 : group >= 3 ? 50 : 0) + n * 14 + (group >= 2 ? 6 : 0) + releases + rng.randf();
    if (score > best) {
      best = score;
      move = id;
    }
  }
  return move;
}
export function play(b: Board, rng: Rng, slip: number, checkRecovery = true) {
  let s = start(b);
  const route: number[] = [];
  let peak = 0;
  while (s.status === 'playing') {
    const id = botMove(b, s, rng, slip);
    route.push(id);
    s = act(b, s, id)!.state;
    peak = Math.max(peak, s.tray.length);
  }
  return {
    won: s.status === 'won',
    route,
    peak,
    canContinue: checkRecovery && s.status === 'tray_full' && !!act(b, s, 'continue'),
  };
}
