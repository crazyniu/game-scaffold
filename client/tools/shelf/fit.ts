// The converter of the shelf set (boards/shelf/README.md "How a game takes the set"): the bases of bases.json on a game's own shelves
//   try <levels> [--tries=N] [--skip=<bases>]   put the bases that suit a level on neat shelves and hold them against its tier; prints one line of JSON per hit
//   match <files...> [--avoid=<fits.json of another game>,...]  one base per level from these lines, none at the number it has there; writes boards/shelf/fits.json
//                              and the level files
//   check                      every level of fits.json is what the file says and lies in its tier
//   write                      the level files of fits.json again
//   table                      the levels of boards/shelf/LEVELS.md that stand on a base
//   measure <levels> [--folder=F]  any level file held against what its number asks for
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Rng } from '../../assets/scripts/core/rng/rng';
import { iceTooLate, type Frame } from '../../assets/scripts/core/shelf/level';
import { GameState, replay, wanted } from '../../assets/scripts/core/shelf/rules';
import { dealSum } from '../../assets/scripts/core/shelf/solve';
import { iceGroups, levelFileName, neighbours, NONE } from '../../assets/scripts/core/shelf/types';
import type { ShelfLevel, ShelfLevelsConfig } from '../../assets/scripts/core/shelf/types';
import { Board } from './moments';
import { blocky, place, seat, shapes, type Base, type Fit } from './place';
import { felt, FORGIVES, judge, show, STEPS, stepsOf, type Tier } from './steps';

const HERE = dirname(fileURLToPath(import.meta.url));
const CONFIG = join(HERE, '../../../boards/shelf');
export const cfg = JSON.parse(readFileSync(join(CONFIG, 'curriculum.json'), 'utf8')) as ShelfLevelsConfig;
const FILE = join(CONFIG, 'fits.json');
export const bases = (): Base[] => (JSON.parse(readFileSync(join(CONFIG, 'bases.json'), 'utf8')) as { levels: Base[] }).levels;
export const fits = (): Fit[] => (existsSync(FILE) ? (JSON.parse(readFileSync(FILE, 'utf8')) as { levels: Fit[] }).levels : []);
const fileOf = (id: number, folder = join(CONFIG, 'levels')): string => join(folder, `${levelFileName(id)}.json`);
const read = (id: number, folder?: string): ShelfLevel => JSON.parse(readFileSync(fileOf(id, folder), 'utf8')) as ShelfLevel;

type Has = 'rocket' | 'sides' | 'magic' | 'chain' | 'cuts';
/** What stands at each number: its tier and the pieces of the game that are shown there (Travel Goods; a new game writes its own); `add` = an obstacle put on an easy base for its lesson, `open` = the hidden items shown; `own` = this base and no other (from 100 on one of this game alone). 26 stays as it was */
export const SLOTS: Record<number, { tier: Tier; has?: Has[]; add?: 'mystery' | 'ice' | 'paper' | 'open'; own?: number }> = {
  11: { tier: 'easy', own: 111 },
  12: { tier: 'teach', has: ['rocket'], add: 'paper' }, 13: { tier: 'teach', own: 113 }, 14: { tier: 'medium' }, 15: { tier: 'teach', add: 'open' }, 16: { tier: 'upper', has: ['cuts'] },
  17: { tier: 'teach' }, 18: { tier: 'medium' }, 19: { tier: 'medium' }, 20: { tier: 'upper' }, 21: { tier: 'teach', add: 'mystery' },
  22: { tier: 'upper' }, 23: { tier: 'upper', has: ['rocket'] }, 24: { tier: 'upper' }, 25: { tier: 'hard' },
  27: { tier: 'medium', has: ['sides'] }, 28: { tier: 'upper', has: ['cuts'] }, 29: { tier: 'upper', has: ['sides'] }, 30: { tier: 'hard', has: ['sides'] },
  31: { tier: 'upper' }, 32: { tier: 'teach', has: ['magic'], add: 'ice' }, 33: { tier: 'upper', has: ['cuts'] }, 34: { tier: 'upper', has: ['rocket'] }, 35: { tier: 'hard', has: ['magic'] },
  36: { tier: 'teach', has: ['chain'] }, 37: { tier: 'upper', has: ['rocket', 'chain'] }, 38: { tier: 'upper', has: ['sides', 'magic', 'chain'] }, 39: { tier: 'hard' }, 40: { tier: 'super' },
  41: { tier: 'upper', has: ['rocket', 'chain'] }, 42: { tier: 'upper', has: ['magic', 'chain'] }, 43: { tier: 'upper', has: ['sides'] }, 44: { tier: 'hard', has: ['chain'] }, 45: { tier: 'hard' },
  46: { tier: 'upper', has: ['rocket', 'chain'] }, 47: { tier: 'upper', has: ['sides', 'magic', 'chain'] }, 48: { tier: 'hard', has: ['cuts', 'chain'] }, 49: { tier: 'hard', has: ['rocket'] }, 50: { tier: 'super' },
  // bases without a place up to 50: they come in after it, 500 + the number of the base
  524: { tier: 'medium', own: 24 }, 534: { tier: 'upper', own: 34 }, 537: { tier: 'upper', own: 37 },
};
/** What a level shows for the first time */
const NEW: Record<number, string> = { 12: 'Rocket', 13: 'Shuffle', 15: 'Bag', 17: 'Ice', 21: 'Mystery parcel', 32: 'Magic Box', 36: 'Linked ice' };
/** First level with ice, a hidden item */
const [ICE, MYSTERY] = [17, 21];
const NEAR: Record<Tier, Tier[]> = {
  teach: ['teach', 'easy'], easy: ['teach', 'easy'], mild: ['medium', 'upper'], medium: ['medium', 'upper'], upper: ['upper', 'medium'], hard: ['hard'], super: ['super', 'hard'],
};

