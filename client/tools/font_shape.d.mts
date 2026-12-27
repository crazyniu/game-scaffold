export interface OpenFont {
  font: unknown;
  has: Set<number>;
}
export function csvRows(text: string): string[][];
export function langFonts(resTs: string): Record<string, string>;
export function openFont(bytes: Uint8Array): OpenFont;
export function missingGlyphs(font: OpenFont, texts: string[]): { boxes: string[]; letters: string[] };
/** Letters with a contour of one or two points */
export function scraps(bytes: Uint8Array): number;
export function checkGame(root: string): { checked: number; out: string[] };
