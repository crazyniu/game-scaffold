// ./run.sh level-sight <shelf|tile> <levels> [--deals=N --params='{"depth":3}' --key=4 --guess=1 --seconds=60]: can the player SEE the right choice where a level is narrow? (docs/11 "Key moments")
// The rulers of the shelf and the tile board (solve.ts) know every hidden item. A decision they call tight is only worth something when the
// screen tells the right choice from the wrong one; otherwise it is a guess, and a guess is not difficulty. For every tight decision on
// the reference route this prints: how often a random choice wins, how often the choice that LOOKS best wins (best = what can be planned
// with the items on show), how many wrong choices show at once (nothing more can be finished after them), and what was hidden.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as shelf from '../../assets/scripts/core/shelf/rules';
import { build, paramsFor } from '../../assets/scripts/core/shelf/level';
import { NONE, type ShelfLevel, type ShelfLevelsConfig, type ShelfRules } from '../../assets/scripts/core/shelf/types';
import { routeAt as shelfRoute } from '../../assets/scripts/core/shelf/solve';
import * as tile from '../../assets/scripts/core/tile/rules';
import { generate } from '../../assets/scripts/core/tile/generate';
import { compile, type Board, type Plan, type TileLevel } from '../../assets/scripts/core/tile/level';
import { routeAt as tileRoute } from '../../assets/scripts/core/tile/solve';

const ROOT = join(__dirname, '../../..');
const BUDGET = 3000;

/** One tight decision */
interface Tight {
  step: number;
  options: number;
  wins: number;
  /** Share of the choices a hasty player takes (first glance, one step) that win */
  glance: number;
  /** Share of the best-looking choices (planned with everything on show) that win */
  sight: number;
  /** Wrong choices after which not one more order / triple can be finished, out of all wrong ones that were settled */
  atOnce: number;
  wrong: number;
  /** Hidden items among those still on the board, 0..1 */
  hidden: number;
}

const mean = (a: number[]): number => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

/* ---------- shelf ---------- */

function settleShelf(s: shelf.GameState): void {
  for (;;) {
    if (s.status !== shelf.Status.Playing) return;
    const cell = shelf.wanted(s)[0];
    if (cell === undefined) return;
    shelf.tap(s, cell);
  }
}

interface Ask {
  memo: Map<string, number>;
  left: number;
}

/** Most orders that can still be finished from here with everything known; Infinity = the level can be won, NaN = not settled */
function shelfFar(from: shelf.GameState, ask: Ask): number {
  const s = from.clone();
  settleShelf(s);
  if (s.status === shelf.Status.Won) return Infinity;
  if (s.status !== shelf.Status.Playing) return s.done;
  const k = shelf.key(s);
  const known = ask.memo.get(k);
  if (known !== undefined) return known;
  if (--ask.left < 0) return NaN;
  let far = s.done;
  let open = false;
  const score = (i: number): number =>
    (shelf.boxFor(s, shelf.behind(s, i)) !== NONE ? 4 : 0) + (s.tray.includes(s.stacks[i][0]) ? 2 : 0) - s.stacks[i].length * 0.1;
  for (const cell of shelf.tappable(s).filter((i) => i !== s.rocket).sort((a, b) => score(b) - score(a))) {
    const n = s.clone();
    shelf.tap(n, cell);
    const r = shelfFar(n, ask);
    if (r === Infinity) {
      ask.memo.set(k, r);
      return r;
    }
    if (Number.isNaN(r)) open = true;
    else far = Math.max(far, r);
  }
  if (open) return NaN;
  ask.memo.set(k, far);
  return far;
}

