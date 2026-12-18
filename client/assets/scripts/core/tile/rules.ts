import type { Board, Face, Picture, TileLevel } from './level';
import { compile, KEY } from './level';
import { Rng } from '../rng/rng';

export const SEATS = 7;
export type Tool = 'undo' | 'magnet' | 'shuffle';
export type Action = number | Tool | 'continue' | 'expand';
export type Status = 'playing' | 'won' | 'tray_full';
export interface Position {
  faces: Picture[];
  /** Triples each frozen tile still waits for. */
  ice: number[];
  live: boolean[];
  blockers: number[];
  pending: number[];
  tray: number[];
  triples: number[][];
  status: Status;
  rng: number;
  continued: boolean;
  extra?: true;
}
export interface State extends Position {
  undo: Position | null;
}
export type Event =
  | { kind: 'take'; id: number; slots: number[] }
  | { kind: 'expose' | 'triple' | 'return' | 'shuffle' | 'magnet' | 'undo' | 'crack'; ids: number[] }
  /** A key was taken: its chained tiles open. */
  | { kind: 'key'; id: number; ids: number[] }
  | { kind: 'expand' }
  | { kind: 'won' | 'tray_full' | 'warn' };
export interface Change {
  state: State;
  events: Event[];
}

export function start(b: Board): State {
  return {
    faces: b.level.tiles.map((t) => t.face),
    ice: b.level.tiles.map((t) => t.ice ?? 0),
    live: b.order.map(() => true),
    blockers: b.above.map((a) => a.length),
    pending: [],
    tray: [],
    triples: [],
    status: 'playing',
    rng: b.level.seed,
    continued: false,
    undo: null,
  };
}
export const capacity = (s: Position): number => SEATS + (s.extra ? 1 : 0);
/** Nothing lies on it: face-down tiles turn over, the picture shows at full colour. */
export const uncovered = (s: Position, id: number): boolean => s.live[id] && s.blockers[id] === 0;
export const chained = (b: Board, s: Position, id: number): boolean => {
  const key = b.level.tiles[id].lock;
  return key !== undefined && s.live[key];
};
/** Can be tapped: uncovered, thawed and not chained. */
export const free = (b: Board, s: Position, id: number): boolean =>
  uncovered(s, id) && !s.ice[id] && !chained(b, s, id);
export const openIds = (b: Board, s: Position): number[] => b.order.filter((id) => free(b, s, id));
export const isKey = (s: Position, id: number): boolean => s.faces[id] === KEY;
function copy(s: Position): State {
  return {
    ...s,
    faces: s.faces.slice(),
    ice: s.ice.slice(),
    live: s.live.slice(),
    blockers: s.blockers.slice(),
    pending: s.pending.slice(),
    tray: s.tray.slice(),
    triples: s.triples.slice(),
    undo: null,
  };
}
function group(s: Position, id: number): void {
  let at = s.tray.length;
  for (let i = at - 1; i >= 0; --i) {
    if (s.faces[s.tray[i]] === s.faces[id]) {
      at = i + 1;
      break;
    }
  }
  s.tray.splice(at, 0, id);
}
function remove(b: Board, s: Position, id: number, events: Event[]): void {
  s.live[id] = false;
  const ids: number[] = [];
  for (const lower of b.below[id]) if (--s.blockers[lower] === 0 && s.live[lower]) ids.push(lower);
  if (isKey(s, id)) {
    events.push({ kind: 'key', id, ids: b.chains[id].filter((i) => s.live[i]) });
  } else {
    s.pending.push(id);
    group(s, id);
    events.push({ kind: 'take', id, slots: s.tray.slice() });
  }
  if (ids.length) events.push({ kind: 'expose', ids });
}
function crack(s: Position, events: Event[]): boolean {
  const ids = s.live.flatMap((live, i) => (live && s.ice[i] ? [i] : []));
  for (const i of ids) s.ice[i]--;
  if (ids.length) events.push({ kind: 'crack', ids });
  return ids.length > 0;
}
/** Each triple cracks one layer off every frozen tile. When nothing can be tapped, the ice thaws a layer
 * at a time until something can, so a board never stalls. */
