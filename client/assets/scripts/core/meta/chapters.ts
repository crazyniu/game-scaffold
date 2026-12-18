// Chapters: a run of levels (50 by default) with its own picture; the level select lists them as cards and opens one as a
// page with its levels in a grid (docs/09 §7). Values in economy.json `chapters`, the number of pictures in game_ui.json
// `chapterPictures`.
import type { Chapter, EconomyConfig } from '../config';

export function list(eco: EconomyConfig): Chapter[] {
  return eco.chapters ?? [];
}

/** Index of the chapter level `level` belongs to (past the last chapter's start: the last one) */
export function forLevel(eco: EconomyConfig, level: number): number {
  const all = list(eco);
  let at = 0;
  for (let i = 0; i < all.length; i++) if (level >= all[i].levelFrom) at = i;
  return at;
}

/** Which of the drawn pictures chapter i shows (1-based; they repeat in order past the last one) */
export function pictureOf(i: number, pictures: number): number {
  return (i % Math.max(1, pictures)) + 1;
}

export interface Span {
  /** 0-based index in economy.json `chapters` */
  index: number;
  id: string;
  /** First and last level shown in the chapter */
  from: number;
  to: number;
  picture: number;
}

/**
 * The chapters the level select shows: those that start at or before `top` (the larger of the level count and the
 * player's level, so the current level always has a chapter); each ends before the next one starts, the last at `top`
 */
export function spans(eco: EconomyConfig, top: number, pictures: number): Span[] {
  const all = list(eco);
  const out: Span[] = [];
  for (let i = 0; i < all.length && all[i].levelFrom <= top; i++) {
    const next = all[i + 1]?.levelFrom ?? Number.MAX_SAFE_INTEGER;
    out.push({ index: i, id: all[i].id, from: all[i].levelFrom, to: Math.min(next - 1, top), picture: pictureOf(i, pictures) });
  }
  return out;
}

export type ChapterState = 'done' | 'current' | 'open' | 'locked';

/** Where the player (next level `level`; test builds reach further, `reach`) stands in a chapter */
export function stateOf(s: Span, level: number, reach: number): ChapterState {
  if (level > s.to) return 'done';
  if (level >= s.from) return 'current';
  return s.from <= reach ? 'open' : 'locked';
}

/** Levels of the chapter already won */
export function doneIn(s: Span, level: number): number {
  return Math.max(0, Math.min(s.to, level - 1) - s.from + 1);
}