/** What can be planned with the items on show (front, glimpse, the orders and the tray): 10 per order finished, minus the seats used at the end */
function shelfLook(from: shelf.GameState): number {
  const show = from.stacks.map((st, i) => {
    if (from.cover[i]) return [];
    const b = shelf.behind(from, i);
    return st.length === 0 ? [] : b === NONE ? [st[0]] : [st[0], b];
  });
  const walk = (stacks: number[][], boxes: shelf.Box[], tray: number): number => {
    const b = boxes.map((x) => ({ ...x }));
    const st = stacks.map((x) => x.slice());
    let done = 0;
    for (let again = true; again; ) {
      again = false;
      for (const c of st) {
        const at = c.length ? b.findIndex((x) => x.kind === c[0] && x.have < from.need) : -1;
        if (at < 0) continue;
        c.shift();
        again = true;
        if (++b[at].have === from.need) done++;
      }
    }
    let best = done * 10 - tray;
    if (tray >= from.traySize - 1) return best;
    const seen = new Set<string>();
    for (let i = 0; i < st.length; i++) {
      const c = st[i];
      if (c.length < 2 || !b.some((x) => x.kind === c[1] && x.have < from.need)) continue;
      const mark = c.join(',');
      if (seen.has(mark)) continue;
      seen.add(mark);
      const next = st.map((x, j) => (j === i ? x.slice(1) : x));
      best = Math.max(best, done * 10 + walk(next, b, tray + 1));
    }
    return best;
  };
  return (from.done * 10) + walk(show, from.boxes.filter((x) => x.kind !== NONE), from.tray.length);
}

/** First glance: an item that uncovers a wanted one, else a kind already waiting on the tray */
function shelfGlance(s: shelf.GameState, cell: number): number {
  if (shelf.boxFor(s, shelf.behind(s, cell)) !== NONE) return 2;
  return s.tray.includes(s.stacks[cell][0]) ? 1 : 0;
}

/** Winning share among the options with the highest score */
function top(score: number[], far: number[]): number {
  const max = Math.max(...score);
  const best = far.filter((_, i) => score[i] === max);
  return best.filter((f) => f === Infinity).length / best.length;
}

function shelfTight(lv: ShelfLevel, rules: ShelfRules): { parks: number; tight: Tight[] } | null {
  const route = shelfRoute(lv, rules, rules.tray - 1, 40000);
  if (!route) return null;
  const s = new shelf.GameState(lv, rules);
  const ask: Ask = { memo: new Map(), left: 0 };
  const tight: Tight[] = [];
  let parks = 0;
  route.forEach((cell, step) => {
    if (cell !== s.rocket && shelf.boxFor(s, s.stacks[cell][0]) === NONE) {
      parks++;
      const options = shelf.tappable(s).filter((i) => i !== s.rocket);
      const far = options.map((o) => {
        const n = s.clone();
        shelf.tap(n, o);
        ask.left = BUDGET;
        return o === cell ? Infinity : shelfFar(n, ask);
      });
      const wins = far.filter((f) => f === Infinity).length;
      if (wins * 3 <= options.length) {
        const looks = options.map((o) => {
          const n = s.clone();
          shelf.tap(n, o);
          return shelfLook(n);
        });
        const wrong = far.filter((f) => f !== Infinity && !Number.isNaN(f));
        const left = s.stacks.reduce((n, st) => n + st.length, 0);
        const shown = s.stacks.reduce((n, st, i) => n + (s.cover[i] && !s.frost[i] ? 0 : (st.length ? 1 : 0) + (shelf.behind(s, i) === NONE ? 0 : 1)), 0);
        tight.push({ step, options: options.length, wins, glance: top(options.map((o) => shelfGlance(s, o)), far), sight: top(looks, far), atOnce: wrong.filter((f) => f <= s.done).length, wrong: wrong.length, hidden: 1 - shown / left });
      }
    }
    shelf.tap(s, cell);
  });
  return { parks, tight };
}

/* ---------- tile ---------- */

const held = (s: tile.State, id: number): number => s.tray.filter((i) => s.faces[i] === s.faces[id]).length;
const freeOf = (b: Board, s: tile.State): number | undefined => {
  const open = tile.openIds(b, s);
  return open.find((i) => tile.isKey(s, i)) ?? open.find((i) => held(s, i) === 2);
};
function settleTile(b: Board, from: tile.State): tile.State {
  let s = from;
  for (let id = freeOf(b, s); s.status === 'playing' && id !== undefined; id = freeOf(b, s)) s = tile.act(b, s, id)!.state;
  return s;
}
const tileKey = (s: tile.State): string => s.live.map((l, i) => (l ? s.ice[i] + 1 : 0)).join('');

