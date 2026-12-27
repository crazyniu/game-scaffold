// Read the published levels back the way the app does (./run.sh level-readback, docs/15 §5):
//
//   ./run.sh level-readback --app=<commit>                 every published level
//   ./run.sh level-readback 1-50 --app=<commit>            these levels
//   ./run.sh level-readback --app=<commit> --from=3        also on a device that already holds published version 3
//
// The loader and the rules come from the commit the app in the store was built from, the answers from the live server. Every level
// must be the file in this repo and be won by its solution under the app's rules. Reads only, needs no credentials.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { levelName, manifestUrl, type OnlineLevelsConfig } from '../../assets/scripts/core/levels/online';
import type { LevelStore as Store } from '../../assets/scripts/services/levels';
import { levelCheck } from './check';
import { LEVEL_DIR, onlineConfig, ROOT } from './publish';

type Get = (url: string) => Promise<string | null>;

export interface Readback {
  /** Checkout the app was built from: its loader and its rules */
  root: string;
  cfg: OnlineLevelsConfig;
  get: Get;
  /** The level files that were published */
  dir: string;
  /** First and last level to look at; none = all of them */
  range?: [number, number];
  /** Published version a device already holds */
  from?: number;
}

/** Throws at the first level that is not right; the lines say what was looked at */
export async function readBack(o: Readback): Promise<string[]> {
  const { LevelStore } = (await import(join(o.root, 'client/assets/scripts/services/levels.ts'))) as { LevelStore: typeof Store };
  const problem = await levelCheck(o.root);
  const lines: string[] = [];
  const look = async (what: string, disk: Map<string, string>): Promise<void> => {
    const s = new LevelStore(device(o.get, disk), o.cfg, async () => null);
    if (!(await s.refresh(o.range?.[0]))) throw new Error('no manifest on the server');
    const live = JSON.parse((await o.get(manifestUrl(o.cfg)))!).version as number;
    if (s.version !== live) throw new Error(`${what}: the app stays on v${s.version}, the server has v${live}`);
    const [a, b] = o.range ?? [1, s.total(0)];
    for (let id = a; id <= b; id++) {
      const got = await s.level(levelName(id));
      const own = JSON.parse(readFileSync(join(o.dir, levelName(id) + '.json'), 'utf8')) as unknown;
      if (JSON.stringify(got) !== JSON.stringify(own)) throw new Error(`${what}: level ${id} is not the file in this repo`);
      const bad = problem(got);
      if (bad) throw new Error(`${what}: level ${id}: ${bad}`);
    }
    lines.push(`✓ ${what}: r${o.cfg.rules} v${s.version}, ${s.total(0)} levels; ${a}-${b} are this repo's files and are won under the app's rules`);
  };
  await look('fresh device', new Map());
  if (o.from !== undefined) {
    const disk = new Map<string, string>();
    const then = new LevelStore(device((url) => o.get(url.replace(/manifest\.json$/, `manifests/v${o.from}.json`)), disk), o.cfg, async () => null);
    if (!(await then.refresh())) throw new Error(`version ${o.from} was never published`);
    await look(`device with v${o.from}`, disk);
  }
  return lines;
}

const device = (get: Get, disk: Map<string, string>): ConstructorParameters<typeof Store>[0] => ({
  httpGet: get,
  loadData: (k) => disk.get(k) ?? '',
  saveData: (k, v) => void (v ? disk.set(k, v) : disk.delete(k)),
});

async function main(): Promise<void> {
  const opt = (k: string): string | undefined => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
  const app = opt('app');
  if (!app) throw new Error('--app=<commit the app in the store was built from> is missing');
  const from = opt('from');
  if (from !== undefined && !/^\d+$/.test(from)) throw new Error('--from needs a published version, a number');
  const range = process.argv.slice(2).find((a) => !a.startsWith('--'));
  if (range && !/^\d+(-\d+)?$/.test(range)) throw new Error(`levels ${range}: write 7 or 1-50`);
  const [a, b = a] = (range ?? '').split('-').map(Number);
  const commit = execFileSync('git', ['rev-parse', '--verify', '--end-of-options', `${app}^{commit}`], { cwd: ROOT, encoding: 'utf8' }).trim();
  const root = mkdtempSync(join(tmpdir(), 'readback-'));
  try {
    const tar = execFileSync('git', ['archive', commit, 'client/assets/scripts/core', 'client/assets/scripts/services', 'client/package.json', 'client/assets/resources/config', 'game.json'], { cwd: ROOT, maxBuffer: 1 << 28 });
    execFileSync('tar', ['x', '-C', root], { input: tar });
    const get: Get = async (url) => {
      const r = await fetch(url);
      return r.ok ? r.text() : null;
    };
    const cfg = onlineConfig(readFileSync(join(root, 'game.json'), 'utf8'));
    const lines = await readBack({ root, cfg, get, dir: LEVEL_DIR, range: range ? [a, b] : undefined, from: from === undefined ? undefined : Number(from) });
    for (const line of lines) console.log(line);
  } finally {
    rmSync(root, { recursive: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e: Error) => {
    console.error(`level-readback: ${e.message}`);
    process.exit(1);
  });
}
