// Chapters as the level select shows them (docs/09 §7): runs of levels (50 by default) with a picture each.
// Maths in core/meta/chapters.ts; pictures bg/chapter_<n> (game_ui.json chapterPictures), name CHAPTER_N.
import * as Chapters from '../core/meta/chapters';
import { App } from '../services/app';
import { tr } from './i18n';

export type ChapterView = Chapters.Span;

/** Chapters reach as far as the level count, or the player's level when it is past it (levels loop after the last one) */
function top(): number {
  return Math.max(App.config.levelCount, App.save.data.level, App.reach());
}

/** The chapters the level select shows */
export function chapterList(): ChapterView[] {
  return Chapters.spans(App.config.eco, top(), App.config.ui.chapterPictures);
}

/** The chapter of a level (past the last chapter's start: the last chapter) */
export function chapterOf(level: number): ChapterView | null {
  const all = chapterList();
  const i = Chapters.forLevel(App.config.eco, level);
  return all.find((c) => c.index === i) ?? all[all.length - 1] ?? null;
}

export function chapterState(c: ChapterView): Chapters.ChapterState {
  return Chapters.stateOf(c, App.save.data.level, App.reach());
}

export function chapterDone(c: ChapterView): number {
  return Chapters.doneIn(c, App.save.data.level);
}

export function chapterName(c: ChapterView): string {
  return tr('CHAPTER_N', c.index + 1);
}

/** The chapter's picture: the level background, and the middle strip of it on the chapter card */
export const chapterBg = (c: ChapterView): string => `bg/chapter_${c.picture}`;
