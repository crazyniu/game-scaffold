// One level, played by its own solution: what `level-verify`, `level-readback` and the tests ask of every level.
// A new gameplay puts its rules here (docs/02): the check comes from a source folder, so the readback can use the rules of a published app.
import { join } from 'node:path';
import type { DemoLevel } from '../../assets/scripts/core/demo/level';
import type * as RulesType from '../../assets/scripts/core/demo/rules';

/** What is wrong with this level file under the rules in `root` (a checkout of the repo), or null */
export type Check = (file: unknown) => string | null;

export async function levelCheck(root: string): Promise<Check> {
  const Rules = (await import(join(root, 'client/assets/scripts/core/demo/rules.ts'))) as typeof RulesType;
  return (file) => {
    const lv = file as DemoLevel;
    const s = Rules.GameState.fromLevel(lv);
    for (const i of lv.ref) Rules.tap(s, i);
    return s.status === Rules.Status.WON ? null : 'its solution does not win';
  };
}
