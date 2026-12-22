export interface OpenFont {
  font: unknown;
  has: Set<number>;
}
export function csvRows(text: string): string[][];
export function langFonts(resTs: string): Record<string, string>;
export function openFont(bytes: Uint8Array): OpenFont;
export function missingGlyphs(font: OpenFont, texts: string[]): { boxes: string[]; letters: string[] };
export function checkGame(root: string): { checked: number; out: string[] };