/** Can this base stand at level `id` at all? */
function suits(id: number, b: Base): boolean {
  const { tier, has = [], add, own } = SLOTS[id];
  const lv = b.level;
  if (own || b.id > 100) return b.id === own;
  if (b.id === id || !NEAR[tier].includes(b.tier)) return false;
  if (add === 'open') return !lv.frost && !lv.cover;
  if ((lv.frost && id < ICE) || (lv.mystery && id < MYSTERY)) return false;
  if (add) return !lv.frost && !lv.mystery && (add === 'paper' ? true : !lv.cover);
  if (id === ICE && !lv.frost) return false;
  if ((has.includes('rocket') || has.includes('magic')) && !lv.frost && !lv.cover) return false;
  if (has.includes('chain')) {
    const t = lv.thaw ?? [];
    if (t.length < 2 || t.some((x) => t.filter((y) => y === x).length < 2)) return false;
  }
  return true;
}

/** One neat way to stand at level `id` */
function dress(id: number, b: Base, rng: Rng): Fit | null {
  const { tier, has = [], add } = SLOTS[id];
  const n = b.level.cells.filter(Boolean).length;
  const list = shapes(n, has.includes('sides') ? 2 : 1, has.includes('cuts'));
  if (!list.length) return null;
  const shape = rng.pick(list);
  const { cols, rows, on } = shape;
  const seats = seat(b.level, shape, rng, has.includes('chain'));
  if (!seats) return null;
  const f: Fit = {
    id, tier, label: cfg.labels[id] ?? 'normal', base: b.id, set: id % 2 ? 'a' : 'b', cols, rows, seats,
    ...(shape.sides ? { sides: 2 as const } : {}), ...(has.includes('magic') ? { magic: 3 } : {}), ...(has.includes('chain') ? { chainIce: true as const } : {}),
    ...(has.includes('cuts') ? { cuts: [cols === 6 ? 2 : 3] } : {}),
  };
  if (b.id > 100) return { ...f, cols: b.level.cols, rows: b.level.rows, seats: b.level.cells.map((_, i) => i) };
  const twin = (i: number): number => Math.floor(i / cols) * cols + cols - 1 - (i % cols);
  if (add === 'open') f.marks = Object.fromEntries((b.level.mystery ?? []).map((c) => [seats.indexOf(c), 'o']));
  else if (add) {
    // two or three pairs of cells, mirrored
    const tall = on.flatMap((x, i) => (x && i % cols < cols / 2 && (b.level.cells[f.seats[i]]?.length ?? 0) > 1 && (b.level.cells[f.seats[twin(i)]]?.length ?? 0) > 1 ? [i] : []));
    rng.shuffle(tall);
    f.marks = {};
    const number = String(rng.rangeI(4, 7));
    for (const i of tall.slice(0, rng.rangeI(2, 3))) for (const c of [i, twin(i)]) f.marks[c] = add === 'paper' ? 'x' : add === 'mystery' ? '?' : number;
  }
  if (has.includes('rocket')) {
    const lv = place(b.level, f);
    const shut = new Set([...(lv.cover ?? []), ...(lv.frost ?? [])]);
    const free = on.flatMap((x, i) => (x && !shut.has(i) && !lv.mystery?.includes(i) ? [i] : []));
    const by = free.filter((i) => neighbours(cols, rows, i).some((k) => shut.has(k)));
    if (!by.length) return null;
    f.rocket = rng.pick(by);
  }
  return f;
}

