// Level path ("pasture path", from Animal Out, owner 2026-12-12: the scaffold's level select is Animal Out's): a sandy road winds
// up the lawn, one stop per level; every `every` levels is a block with its own season (lawn / road colours, props), roadside
// scenery and lawn decor are scattered per block with a block-seeded Rng, so a level always sits in the same place.
// Page: pages/levels.ts. Numbers: home.json `map`. Pure logic.
import { Rng } from '../rng/rng';

export type Rgb = [number, number, number];

export interface MapConfig {
  /** Height between two stops (design units) */
  step: number;
  /** How far the road swings left / right, radians per stop, starting phase */
  swing: number;
  wave: number;
  phase: number;
  /** Levels per block (one season each) */
  every: number;
  /** Season of each block in turn (lawn art, colours and props per season: summer, autumn, winter, spring) */
  seasons: string[];
  /** Stops shown past the next level (rounded up to the end of that block) */
  ahead: number;
  /** Per block: roadside props, smaller lawn decor, light / dark patches, grass tufts, flower patches */
  props: number;
  decor: number;
  patches: number;
  tufts: number;
  blooms: number;
  /** Lawn and road colour per season; tint of the dark layer of the grass texture */
  ground: Record<string, Rgb>;
  road: Record<string, Rgb>;
  shade: Record<string, Rgb>;
}

/** Stop i on the road: x from the screen's centre line (right positive), y above stop 0. i may be fractional (road between stops) */
export function stopX(m: MapConfig, i: number): number {
  return m.swing * Math.sin(i * m.wave + m.phase);
}

export function stopY(m: MapConfig, i: number): number {
  return i * m.step;
}

/** Block of level n (from 0) */
export function blockOf(every: number, n: number): number {
  return Math.floor((Math.max(1, n) - 1) / Math.max(1, every));
}

/** Which season block `block` is drawn in (`seasons` repeat in order; the default four match Animal Out's in-level seasons) */
export function blockSeason(m: MapConfig, block: number): string {
  return m.seasons[block % Math.max(1, m.seasons.length)] ?? 'summer';
}

/**
 * Last stop drawn: `ahead` stops past the next level, rounded up to the end of that block. Before the made levels run out
 * it never passes `total` (level count); once the player is past them (levels loop, Meta.levelFile) the path keeps growing with the level number
 */
export function mapEnd(m: MapConfig, total: number, level: number): number {
  const every = Math.max(1, m.every);
  const end = (blockOf(every, level + m.ahead) + 1) * every;
  return level > total ? end : Math.min(total, end);
}

/**
 * Levels after the end of the drawn path (Animal Out owner 2026-12-09: a path that stops at 20 reads as "20 levels in all"):
 * the page draws a few faded stops past the end and a sign with this number. 0 once every level shows or the player is in the loop
 */
export function mapMore(m: MapConfig, total: number, level: number): number {
  return level > total ? 0 : Math.max(0, total - mapEnd(m, total, level));
}

/** Side of a stop (1 = right) for its marks: the new-thing mark on the side towards the screen centre (more room), the chest on the other */
export function markSide(m: MapConfig, n: number): 1 | -1 {
  return stopX(m, n) > 0 ? -1 : 1;
}

export type PropKind = 'tree' | 'pine' | 'hay' | 'pond' | 'fence' | 'flowers';

export interface MapProp {
  kind: PropKind;
  /** From the screen's centre line */
  x: number;
  /** At the height of which stop (fractional) */
  i: number;
  /** Mirrored (the same picture doesn't look repeated) */
  flip: boolean;
}

/** Props keep this far from the road's centre line (clear of the road and the marks beside stops); flowers are low and may come closer */
export const PROP_CLEAR = 190;
export const FLOWER_CLEAR = 110;
/** Minimum gap between two props */
const PROP_GAP = 160;
const BAG: readonly PropKind[] = ['tree', 'tree', 'tree', 'pine', 'pine', 'hay', 'hay', 'fence', 'pond', 'flowers', 'flowers', 'flowers'];