function tileFar(b: Board, from: tile.State, ask: Ask): number {
  const s = settleTile(b, from);
  if (s.status === 'won') return Infinity;
  if (s.status !== 'playing') return s.triples.length;
  const k = tileKey(s);
  const known = ask.memo.get(k);
  if (known !== undefined) return known;
  if (--ask.left < 0) return NaN;
  const open = tile.openIds(b, s);
  const reach = (i: number): number => open.filter((o) => s.faces[o] === s.faces[i]).length;
  const score = (i: number): number => held(s, i) * 6 + (held(s, i) + reach(i) >= 3 ? 4 : 0) + b.below[i].filter((l) => s.live[l] && s.blockers[l] === 1).length * 0.5;
  let far = s.triples.length;
  let unsettled = false;
  for (const id of open.slice().sort((x, y) => score(y) - score(x))) {
    const r = tileFar(b, tile.act(b, s, id)!.state, ask);
    if (r === Infinity) {
      ask.memo.set(k, r);
      return r;
    }
    if (Number.isNaN(r)) unsettled = true;
    else far = Math.max(far, r);
  }
  if (unsettled) return NaN;
  ask.memo.set(k, far);
  return far;
}

/** Covered face-down tiles and what lies under the top of a pile are not on show */
const unseen = (b: Board, s: tile.State, id: number): boolean => s.live[id] && s.blockers[id] > 0 && !!(b.level.tiles[id].back || b.level.tiles[id].pile);

/** What can be planned with the pictures on show: 10 per triple within `ahead` picks that take a seat, minus the seats used at the end */
function tileLook(b: Board, from: tile.State, ahead = 3): number {
  const walk = (s0: tile.State, left: number): number => {
    let s = s0;
    for (;;) {
      if (s.status !== 'playing') break;
      const id = freeOf(b, s);
      if (id === undefined || (from.blockers[id] > 0 && unseen(b, from, id))) break;
      s = tile.act(b, s, id)!.state;
    }
    if (s.status === 'tray_full') return s.triples.length * 10 - 100;
    let best = s.triples.length * 10 - s.tray.length;
    if (!left || s.status === 'won') return best;
    const seen = new Set<string>();
    for (const id of tile.openIds(b, s)) {
      if (unseen(b, from, id)) continue;
      const same = held(s, id) > 0 || tile.openIds(b, s).filter((o) => s.faces[o] === s.faces[id]).length > 1;
      const frees = b.below[id].filter((l) => s.live[l] && s.blockers[l] === 1);
      if (!same && !frees.length) continue;
      const mark = `${s.faces[id]}|${frees.join('.')}`;
      if (seen.has(mark)) continue;
      seen.add(mark);
      best = Math.max(best, walk(tile.act(b, s, id)!.state, left - 1));
    }
    return best;
  };
  return walk(from, ahead);
}

/** First glance: a picture that waits in the tray, else one with a twin in reach, else any */
function tileGlance(b: Board, s: tile.State, id: number): number {
  if (held(s, id)) return 2;
  return tile.openIds(b, s).filter((o) => s.faces[o] === s.faces[id]).length > 1 ? 1 : 0;
}

function tileTight(lv: TileLevel): { parks: number; tight: Tight[] } | null {
  const b = compile(lv);
  const route = tileRoute(b, tile.SEATS - 1, 60000);
  if (!route) return null;
  let s = tile.start(b);
  const ask: Ask = { memo: new Map(), left: 0 };
  const tight: Tight[] = [];
  let parks = 0;
  route.forEach((id, step) => {
    if (freeOf(b, s) === undefined) {
      parks++;
      const options = tile.openIds(b, s);
      const after = options.map((o) => tile.act(b, s, o)!.state);
      const far = options.map((o, i) => {
        ask.left = BUDGET;
        return o === id ? Infinity : tileFar(b, after[i], ask);
      });
      const wins = far.filter((f) => f === Infinity).length;
      if (wins * 3 <= options.length) {
        const looks = after.map((n) => tileLook(b, n));
        const wrong = far.filter((f) => f !== Infinity && !Number.isNaN(f));
        const live = b.order.filter((i) => s.live[i]);
        tight.push({ step, options: options.length, wins, glance: top(options.map((o) => tileGlance(b, s, o)), far), sight: top(looks, far), atOnce: wrong.filter((f) => f <= s.triples.length).length, wrong: wrong.length, hidden: live.filter((i) => unseen(b, s, i)).length / live.length });
      }
    }
    s = tile.act(b, s, id)!.state;
  });
  return { parks, tight };
}

