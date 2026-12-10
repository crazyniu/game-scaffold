// Progress pictures (scaffold #28, meta loop #31; owner 2026-12-10): every cleared level reveals one piece of a big picture,
// a finished picture gives a reward (boosters + some coins) and the next one starts. Replaces the home milestone bar.
// Pieces follow the cleared level count (`save.level - 1`), so replaying old levels adds nothing and cloud saves need no merge;
// the save only remembers what home has already shown (`seen`) and how many finished pictures were rewarded (`claimed`).
// Config: home.json `pictures`. Pure logic.
import type { EconomyConfig, Reward } from '../config';
import type { Rng } from '../rng/rng';
import { grant } from './album';
import type { Prize, SaveData } from './save';

export interface PicturesConfig {
  /** Pieces across and down (cols x rows = levels per picture; 4 x 5 = 20 = one chapter) */
  cols: number;
  rows: number;
  /** Picture ids in order (image `ui/picture/<id>`, name `PIC_<ID>`); after the last one the list starts over */
  list: string[];
  /** Given when a picture is finished (claimed on the reveal popup) */
  reward: Reward;
}

export interface PicturesSave {
  /** Cleared levels home has already revealed; -1 = not started (first home arrival takes the current count, no replay) */
  seen: number;
  /** Finished pictures already rewarded; -1 = not started */
  claimed: number;
}

/** Pieces per picture */
export function per(cfg: PicturesConfig): number {
  return Math.max(1, Math.trunc(cfg.cols) * Math.trunc(cfg.rows));
}

/** Cleared levels (the next level to play is `save.level`) */
export function cleared(save: SaveData): number {
  return Math.max(0, save.level - 1);
}

export interface PictureState {
  /** Which picture this is, counting from 0 across rounds (n-th picture the player works on) */
  index: number;
  /** Its id in the list */
  id: string;
  /** Pieces revealed in it (0 .. per - 1; a finished picture rolls over to the next one at 0) */
  pieces: number;
  /** Finished pictures so far */
  done: number;
}

/** Where the pictures stand after `n` cleared levels */
export function at(cfg: PicturesConfig, n: number): PictureState {
  const k = per(cfg);
  const done = Math.floor(Math.max(0, n) / k);
  const list = cfg.list.length ? cfg.list : ['p1'];
  return { index: done, id: list[done % list.length], pieces: Math.max(0, n) % k, done };
}

/** Current picture for this save */
export function current(save: SaveData, cfg: PicturesConfig): PictureState {
  return at(cfg, cleared(save));
}

/** On save load (services/app.ts) and again before reading: a save without pictures starts from its current progress, no reveal of past levels, no reward for past pictures */
export function init(save: SaveData, cfg: PicturesConfig): void {
  const p = save.home.pictures;
  const n = cleared(save);
  if (p.seen < 0 || p.seen > n) p.seen = n;
  if (p.claimed < 0) p.claimed = at(cfg, n).done;
}

/** What home should reveal now: the cleared count shown last time and now; null when nothing new */
export function pending(save: SaveData, cfg: PicturesConfig): { from: number; to: number } | null {
  init(save, cfg);
  const to = cleared(save);
  return save.home.pictures.seen < to ? { from: save.home.pictures.seen, to } : null;
}

/** Revealed: remember it so it isn't shown again */
export function markSeen(save: SaveData): void {
  save.home.pictures.seen = Math.max(save.home.pictures.seen, cleared(save));
}

/** Finished pictures whose reward hasn't been given */
export function unclaimed(save: SaveData, cfg: PicturesConfig): number {
  init(save, cfg);
  return Math.max(0, current(save, cfg).done - save.home.pictures.claimed);
}

/** Give the reward for every finished, unrewarded picture (normally one). Returns the prizes, or null when there is none */
export function claim(save: SaveData, cfg: PicturesConfig, now: number, eco: EconomyConfig, rng: Rng): Prize[] | null {
  const n = unclaimed(save, cfg);
  if (n <= 0) return null;
  const r = cfg.reward;
  const sum: Reward = {
    coins: (r.coins ?? 0) * n || undefined,
    tools: (r.tools ?? 0) * n || undefined,
    skills: (r.skills ?? 0) * n || undefined,
    unlimited: (r.unlimited ?? 0) * n || undefined,
  };
  save.home.pictures.claimed += n;
  return grant(save, sum, now, eco, rng);
}

/** Gallery card state for list slot i: finished at least once, the current one (with pieces), or not reached */
export function slot(save: SaveData, cfg: PicturesConfig, i: number): { state: 'done' | 'current' | 'locked'; pieces: number } {
  const c = current(save, cfg);
  const len = Math.max(1, cfg.list.length);
  if (c.index >= len) return c.index % len === i ? { state: 'current', pieces: c.pieces } : { state: 'done', pieces: per(cfg) };
  if (i < c.index) return { state: 'done', pieces: per(cfg) };
  if (i === c.index) return { state: 'current', pieces: c.pieces };
  return { state: 'locked', pieces: 0 };
}

/** Pictures finished at least once, capped at the list length ("Finished x / N") */
export function finishedCount(save: SaveData, cfg: PicturesConfig): number {
  return Math.min(cfg.list.length, current(save, cfg).done);
}

/** Which pieces are revealed after `pieces` levels: piece k is revealed when k < pieces. Order is a fixed shuffle per picture
 *  so pieces pop up across the picture instead of row by row (returns the reveal rank of each cell, row-major) */
export function revealOrder(cfg: PicturesConfig, id: string): number[] {
  const k = per(cfg);
  const cells = Array.from({ length: k }, (_, i) => i);
  // simple deterministic shuffle seeded by the id (no Math.random in core)
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619) >>> 0;
  for (let i = k - 1; i > 0; i--) {
    h = (Math.imul(h, 1103515245) + 12345) >>> 0;
    const j = h % (i + 1);
    [cells[i], cells[j]] = [cells[j], cells[i]];
  }
  const rank = new Array<number>(k);
  cells.forEach((cell, r) => (rank[cell] = r));
  return rank;
}