/** Distance from point (x, height of stop i) to the road's centre line */
export function roadDistance(m: MapConfig, x: number, i: number): number {
  let best = Infinity;
  for (let t = i - 1.5; t <= i + 1.5; t += 0.1) {
    best = Math.min(best, Math.hypot(x - stopX(m, t), (i - t) * m.step));
  }
  return best;
}

/**
 * Roadside props of block `block`: off the road, not crowded, inside the screen (halfW = half the screen width). Same result every time.
 * At most one pond per block. Seasons with flowers = false get no flower props
 */
export function blockProps(m: MapConfig, every: number, block: number, halfW: number, flowers = true): MapProp[] {
  const rng = new Rng(9173 + block * 131);
  const out: MapProp[] = [];
  const start = block * every + 0.5;
  // Autumn and winter have no flowers (flowers = false): those slots become other props, or their roadside looks emptier
  const bag = flowers ? BAG : BAG.filter((k) => k !== 'flowers');
  for (let tries = 0; tries < 240 && out.length < m.props; tries++) {
    const kind = rng.pick(bag);
    const i = start + rng.randf() * every;
    const x = (rng.randf() * 2 - 1) * (halfW - 30);
    const flip = rng.randf() < 0.5;
    if (kind === 'pond' && out.some((p) => p.kind === 'pond')) continue;
    if (roadDistance(m, x, i) < (kind === 'flowers' ? FLOWER_CLEAR : PROP_CLEAR)) continue;
    if (out.some((p) => Math.hypot(p.x - x, (p.i - i) * m.step) < PROP_GAP)) continue;
    out.push({ kind, x, i, flip });
  }
  return out;
}

/** Lawn decor (one size below props: mushrooms, rocks, bushes, stumps...): slot = which kind (the page maps it to that season's picture), x and i as props */
export interface MapDecor {
  slot: number;
  x: number;
  i: number;
  flip: boolean;
}

/** Decor kinds per season (the page gives each season this many pictures, repeats allowed) */
export const DECOR_SLOTS = 6;
/** Decor keeps this far from the road's centre line (clear of the marks), from each other and from props */
export const DECOR_CLEAR = 170;
const DECOR_GAP = 120;
const DECOR_PROP_GAP = 140;
/** Same decor (same picture) keeps this far apart, or three stumps in a clump look copy-pasted */
export const DECOR_SAME_GAP = 460;

/**
 * Lawn decor of block `block`: off the road, not on props (from blockProps), not crowded, inside the screen;
 * the same picture keeps DECOR_SAME_GAP apart (kinds = this season's picture per slot, slots sharing a picture count as one kind; none = by slot).
 * Same result every time
 */
export function blockDecor(
  m: MapConfig,
  every: number,
  block: number,
  halfW: number,
  props: readonly MapProp[],
  kinds: readonly string[] = [],
): MapDecor[] {
  const kindOf = (slot: number): string => (kinds.length ? kinds[slot % kinds.length] : String(slot));
  const rng = new Rng(5381 + block * 97);
  const out: MapDecor[] = [];
  const start = block * every + 0.5;
  for (let tries = 0; tries < 300 && out.length < m.decor; tries++) {
    const slot = Math.min(DECOR_SLOTS - 1, Math.floor(rng.randf() * DECOR_SLOTS));
    const i = start + rng.randf() * every;
    const x = (rng.randf() * 2 - 1) * (halfW - 40);
    const flip = rng.randf() < 0.5;
    if (roadDistance(m, x, i) < DECOR_CLEAR) continue;
    if (props.some((p) => Math.hypot(p.x - x, (p.i - i) * m.step) < DECOR_PROP_GAP)) continue;
    const kind = kindOf(slot);
    if (out.some((p) => Math.hypot(p.x - x, (p.i - i) * m.step) < (kindOf(p.slot) === kind ? DECOR_SAME_GAP : DECOR_GAP))) continue;
    out.push({ slot, x, i, flip });
  }
  return out;
}