/* ---------- table ---------- */

const board = process.argv[2] as 'shelf' | 'tile';
const ids = (process.argv[3] ?? '').split(',').flatMap((p) => {
  const [a, b] = p.split('-').map(Number);
  return Array.from({ length: (b || a) - a + 1 }, (_, i) => a + i);
});
const opt = (k: string): string | undefined => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const deals = Number(opt('deals') ?? 0);
const skip = Number(opt('skip') ?? 0);
const change = JSON.parse(opt('params') ?? '{}') as object;
const until = Date.now() + Number(opt('seconds') ?? 1e6) * 1000;
const dir = join(ROOT, 'boards', board);
const json = <T>(file: string): T => JSON.parse(readFileSync(join(dir, file), 'utf8')) as T;
const shelfCfg = board === 'shelf' ? json<ShelfLevelsConfig>('curriculum.json') : null;
const tilePlans = board === 'tile' ? json<Plan[]>('plans.json') : null;
const pct = (x: number): string => `${Math.round(x * 100)}`.padStart(3);
const cell = (x: number | string, w: number): string => String(x).padStart(w);

/** key moment: the first glance mostly loses, the look at the whole screen mostly wins; guess: even the best look mostly loses */
const isKey = (x: Tight): boolean => x.glance <= 0.5 && x.sight > 0.5;
const isGuess = (x: Tight): boolean => x.sight <= 1 / 3;
const read = (lv: unknown): { parks: number; tight: Tight[] } | null => (shelfCfg ? shelfTight(lv as ShelfLevel, shelfCfg.rules) : tileTight(lv as TileLevel));

function line(name: string, lv: unknown): Tight[] | null {
  const at = Date.now();
  const r = read(lv);
  if (!r) {
    console.log(`${cell(name, 9)}  no route found (${((Date.now() - at) / 1000).toFixed(0)} s)`);
    return null;
  }
  const t = r.tight;
  const wrong = t.reduce((n, x) => n + x.wrong, 0);
  console.log(
    `${cell(name, 9)} ${cell(r.parks, 9)} ${cell(t.length, 5)} ${cell(t.filter(isKey).length, 3)} ${cell(t.filter(isGuess).length, 5)} | ${pct(mean(t.map((x) => x.wins / x.options)))} ${pct(mean(t.map((x) => x.glance)))} ${pct(mean(t.map((x) => x.sight)))} | ${pct(wrong ? t.reduce((n, x) => n + x.atOnce, 0) / wrong : 0)} | ${pct(mean(t.map((x) => x.hidden)))}   (${((Date.now() - at) / 1000).toFixed(0)} s)`,
  );
  return t;
}

console.log('    level decisions tight key guess | in the tight ones a win in % for: any choice, first glance, best look | wrong ones that show at once % | hidden %');
for (const id of ids) {
  if (!deals) {
    if (existsSync(join(dir, 'levels', `level_${String(id).padStart(4, '0')}.json`))) line(String(id), json(`levels/level_${String(id).padStart(4, '0')}.json`));
    continue;
  }
  // other deals of the level's board: how many of them hold key moments, and how long one takes to find
  const at = Date.now();
  let made = 0;
  let good = 0;
  for (let n = skip; n < skip + deals && Date.now() < until; n++) {
    const seed = id * 100003 + n;
    let lv: unknown = null;
    if (shelfCfg) lv = build({ ...paramsFor(shelfCfg, id), ...change, seed: undefined, pass: undefined }, shelfCfg.rules, seed)?.level ?? null;
    else
      try {
        lv = generate({ ...tilePlans!.find((p) => p.id === id)!, ...change, seed, got: undefined } as Plan);
      } catch {
        // this seed deals nothing that can be played
      }
    const t = lv ? line(`${id}/${n}`, lv) : null;
    if (!t) continue;
    made++;
    if (t.filter(isKey).length >= Number(opt('key') ?? 4) && t.filter(isGuess).length <= Number(opt('guess') ?? 1)) good++;
  }
  console.log(`level ${id}: ${good} of ${made} deals have at least ${opt('key') ?? 4} key moments and at most ${opt('guess') ?? 1} guess, ${((Date.now() - at) / 1000).toFixed(0)} s`);
}
