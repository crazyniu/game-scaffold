// What a game's pages keep although the look checks would report it: tools/ui/accepted.json (docs/09 section 6). Used by rules.ts,
// home_picture.ts and tests/uiLayout.test.ts. A live game takes the tools over without changing a page the owner did not ask to change
// (owner 2026-12-22 on Waddle Out: 「不用改，就用左边的，我没让你改。」). Real faults can't be switched off, only accepted one by one.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export interface Accepted {
  look: { check: boolean; reason: string };
  accepted: { rule: string; file?: string; text?: string; reason: string }[];
}

export interface Found {
  rule: string;
  file: string;
  text: string;
}

/** Rules about faults a player sees in any design: shapes iOS loses, pictures that are not there, a level left at the old window size */
export const FAULTS = ['shape', 'helper', 'picture', 'resize'];

/** Never accepted: the reason given for one caller says nothing about the next */
export const NEVER = ['helper'];

export function readAccepted(): Accepted {
  const file = fileURLToPath(new URL('./accepted.json', import.meta.url));
  if (!existsSync(file)) return { look: { check: true, reason: '' }, accepted: [] };
  return JSON.parse(readFileSync(file, 'utf8')) as Accepted;
}

/**
 * What is left to report. `rules` = the rules the caller has just checked in full: only their entries can be out of date.
 * wrong = faults of the list itself: no reason, or nothing there any more that it accepts
 */
export function sift<T extends Found>(found: T[], list: Accepted, rules: string[]): { left: T[]; kept: number; wrong: string[] } {
  const wrong: string[] = [];
  if (!list.look.check && !list.look.reason.trim()) wrong.push('look.check is false without a reason');
  const used = new Set<number>();
  const left = found.filter((p) => {
    if (!list.look.check && !FAULTS.includes(p.rule)) return false;
    if (NEVER.includes(p.rule)) return true;
    const i = list.accepted.findIndex((a) => a.rule === p.rule && (a.file === undefined || a.file === p.file) && (a.text === undefined || p.text.includes(a.text)));
    if (i >= 0) used.add(i);
    return i < 0;
  });
  list.accepted.forEach((a, i) => {
    const what = [a.rule, a.file, a.text].filter(Boolean).join(' ');
    if (a.file === undefined && a.text === undefined) wrong.push(`${what}: name the file or the text, a whole rule can't be accepted`);
    if (NEVER.includes(a.rule)) return void wrong.push(`${what}: '${a.rule}' can't be accepted, draw through drawn() of ui/drawn.ts`);
    if (!a.reason.trim()) wrong.push(`${what}: no reason`);
    if (rules.includes(a.rule) && !used.has(i) && (list.look.check || FAULTS.includes(a.rule))) wrong.push(`${what}: nothing there any more, take the entry out`);
  });
  return { left, kept: found.length - left.length, wrong };
}
