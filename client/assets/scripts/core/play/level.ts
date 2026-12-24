// Neutral level shell: what the pages, the save and the settlement need to know of a level. The game's own level type (sample:
// core/demo/level.ts) puts its fields beside these; nothing here knows the rules of the board.

export type LevelKind = 'normal' | 'hard' | 'boss';

export interface GameLevel {
  /** Number of the level's content (after the last level the contents come again, Meta.levelFile) */
  id: number;
  kind: LevelKind;
}

/** Short print of a text (FNV-1a, 32 bits, hex) */
export function fingerprint(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** Tells one content from another: an online level can change between two starts, an unfinished one then no longer fits */
export function levelPrint(lv: GameLevel): string {
  return fingerprint(JSON.stringify(lv));
}
