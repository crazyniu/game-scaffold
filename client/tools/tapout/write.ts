import { BoardLevel } from '../../assets/scripts/core/tapout/board';

/** a level file: one unit / obstacle / overlay per line, like the source files */
export function write(b: BoardLevel): string {
  const list = (a: unknown[]): string => (a.length === 0 ? '[]' : `[\n    ${a.map((x) => JSON.stringify(x)).join(',\n    ')}\n  ]`);
  const head = { ...b } as Record<string, unknown>;
  delete head.units;
  delete head.obstacles;
  delete head.overlays;
  const lines = Object.entries(head).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`);
  lines.push(`  "units": ${list(b.units)}`, `  "obstacles": ${list(b.obstacles)}`, `  "overlays": ${list(b.overlays)}`);
  return `{\n${lines.join(',\n')}\n}\n`;
}