function settle(b: Board, s: Position, id: number, events: Event[]): void {
  const ids = s.tray.filter((i) => s.faces[i] === s.faces[id]);
  if (ids.length === 3) {
    s.pending = s.pending.filter((i) => !ids.includes(i));
    s.tray = s.tray.filter((i) => !ids.includes(i));
    s.triples.push(ids);
    events.push({ kind: 'triple', ids });
    crack(s, events);
  }
  if (!s.tray.length && !s.live.some(Boolean)) s.status = 'won';
  else if (s.tray.length === capacity(s)) s.status = 'tray_full';
  if (s.status !== 'playing') events.push({ kind: s.status });
  else while (s.live.some(Boolean) && !openIds(b, s).length && crack(s, events));
}

/** A route must consume each remaining piece on the exact same reducer as touch input. */
export function wins(b: Board, s: State, route: readonly number[]): boolean {
  let cur = s;
  if (!Array.isArray(route) || route.length !== s.live.filter(Boolean).length) return false;
  for (const id of route) {
    if (!Number.isSafeInteger(id)) return false;
    const next = act(b, cur, id);
    if (!next) return false;
    cur = next.state;
  }
  return cur.status === 'won';
}
export function verify(level: TileLevel): Board {
  const b = compile(level);
  if (!wins(b, start(b), level.ref)) throw Error('Invalid reference for level ' + level.id);
  return b;
}

function magnet(b: Board, s: State): number[] {
  const count = (i: number) => s.pending.filter((j) => s.faces[i] === s.faces[j]).length;
  const first = s.pending.find((i) => count(i) === 2) ?? s.pending[0];
  if (first === undefined) return [];
  const stuck = (i: number) => (s.ice[i] || chained(b, s, i) ? 1 : 0);
  const ids = b.order
    .filter((i) => s.live[i] && s.faces[i] === s.faces[first])
    .sort(
      (a, c) =>
        stuck(a) - stuck(c) || s.blockers[a] - s.blockers[c] || b.level.tiles[c].z - b.level.tiles[a].z || a - c,
    );
  const need = 3 - count(first);
  return ids.length >= need ? ids.slice(0, need) : [];
}

/** Construct a topological order, finish carried pairs/singles first and deal the rest in groups.
 * A tray of all singles with only one place free cannot be rescued by changing the board alone. */
function permute(b: Board, s: State, events: Event[]): boolean {
  const rng = new Rng(s.rng);
  const live = b.order.filter((i) => s.live[i] && !isKey(s, i));
  const carried = Array.from(new Set(s.tray.map((i) => s.faces[i] as Face)));
  const need = (face: Face) => 3 - s.tray.filter((i) => s.faces[i] === face).length;
  carried.sort((a, c) => need(a) - need(c));
  if (s.tray.length === capacity(s) - 1 && carried.length === s.tray.length) return false;
  const groups: Face[] = [];
  const kinds = Array.from(new Set(live.map((i) => s.faces[i] as Face)));
  for (const face of kinds) {
    const count = live.filter((i) => s.faces[i] === face).length - (carried.includes(face) ? need(face) : 0);
    if (count < 0 || count % 3) return false;
    for (let k = 0; k < count; k += 3) groups.push(face);
  }
  for (let attempt = 0; attempt < 8; attempt++) {
    const tmp = copy(s);
    const route: number[] = [];
    rng.shuffle(groups);
    const deal = carried.flatMap((f) => Array<Picture>(need(f)).fill(f)).concat(groups.flatMap((f) => [f, f, f]));
    const next = copy(s);
    // Walk the board as play would: keys are taken when they open, each completed group cracks the ice.
    const take = (id: number) => {
      route.push(id);
      tmp.live[id] = false;
      for (const lower of b.below[id]) --tmp.blockers[lower];
    };
    const open = () => {
      for (let k = openIds(b, tmp).find((i) => isKey(tmp, i)); k !== undefined; k = openIds(b, tmp).find((i) => isKey(tmp, i)))
        take(k);
      let ids = openIds(b, tmp);
      while (!ids.length && crack(tmp, [])) ids = openIds(b, tmp);
      return ids;
    };
    let made = 0;
    const ends = new Set<number>();
    carried.forEach((f) => ends.add((made += need(f))));
    for (let k = made + 3; k <= deal.length; k += 3) ends.add(k);
    let blocked = false;
    deal.forEach((face, k) => {
      if (blocked) return;
      const ids = open();
      if (!ids.length) {
        blocked = true;
        return;
      }
      const id = rng.pick(ids);
      next.faces[id] = face;
      take(id);
      if (ends.has(k + 1)) crack(tmp, []);
    });
    if (blocked) continue;
    open();
    const changed = live.filter((i) => next.faces[i] !== s.faces[i]);
    if (changed.length && wins(b, next, route)) {
      s.faces = next.faces;
      s.rng = rng.nextU32();
      events.push({ kind: 'shuffle', ids: changed });
      return true;
    }
  }
  return false;
}