/** Turns of the shelf along a route */
export const turns = (lv: ShelfLevel, route: readonly number[]): number => {
  const face = (c: number): number => Math.floor(c / (lv.cols * lv.rows));
  return route.filter((c, i) => i > 0 && face(c) !== face(route[i - 1])).length;
};
/** At most one turn in five items: more is work, not thought */
const TURNS = 5;
/** A winning route that stays on one face as long as something there is wanted, or may wait without harm */
function calm(lv: ShelfLevel): number[] | null {
  const b = new Board(lv, cfg.rules);
  const per = lv.cols * lv.rows;
  const s = b.start();
  const route: number[] = [];
  let at = 0;
  while (!b.won(s)) {
    const open = b.cells.flatMap((_, i) => (b.open(s, i) ? [i] : []));
    const want = open.filter((i) => b.boxFor(s, b.front(s, i)) >= 0);
    const here = (l: number[]): number[] => [...l.filter((i) => Math.floor(i / per) === at), ...l.filter((i) => Math.floor(i / per) !== at)];
    const go = here(want.length ? want : open).find((i) => {
      const n = s.slice();
      b.tap(n, i);
      return !b.lost(n) && b.least(n, 60000) <= b.cap;
    });
    if (go === undefined) return null;
    b.tap(s, go);
    route.push(go);
    at = Math.floor(go / per);
  }
  return route;
}

/** The shelf without its items, as the level maker knows it */
export function frameOfLevel(lv: ShelfLevel): Frame {
  const n = lv.cells.length;
  const has = (l: number[] | undefined): boolean[] => Array.from({ length: n }, (_, i) => !!l?.includes(i));
  const shut = has([...(lv.cover ?? []), ...(lv.frost ?? [])]);
  return { cols: lv.cols, rows: lv.rows, gap: lv.cells.map((c) => !c), cover: shut, frost: lv.frost ?? [], thaw: lv.thaw ?? [], mystery: lv.mystery ?? [], depth: lv.cells.map((c) => c?.length ?? 0), items: lv.ref.length };
}

/** What of a level file does not belong to its line in fits.json */
export function misfit(f: Fit, lv: ShelfLevel, all = bases()): string[] {
  const why: string[] = [];
  const b = all.find((x) => x.id === f.base);
  if (!b) return ['no such base'];
  if (JSON.stringify(place(b.level, f)) !== JSON.stringify(lv)) why.push(`is not base ${f.base} on its shelf (shelf-build fit write)`);
  if (!f.got) return [...why, 'not measured'];
  if (f.got.sum !== dealSum(lv)) why.push('the stored measure belongs to another deal');
  const n = stepsOf(f.got);
  if (n < STEPS[f.tier][0] || n > STEPS[f.tier][1]) why.push(`${n} key steps, ${f.tier} has ${STEPS[f.tier].join('-')}`);
  if (f.got.slips !== undefined && f.got.slips < FORGIVES) why.push('a lesson has to forgive a slip');
  for (const [what, there] of [['ice', lv.frost], ['cover', lv.cover]] as const) if (there?.length && (f.got.locks?.[what] ?? []).filter(Boolean).length < felt(f.tier)) why.push(`${what} does nothing`);
  // where two choices look alike the mirrored walk takes the other one: an obstacle felt on one side only is not sure to be felt
  for (const [what, on] of Object.entries(f.got.locks ?? {})) if (![on.slice(0, on.length / 2), on.slice(on.length / 2)].every((h) => h.some(Boolean))) why.push(`${what} is felt on one side of the mirror only`);
  const r = replay(lv, cfg.rules, lv.ref);
  if (!r.ok || r.peak >= cfg.rules.tray) why.push('the reference route does not win');
  if (lv.sides && turns(lv, lv.ref) > lv.ref.length / TURNS) why.push(`the reference route turns the shelf ${turns(lv, lv.ref)} times`);
  if (!wanted(new GameState(lv, cfg.rules)).some((c) => c < lv.cols * lv.rows)) why.push('nothing to take on the first face');
  if (iceTooLate(frameOfLevel(lv), cfg.rules) !== NONE) why.push('the shelf can run dry before the ice thaws');
  const number = (i: number): number | undefined => lv.thaw?.[lv.frost!.indexOf(i)];
  if (lv.chainIce && iceGroups(lv.cols, lv.rows, lv.cells.map((_, i) => !!lv.frost?.includes(i)), true).some((g) => !blocky(lv.cols, g, number))) why.push('no picture for this block of ice');
  // the way through may not lean on what opens by itself
  if (!replay({ ...lv, magic: undefined, chainIce: undefined }, cfg.rules, lv.ref).ok) why.push('the reference route needs the Magic Box');
  return why;
}

