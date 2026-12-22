// ./run.sh level-copies [folder] [--gap=30] [--from=51]: which levels are copies of which, from the level files themselves (docs/11 §8).
// A copy is the same board after undoing what a copy tool changes: mirror, order of the containers, names of the colours or pictures,
// ids. The format is told by its fields, so the same tool reads the shelf, tile and tap-out boards and the sort, column and branch
// games made from this scaffold. With --gap it fails when a board comes back sooner than that many levels.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

type Json = Record<string, unknown>;
const hash = (x: unknown): string => createHash('md5').update(typeof x === 'string' ? x : JSON.stringify(x)).digest('hex').slice(0, 12);
const FLIPS = [
  [false, false],
  [true, false],
  [false, true],
  [true, true],
] as const;
/** The smallest text over all mirrors: the same for a board and its mirror image */
const least = (write: (fx: boolean, fy: boolean) => unknown): string => FLIPS.map(([fx, fy]) => JSON.stringify(write(fx, fy))).sort()[0];
const sorted = (rows: unknown[]): unknown[] => rows.map((r) => JSON.stringify(r)).sort();

interface Unit {
  x: number;
  y: number;
  w?: number;
  h?: number;
  facing?: string;
  role?: string;
  type?: string;
  seconds?: number;
  bumps?: number;
  durability?: number;
}
function tapout(d: Json): string {
  const cols = d.cols as number;
  const rows = d.rows as number;
  return least((fx, fy) => {
    const one = (u: Unit): unknown[] => {
      const w = u.w ?? 1;
      const h = u.h ?? 1;
      let f = u.facing ?? '';
      if (fx) f = f === 'left' ? 'right' : f === 'right' ? 'left' : f;
      if (fy) f = f === 'up' ? 'down' : f === 'down' ? 'up' : f;
      return [fx ? cols - u.x - w : u.x, fy ? rows - u.y - h : u.y, w, h, f, u.role ?? u.type ?? '', u.seconds ?? 0, u.bumps ?? 0, u.durability ?? 0];
    };
    return ['units', 'obstacles', 'overlays'].map((k) => sorted(((d[k] as Unit[]) ?? []).map(one)));
  });
}

function shelf(d: Json): string {
  const c = d.cols as number;
  const r = d.rows as number;
  const cells = d.cells as (number[] | null)[];
  return least((fx, fy) => {
    const order = cells.map((_, i) => {
      const side = Math.floor(i / (c * r));
      const y = Math.floor((i % (c * r)) / c);
      const x = i % c;
      return side * c * r + (fy ? r - 1 - y : y) * c + (fx ? c - 1 - x : x);
    });
    const names = new Map<number, number>();
    const name = (k: number): number => names.get(k) ?? (names.set(k, names.size), names.size - 1);
    const orders = (d.orders as number[]).map(name);
    const marks = (k: string): number[] => ((d[k] as number[]) ?? []).map((i) => order.indexOf(i)).sort((a, b) => a - b);
    return [c, r, orders, order.map((i) => cells[i]?.map(name) ?? null), marks('cover'), marks('frost'), marks('mystery')];
  });
}

interface Tile {
  x: number;
  y: number;
  z: number;
  face: string;
  back?: boolean;
  ice?: number;
  lock?: unknown;
}
function tiles(d: Json): string {
  const all = d.tiles as Tile[];
  const X = Math.max(...all.map((t) => t.x));
  const Y = Math.max(...all.map((t) => t.y));
  return least((fx, fy) => {
    const at = all.map((t) => ({ ...t, x: fx ? X - t.x : t.x, y: fy ? Y - t.y : t.y })).sort((a, b) => a.x - b.x || a.y - b.y || a.z - b.z);
    const mx = Math.min(...at.map((t) => t.x));
    const my = Math.min(...at.map((t) => t.y));
    const names = new Map<string, number>();
    const name = (k: string): number => names.get(k) ?? (names.set(k, names.size), names.size - 1);
    return at.map((t) => [t.x - mx, t.y - my, t.z, name(t.face), !!t.back, t.ice ?? 0, t.lock !== undefined]);
  });
}