/** Where something drawn in code sits on the lawn: a light / dark patch (rx, ry radii, light or dark) or a grass tuft (rx = width) */
export interface MapSpot {
  x: number;
  i: number;
  rx: number;
  ry: number;
  light: boolean;
}

/** Light and dark patches of block `block`: anywhere, the road may cover them (it is drawn on top) */
export function blockPatches(m: MapConfig, every: number, block: number, halfW: number): MapSpot[] {
  const rng = new Rng(7919 + block * 61);
  const out: MapSpot[] = [];
  const start = block * every + 0.5;
  for (let k = 0; k < m.patches; k++) {
    const rx = 70 + rng.randf() * 110;
    out.push({ x: (rng.randf() * 2 - 1) * halfW, i: start + rng.randf() * every, rx, ry: rx * (0.45 + rng.randf() * 0.2), light: rng.randf() < 0.5 });
  }
  return out;
}

/** Grass tufts of block `block` (a few blades drawn in code), never on the road. rx = tuft width; ry and light unused */
export function blockTufts(m: MapConfig, every: number, block: number, halfW: number, roadHalf: number): MapSpot[] {
  const rng = new Rng(3571 + block * 43);
  const out: MapSpot[] = [];
  const start = block * every + 0.5;
  for (let tries = 0; tries < m.tufts * 3 && out.length < m.tufts; tries++) {
    const x = (rng.randf() * 2 - 1) * (halfW - 12);
    const i = start + rng.randf() * every;
    const rx = 14 + rng.randf() * 10;
    if (roadDistance(m, x, i) < roadHalf + rx) continue;
    out.push({ x, i, rx, ry: 0, light: false });
  }
  return out;
}

/**
 * One small flower drawn in code on the lawn (the page draws it per season: a flower in spring and summer, a leaf in autumn, a snow lump in winter):
 * r size, tone colour index, turn rotation (0..1, for leaves)
 */
export interface MapBloom {
  x: number;
  i: number;
  r: number;
  tone: number;
  turn: number;
}

/** Flower colours */
export const BLOOM_TONES = 3;
/** Radius of a flower patch, minimum gap between two flowers in it */
const BLOOM_SPREAD = 52;
const BLOOM_GAP = 19;

/**
 * Flower patches of block `block`: m.blooms patches of three to six, mostly one colour, off the road (roadHalf = half the road width), inside the screen.
 * Same result every time
 */
export function blockBlooms(m: MapConfig, every: number, block: number, halfW: number, roadHalf: number): MapBloom[] {
  const rng = new Rng(2671 + block * 71);
  const out: MapBloom[] = [];
  const start = block * every + 0.5;
  for (let k = 0; k < m.blooms; k++) {
    const cx = (rng.randf() * 2 - 1) * (halfW - 20);
    const ci = start + rng.randf() * every;
    const main = Math.min(BLOOM_TONES - 1, Math.floor(rng.randf() * BLOOM_TONES));
    const n = 3 + Math.floor(rng.randf() * 4);
    const from = out.length;
    for (let tries = 0; tries < n * 4 && out.length - from < n; tries++) {
      const a = rng.randf() * Math.PI * 2;
      const d = Math.sqrt(rng.randf()) * BLOOM_SPREAD;
      const x = cx + Math.cos(a) * d;
      const i = ci + (Math.sin(a) * d * 0.8) / m.step;
      const r = 6.5 + rng.randf() * 3;
      const tone = rng.randf() < 0.75 ? main : Math.min(BLOOM_TONES - 1, Math.floor(rng.randf() * BLOOM_TONES));
      const turn = rng.randf();
      if (Math.abs(x) > halfW - 10) continue;
      if (roadDistance(m, x, i) < roadHalf + r) continue;
      if (out.slice(from).some((p) => Math.hypot(p.x - x, (p.i - i) * m.step) < BLOOM_GAP)) continue;
      out.push({ x, i, r, tone, turn });
    }
  }
  return out;
}
