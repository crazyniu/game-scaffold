/** A short stable name for a text (FNV-1a) */
function fingerprint(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export const faces = ['star', 'shell', 'turtle', 'clown', 'puffer', 'horse', 'crab', 'pearl', 'coral', 'dolphin', 'jelly', 'octopus'] as const;
/** The pictures of the opening levels; the rest join when a level has more kinds (boards/tile/README.md "Difficulty": kinds are the lever of difficulty) */
export const OPENING = 8;
export type Face = (typeof faces)[number];
/** A key tile opens the chained tiles that name it. It never enters the tray. */
export const KEY = 'key';
export type Picture = Face | typeof KEY;
export type LevelKind = 'normal' | 'hard' | 'boss';
export const RULES = 2;
/** Obstacles (boards/tile/GAMEPLAY.md): face-down until uncovered, frozen for `ice` triples, chained until the key `lock` is taken,
 * and blind piles (several tiles on one spot, only the top one shown). */
export interface Tile {
  id: number;
  x: number;
  y: number;
  z: number;
  face: Picture;
  back?: true;
  ice?: number;
  lock?: number;
  pile?: true;
}
export interface TileLevel {
  rules: typeof RULES;
  id: number;
  layout: string;
  kind: LevelKind;
  set: 'reef';
  seed: number;
  tiles: Tile[];
  ref: number[];
}

/** What the solver measured on a level's deal (solve.ts `pressure`), stored with the board's hash */
export interface Measured {
  picks: number;
  tight: number;
  forced: number;
  hash: string;
}
export interface Plan {
  id: number;
  kinds: number;
  /** Index into `TileConfig.tiers`: how hard the level is meant to be (boards/tile/README.md "Difficulty") */
  tier: number;
  /** Tight decisions the deal must have, when not the whole band of its tier */
  tight?: [number, number];
  /** The measure of the deal `seed` gives; `./run.sh tile-build pick` writes it, tile-build verify and the tests check it */
  got?: Measured;
  kind: LevelKind;
  seed: number;
  layout: string;
  /** Layer rows, in half-cell coordinates. Letters pin specific pictures, dots use the seeded deal, k is a key. */
  rows: [number, number, number, string][];
  /** Blind piles: [x, y, height] stacks tiles on one spot from z 0 up. */
  piles?: [number, number, number][];
  /** Frozen tiles: [count, most layers]. */
  ice?: [number, number];
  /** Keys hidden in the board (plus any k in the rows). */
  keys?: number;
  /** Tiles chained to each key. */
  locks?: number;
  /** Share of the tiles covered at the start that are face-down. */
  back?: number;
}
export interface TileConfig {
  total: number;
  /** Difficulty tiers, easiest first: the tight decisions (solve.ts) a level of the tier has (boards/tile/README.md "Difficulty") */
  tiers: { name: string; tight: [number, number] }[];
  fixed: Pick<Plan, 'id' | 'layout' | 'tier' | 'kind'>[];
  probe: { games: number; slip: number; tapSeconds: number };
  /** Levels after `to` are mirrored copies of `from`..`to` (owner 2026-12-18); `from` leaves the easy levels out. */
  copies?: { from: number; to: number };
  /** First level of each obstacle, where its lesson shows. */
  intro?: Record<string, number>;
}

export function levelFileName(id: number): string {
  return 'level_' + String(id).padStart(4, '0');
}

export interface CopyPlan {
  source: number;
  flipX: boolean;
  flipY: boolean;
  /** Each picture moves this many places along `faces`. */
  turn: number;
}
const FLIPS: [boolean, boolean][] = [
  [true, false],
  [false, true],
  [true, true],
];
/** Level id -> the designed level it repeats, or null for a designed level. */
export function copyPlan(cfg: Pick<TileConfig, 'copies'>, id: number): CopyPlan | null {
  const c = cfg.copies;
  if (!c || id <= c.to) return null;
  const span = c.to - c.from + 1;
  const n = id - c.to - 1;
  const round = Math.floor(n / span);
  const [flipX, flipY] = FLIPS[round % FLIPS.length];
  return { source: c.from + (n % span), flipX, flipY, turn: 1 + (round % (faces.length - 1)) };
}
/** Same ids, same blockers (the cover rule is symmetric), so the reference route still wins. */
export function copyLevel(src: TileLevel, id: number, plan: CopyPlan): TileLevel {
  const maxX = Math.max(...src.tiles.map((t) => t.x));
  const maxY = Math.max(...src.tiles.map((t) => t.y));
  const turn = (f: Picture): Picture => (f === KEY ? f : faces[(faces.indexOf(f) + plan.turn) % faces.length]);
  return {
    ...src,
    id,
    tiles: src.tiles.map((t) => ({
      ...t,
      x: plan.flipX ? maxX - t.x : t.x,
      y: plan.flipY ? maxY - t.y : t.y,
      face: turn(t.face),
    })),
    ref: src.ref.slice(),
  };
}
export function kindOf(cfg: Pick<TileConfig, 'fixed' | 'copies'>, id: number): LevelKind {
  const from = copyPlan(cfg, id)?.source ?? id;
  return cfg.fixed.find((p) => p.id === from)?.kind ?? 'normal';
}

export interface Board {
  level: TileLevel;
  hash: string;
  above: number[][];
  below: number[][];
  order: number[];
  /** Chained tiles of each key id. */
  chains: number[][];
}

export const touches = (a: Tile, b: Tile): boolean => Math.abs(a.x - b.x) < 2 && Math.abs(a.y - b.y) < 2;
const natural = (v: number): boolean => Number.isSafeInteger(v) && v >= 0;

/** Use dense stable ids so all derived state is indexed without a lookup table. */
export function compile(level: TileLevel): Board {
  if (
    !level ||
    level.rules !== RULES ||
    !natural(level.id) ||
    !level.id ||
    !natural(level.seed) ||
    typeof level.layout !== 'string' ||
    !level.layout ||
    level.set !== 'reef' ||
    !['normal', 'hard', 'boss'].includes(level.kind) ||
    'cells' in level ||
    'orders' in level ||
    !Array.isArray(level.tiles) ||
    !level.tiles.length ||
    level.tiles.length > 512
  )
    throw Error('Invalid tile board');
  const tiles = level.tiles;
  const above = tiles.map((): number[] => []);
  const below = tiles.map((): number[] => []);
  const chains = tiles.map((): number[] => []);
  const counts = new Map<Face, number>();
  tiles.forEach((t, id) => {
    const key = t.face === KEY;
    if (
      id !== t.id ||
      !natural(t.x) ||
      !natural(t.y) ||
      !natural(t.z) ||
      !(key || faces.includes(t.face as Face)) ||
      (t.back !== undefined && t.back !== true) ||
      (t.pile !== undefined && t.pile !== true) ||
      (t.ice !== undefined && !(Number.isSafeInteger(t.ice) && t.ice >= 1 && t.ice <= 3)) ||
      (t.lock !== undefined && tiles[t.lock]?.face !== KEY) ||
      (key && (t.back || t.ice || t.lock !== undefined))
    )
      throw Error('Invalid tile ' + id);
    if (t.lock !== undefined) chains[t.lock].push(id);
    if (!key) counts.set(t.face as Face, (counts.get(t.face as Face) ?? 0) + 1);
    for (const u of tiles) {
      if (t === u || !touches(t, u)) continue;
      if (t.z === u.z) throw Error('Overlapping neighbours ' + id + ' and ' + u.id);
      if (t.z > u.z) {
        above[u.id].push(id);
        below[id].push(u.id);
      }
    }
  });
  counts.forEach((n) => {
    if (n % 3) throw Error('Unmatched face');
  });
  tiles.forEach((t, id) => {
    if (t.face === KEY && !chains[id].length) throw Error('Key without a lock ' + id);
  });
  const order = tiles.map((t) => t.id).sort((a, b) => tiles[a].z - tiles[b].z || tiles[a].y - tiles[b].y || a - b);
  const hash = fingerprint(
    JSON.stringify([
      level.rules,
      level.id,
      level.seed,
      level.layout,
      level.kind,
      level.set,
      tiles.map((t) => [t.id, t.x, t.y, t.z, t.face, t.back ? 1 : 0, t.ice ?? 0, t.lock ?? -1, t.pile ? 1 : 0]),
    ]),
  );
  return { level, hash, above, below, order, chains };
}