interface Row {
  f: number[];
  pot: number;
  cap: number;
  /** ropes: a colour, or below zero any pot; branches: how many pots */
  lock?: number;
  need?: number;
  grow?: number;
  hid?: number[];
  ice?: number[];
  anchor?: number[];
}
/** Sort games: containers in any order, colours under any name. Colours are told apart by where they stand, refined a few times */
function sort(d: Json, key: 'ropes' | 'branches'): string {
  const all: [string, Row][] = [...(d[key] as Row[]).map((b): [string, Row] => ['start', b]), ...((d.waves as (Row | null)[]) ?? []).flatMap((b, i): [string, Row][] => (b ? [[`refill ${i}`, b]] : []))];
  // a branch marks special pieces with hundreds on top of the colour
  const split = (v: number): [number, number] => (key === 'branches' ? [Math.floor(v / 100), v % 100] : [0, v]);
  const colours = new Map<number, string>();
  for (const [, b] of all) {
    for (const v of b.f) colours.set(split(v)[1], '');
    if (b.pot >= 0) colours.set(b.pot, '');
  }
  const sign = ([t, b]: [string, Row]): unknown[] => [t, b.cap, b.pot < 0 ? '-' : colours.get(b.pot), b.f.map((v) => [split(v)[0], colours.get(split(v)[1])]), b.lock === undefined ? '' : key === 'branches' ? b.lock : (colours.get(b.lock) ?? 'any'), b.need ?? 0, b.grow ?? 0, b.hid ?? [], b.ice ?? [], b.anchor ?? []];
  for (let round = 0; round < 6; round++) {
    const seen = new Map<number, string[]>([...colours.keys()].map((k) => [k, []]));
    for (const x of all) {
      const s = hash(sign(x));
      if (x[1].pot >= 0) seen.get(x[1].pot)!.push(`pot ${s}`);
      x[1].f.forEach((v, i) => seen.get(split(v)[1])!.push(`${i} ${s}`));
    }
    const next = [...colours].map(([k, was]): [number, string] => [k, hash([was, seen.get(k)!.sort()])]);
    for (const [k, v] of next) colours.set(k, v);
  }
  return JSON.stringify(sorted(all.map(sign)));
}

/** Text that is the same for a level and all its copies */
export function fingerprint(d: Json): string {
  if (d.units) return hash(tapout(d));
  if (d.cells && d.orders) return hash(shelf(d));
  if (d.tiles) return hash(tiles(d));
  if (d.ropes) return hash(sort(d, 'ropes'));
  if (d.branches) return hash(sort(d, 'branches'));
  if (d.columns) return hash([d.model ?? '', sorted(d.columns as unknown[])]);
  throw new Error(`unknown level format: ${Object.keys(d).join(', ')}`);
}

export interface Copy {
  id: number;
  /** the first level with this board, and the last one before this */
  first: number;
  last: number;
}
export function copies(levels: Iterable<[number, Json]>): Copy[] {
  const first = new Map<string, number>();
  const last = new Map<string, number>();
  const out: Copy[] = [];
  for (const [id, d] of [...levels].sort((a, b) => a[0] - b[0])) {
    const f = fingerprint(d);
    if (first.has(f)) out.push({ id, first: first.get(f)!, last: last.get(f)! });
    else first.set(f, id);
    last.set(f, id);
  }
  return out;
}

function ranges(ids: number[]): string {
  const out: [number, number][] = [];
  for (const x of [...new Set(ids)].sort((a, b) => a - b)) {
    const t = out[out.length - 1];
    if (t && t[1] === x - 1) t[1] = x;
    else out.push([x, x]);
  }
  return out.slice(0, 20).map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(', ') + (out.length > 20 ? ' ...' : '');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const opt = (k: string, d: number): number => Number(process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d);
  const client = join(dirname(fileURLToPath(import.meta.url)), '../..');
  const given = process.argv.slice(2).find((a) => !a.startsWith('--'));
  const folders = given ? [given] : [join(client, 'assets/resources/config/levels'), ...['shelf', 'tile', 'tapout'].map((b) => join(client, '../boards', b, 'levels'))].filter((f) => existsSync(f));
  let bad = 0;
  for (const folder of folders) {
    const levels = readdirSync(folder)
      .filter((f) => /^level_\d+\.json$/.test(f))
      .map((f): [number, Json] => [Number(f.slice(6, -5)), JSON.parse(readFileSync(join(folder, f), 'utf8')) as Json]);
    if (levels.length === 0) continue;
    const all = copies(levels);
    const near = Math.min(...all.map((c) => c.id - c.last));
    console.log(`${folder}: ${levels.length} levels, ${levels.length - all.length} different boards${all.length ? `; copies ${ranges(all.map((c) => c.id))}; of ${ranges(all.map((c) => c.first))}; a board comes back after ${near} levels at the soonest` : ''}`);
    const gap = opt('gap', 0);
    for (const c of all) {
      if (c.id < opt('from', 1) || c.id - c.last >= gap) continue;
      bad++;
      if (bad <= 20) console.log(`x level ${c.id} is level ${c.last} again`);
    }
  }
  if (bad) process.exit(1);
}