/** The level of a base that comes in after 50: it has no file of its own */
export function unseen(id: number): ShelfLevel | null {
  const f = id > cfg.total ? fits().find((x) => x.id === id) : undefined;
  return f ? place(bases().find((b) => b.id === f.base)!.level, f) : null;
}

const inline = (v: unknown): string => JSON.stringify(v);
function write(list: Fit[]): void {
  writeFileSync(FILE, `{\n  "levels": [\n${list.sort((a, b) => a.id - b.id).map((f) => `    ${inline(f)}`).join(',\n')}\n  ]\n}\n`);
  const all = bases();
  for (const f of list.filter((x) => x.id <= cfg.total)) writeFileSync(fileOf(f.id), JSON.stringify(place(all.find((b) => b.id === f.base)!.level, f)) + '\n');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [cmd = 'check', ...rest] = process.argv.slice(2);
  const opt = (k: string): string | undefined => rest.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
  const words = rest.filter((a) => !a.startsWith('--'));
  const ids = words.flatMap((a) => a.split(',')).flatMap((a) => {
    const [x, y] = a.split('-').map(Number);
    return Array.from({ length: (y || x) - x + 1 }, (_, i) => x + i);
  });
  if (cmd === 'try') {
    const all = bases();
    const skip = (opt('skip') ?? '').split(',').map(Number);
    for (const id of ids.filter((x) => SLOTS[x])) {
      for (const b of all.filter((x) => suits(id, x) && !skip.includes(x.id))) {
        const t = Date.now();
        const rng = new Rng(id * 7919 + b.id * 104729 + Number(opt('salt') ?? 0));
        // paper ties a base to its neighbours, so it takes more tries than one whose stacks may stand anywhere
        const tries = Number(opt('tries') ?? (b.level.cover || SLOTS[id].add ? 16 : SLOTS[id].has || SLOTS[id].tier === 'hard' ? 8 : 3));
        let near = '';
        let least = Infinity;
        let hit = false;
        for (let n = 0; n < tries && !hit && Date.now() - t < 20000; n++) {
          const f = dress(id, b, rng);
          if (!f) {
            near = 'no shelf for it';
            continue;
          }
          const lv = place(b.level, f);
          const g = judge(f.tier, lv, cfg.rules, 60000, Math.min(least, 1.5));
          if (g.v < least) [least, near] = [g.v, g.why.join('; ')];
          if (g.v) continue;
          // the route has to work without what opens by itself
          const bare = { ...lv, magic: undefined, chainIce: undefined };
          f.ref = (f.sides ? calm(bare) : null) ?? (f.magic || f.chainIce ? new Board(bare, cfg.rules).steps().route : g.route);
          const done = place(b.level, f);
          const why = misfit({ ...f, got: { ...g.got, sum: dealSum(done) } }, done, all);
          if (why.length) {
            near = why.join('; ');
            continue;
          }
          hit = true;
          console.log(JSON.stringify({ ...f, got: { ...g.got, sum: dealSum(done) } }));
        }
        console.error(`level ${id} ${SLOTS[id].tier} base ${b.id} ${b.tier}: ${hit ? 'fits' : `no (${near})`} ${((Date.now() - t) / 1000).toFixed(1)} s`);
      }
    }
  } else if (cmd === 'match') {
    // the same level never stands at the same number in two games: our players come from one to the next
    const taken = new Set((opt('avoid')?.split(',') ?? []).flatMap((p) => (JSON.parse(readFileSync(p, 'utf8')) as { levels: Fit[] }).levels.map((f) => `${f.id}:${f.base}`)));
    const hits = words.flatMap((w) => readFileSync(w, 'utf8').split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l) as Fit)).filter((f) => !taken.has(`${f.id}:${f.base}`));
    // a base of the same tier first, and one that stands far from here in the other game
    const tierOf = new Map(bases().map((b) => [b.id, b.tier]));
    hits.sort((x, y) => Number(tierOf.get(x.base) !== x.tier) - Number(tierOf.get(y.base) !== y.tier) || Math.abs(y.base - y.id) - Math.abs(x.base - x.id));
    const byBase = new Map<number, Fit>();
    const seen = new Set<number>();
    // augmenting paths: a level that finds its base taken asks the other level to move
    const seekFor = (id: number): boolean => {
      for (const f of hits.filter((h) => h.id === id)) {
        if (seen.has(f.base)) continue;
        seen.add(f.base);
        const other = byBase.get(f.base);
        if (other && !seekFor(other.id)) continue;
        byBase.set(f.base, f);
        return true;
      }
      return false;
    };
    const open: number[] = [];
    const want = Object.keys(SLOTS).map(Number).sort((a, b) => hits.filter((h) => h.id === a).length - hits.filter((h) => h.id === b).length);
    for (const id of want) {
      seen.clear();
      if (!seekFor(id)) open.push(id);
    }
    const list = [...byBase.values()];
    for (const f of list.sort((a, b) => a.id - b.id)) console.log(`${f.id} ${f.tier}: base ${f.base}, ${f.cols}x${f.rows}${f.sides ? ' two faces' : ''} | ${show(f.got!)}`);
    console.log(`${list.length} levels have a base; open: ${open.join(' ') || 'none'}`);
    write(list);
  } else if (cmd === 'table') {
    console.log('| Level | Label | Tier | New | Base | Set | Shelf | Faces | Kinds | Items | Paper / ice (thaws after) / ? | Own pieces | Key steps on the way that looks best |');
    console.log('|---:|---|---|---|---:|---|---|---:|---:|---:|---|---|---|');
    for (const f of fits()) {
      const lv = unseen(f.id) ?? read(f.id);
      const ice = lv.thaw ? ` (${[...new Set(lv.thaw)].sort((a, b) => a - b).join(', ')})` : '';
      const own = [f.rocket !== undefined && 'rocket', f.magic && 'Magic Box', f.chainIce && 'linked ice', f.cuts && 'split boards'].filter(Boolean).join(', ') || '–';
      console.log(`| ${f.id > cfg.total ? 'after 50' : f.id} | ${f.label === 'boss' ? 'super hard' : f.label === 'hard' ? 'hard' : '–'} | ${f.tier} | ${NEW[f.id] ?? '–'} | ${f.base > 100 ? 'own' : f.base} | ${f.set.toUpperCase()} | ${f.cols}x${f.rows} | ${f.sides ?? 1} | ${lv.kinds} | ${lv.ref.length} | ${lv.cover?.length ?? 0} / ${lv.frost?.length ?? 0}${ice} / ${lv.mystery?.length ?? 0} | ${own} | ${f.got!.steps.join('<br>') || 'none'} |`);
    }
  } else if (cmd === 'write') {
    write(fits());
  } else if (cmd === 'measure') {
    for (const id of ids) {
      const lv = read(id, opt('folder'));
      const tier = SLOTS[id]?.tier ?? 'teach';
      const g = judge(tier, lv, cfg.rules);
      console.log(`${g.v ? '✗' : '✓'} level ${id} ${tier}: ${show(g.got)}${g.got.slips !== undefined ? ` slips ${g.got.slips}%` : ''} ${g.why.join('; ')}`);
    }
  } else if (cmd === 'check') {
    let bad = 0;
    for (const f of fits().filter((x) => !ids.length || ids.includes(x.id))) for (const why of misfit(f, unseen(f.id) ?? read(f.id))) (bad++, console.error(`✗ level ${f.id}: ${why}`));
    if (bad) process.exit(1);
    console.log(`✓ ${fits().length} levels are their bases, inside their tiers`);
  } else {
    console.error('usage: shelf-build fit try|match|write|table|measure|check');
    process.exit(1);
  }
}
