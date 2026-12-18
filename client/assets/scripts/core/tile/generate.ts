import { Rng } from '../rng/rng';
import { compile, faces, KEY, OPENING, RULES, touches, type TileLevel, type Plan, type Tile, type Face } from './level';
import { SEATS, openIds, start, verify } from './rules';
import { routeAt } from './solve';

/** Positions the solver may search to prove one deal */
const PROOF = 20000;

/** Preserve art-directed surface rows and fill the hidden layer with seeded, balanced triples. */
export function generate(plan: Plan): TileLevel {
  const rng = new Rng(plan.seed);
  let tiles: Tile[] = [];
  const wild = new Set<Tile>();
  const deal: Face[] = [];
  const obs = new Rng((plan.seed ^ 0x5bd1e995) >>> 0);
  for (const [z, y, x, row] of plan.rows) {
    Array.from(row).forEach((symbol, i) => {
      if (symbol === ' ') return;
      const id = tiles.length;
      if (symbol === 'k') {
        tiles.push({ id, x: x + 2 * i, y, z, face: KEY });
        return;
      }
      const face = symbol === '.' ? 'star' : faces['abcdefgh'.indexOf(symbol)];
      if (!face) throw Error('Unknown symbol ' + symbol);
      tiles.push({ id, x: x + 2 * i, y, z, face });
      if (symbol === '.') wild.add(tiles[id]);
    });
  }
  for (const [x, y, height] of plan.piles ?? [])
    for (let z = 0; z < height; z++) {
      tiles.push({ id: tiles.length, x, y, z, face: 'star', pile: true });
      wild.add(tiles[tiles.length - 1]);
    }
  if (plan.keys) tiles = hideKeys(plan.keys, tiles, wild, obs);
  const blank = tiles.flatMap((t, id) => (wild.has(t) ? [id] : []));
  const pictures = tiles.filter((t) => t.face !== KEY);
  if (pictures.length % 3) throw Error('Invalid tile count ' + pictures.length);
  for (const face of faces) {
    const n = pictures.filter((t) => t.face === face && !blank.includes(t.id)).length;
    for (let j = n; j % 3; j++) deal.push(face);
  }
  if (deal.length > blank.length) throw Error('Too few wildcards to complete groups');
  // The first eight pictures are the opening set: a level with up to eight kinds draws from them only (and deals as it
  // always did); the later pictures join, in a seeded order, when a level asks for more kinds.
  const pool: Face[] = faces.slice(0, OPENING);
  rng.shuffle(pool);
  if (plan.kinds > OPENING) {
    const more: Face[] = faces.slice(OPENING);
    rng.shuffle(more);
    pool.push(...more);
  }
  if (plan.kinds > pool.length) throw Error('Too many kinds for ' + plan.layout);
  pool.length = plan.kinds;
  for (let i = 0; deal.length < blank.length; i++) {
    const face = pool[i % pool.length];
    deal.push(face, face, face);
  }
  place(plan, tiles, obs);
  const { id, seed, layout, kind } = plan;
  const level: TileLevel = { id, seed, layout, kind, set: 'reef', rules: RULES, tiles, ref: [] };
  for (let attempt = 0; attempt < 64; attempt++) {
    rng.shuffle(deal);
    blank.forEach((tile, i) => {
      tiles[tile].face = deal[i];
    });
    const board = compile(level);
    if (openIds(board, start(board)).length < 2) throw Error('Too few open tiles at the start of ' + layout);
    // The reference is a planning player's route (solve.ts), not a greedy robot's: a deal only a plan can win is kept.
    const route = routeAt(board, SEATS - 1, PROOF);
    if (!route) continue;
    level.ref = route;
    verify(level);
    return level;
  }
  throw Error('No verified deal for ' + layout);
}

const coverOf = (tiles: Tile[]) => tiles.map((t) => tiles.filter((u) => u.z > t.z && touches(t, u)).map((u) => u.id));
/** Keys hide one or two layers down, so they have to be dug out. Spare top tiles go so the pictures stay in triples. */
function hideKeys(n: number, tiles: Tile[], wild: Set<Tile>, rng: Rng): Tile[] {
  const above = coverOf(tiles);
  const spots = tiles.filter((t) => wild.has(t) && !t.pile && above[t.id].length >= 1 && above[t.id].length <= 2);
  rng.shuffle(spots);
  if (spots.length < n) throw Error('No room for keys');
  for (const t of spots.slice(0, n)) {
    t.face = KEY;
    wild.delete(t);
  }
  const spare = tiles.filter((t) => wild.has(t) && !t.pile && !above[t.id].length);
  rng.shuffle(spare);
  const drop = new Set(spare.slice(0, (3 - (n % 3)) % 3));
  const kept = tiles.filter((t) => !drop.has(t));
  kept.forEach((t, id) => (t.id = id));
  return kept;
}

/** Obstacles come from their own seeded stream, so a plan without them deals exactly as before. */
function place(plan: Plan, tiles: Tile[], rng: Rng): void {
  const above = coverOf(tiles);
  const open = (t: Tile) => !above[t.id].length;
  const plain = (t: Tile) => t.face !== KEY && !t.pile && !t.ice && t.lock === undefined;
  const mixed = (list: Tile[]) => {
    rng.shuffle(list);
    return list;
  };
  // Piles show only their top tile.
  for (const t of tiles) if (t.pile && tiles.some((u) => u.pile && u.x === t.x && u.y === t.y && u.z > t.z)) t.back = true;
  if (plan.ice) {
    const [count, layers] = plan.ice;
    const seen = mixed(tiles.filter((t) => plain(t) && open(t)));
    // Leave at least half of the opening choices thawed.
    const picks = seen.slice(0, Math.min(count, Math.floor(seen.length / 2)));
    picks.push(...mixed(tiles.filter((t) => plain(t) && !open(t))).slice(0, count - picks.length));
    for (const t of picks) t.ice = rng.rangeI(1, layers);
  }
  for (const key of tiles.filter((t) => t.face === KEY)) {
    // Never chain a tile that lies over its own key.
    const over = new Set<number>();
    const climb = (id: number) =>
      above[id].forEach((u) => {
        if (over.has(u)) return;
        over.add(u);
        climb(u);
      });
    climb(key.id);
    const fit = (t: Tile) => plain(t) && !over.has(t.id);
    const picks = mixed(tiles.filter((t) => fit(t) && open(t))).concat(mixed(tiles.filter((t) => fit(t) && !open(t))));
    for (const t of picks.slice(0, plan.locks ?? 1)) t.lock = key.id;
  }
  if (plan.back) {
    const hidden = mixed(tiles.filter((t) => plain(t) && !open(t)));
    for (const t of hidden.slice(0, Math.round(plan.back * hidden.length))) t.back = true;
  }
}