/** Try preserving all pictures first. A failed bounded proof falls back to a verified deal. */
function recover(b: Board, s: State, events: Event[]): boolean {
  if (s.status !== 'tray_full' || s.continued) return false;
  const ids = s.pending.splice(-3);
  for (const id of ids) s.live[id] = true;
  s.blockers = b.above.map((upper) => upper.filter((i) => s.live[i]).length);
  s.tray = [];
  for (const id of s.pending) group(s, id);
  s.continued = true;
  s.status = 'playing';
  events.push({ kind: 'return', ids });
  if (
    wins(
      b,
      s,
      b.level.ref.filter((i) => s.live[i]),
    )
  )
    return true;
  let budget = 250;
  function solve(pos: State): boolean {
    if (pos.status === 'won') return true;
    if (pos.status !== 'playing' || --budget < 0) return false;
    const weight = (i: number) => pos.tray.filter((j) => pos.faces[i] === pos.faces[j]).length;
    for (const i of openIds(b, pos).sort((a, c) => weight(c) - weight(a))) {
      if (budget <= 0) break;
      if (solve(act(b, pos, i)!.state)) return true;
    }
    return false;
  }
  return solve(s) || permute(b, s, events);
}

/** Invalid moves return null and leave the previous snapshot, RNG and wallet untouched. */
export function act(b: Board, before: State, action: Action): Change | null {
  const events: Event[] = [];
  if (action === 'continue') {
    const state = copy(before);
    return recover(b, state, events) ? { state, events } : null;
  }
  if (before.status !== 'playing') return null;
  if (action === 'expand') {
    if (before.extra) return null;
    const state = copy(before);
    state.extra = true;
    state.undo = before.undo ? { ...before.undo, extra: true } : null;
    return { state, events: [{ kind: 'expand' }] };
  }
  if (action === 'undo') {
    if (!before.undo) return null;
    const state = copy(before.undo);
    events.push({ kind: 'undo', ids: b.order.filter((i) => state.live[i] && !before.live[i]) });
    return { state, events };
  }
  const state = copy(before);
  if (action === 'shuffle') return permute(b, state, events) ? { state, events } : null;
  if (action === 'magnet') {
    const ids = magnet(b, state);
    if (!ids.length) return null;
    events.push({ kind: 'magnet', ids });
    for (const id of ids) remove(b, state, id, events);
    settle(b, state, ids[0], events);
  } else {
    if (!Number.isInteger(action) || !free(b, state, action)) return null;
    const { undo: _previous, ...snapshot } = before;
    state.undo = snapshot;
    remove(b, state, action, events);
    settle(b, state, action, events);
    if (state.tray.length === capacity(state) - 1 && before.tray.length < capacity(before) - 1)
      events.push({ kind: 'warn' });
  }
  return { state, events };
}
