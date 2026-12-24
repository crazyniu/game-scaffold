// Publish levels to R2 (./run.sh level-publish, docs/15-online-levels.md). run.sh runs the level checks first.
//
//   ./run.sh level-publish                 publish every level file in config/levels (total = highest level)
//   ./run.sh level-publish --to 120        publish levels 1..120 only
//   ./run.sh level-publish --total 100     publish what is there but let the game play only up to 100
//   ./run.sh level-publish --dry-run       show what would change, upload nothing
//   ./run.sh level-publish --status        show the live manifest
//   ./run.sh level-publish --live 3        point the live manifest back (or forward) to version 3
//   ... --out <folder>                     all of this in a folder instead of the bucket: no network, no credentials
//
// Packs are immutable files (v<version>/p<from>.json); an unchanged pack keeps its old file, so players download
// only what changed. Every version's manifest stays in manifests/v<n>.json for --live.
// Credentials: ~/.config/littlejoy/levels-r2.json (or LEVELS_R2_CREDS), a token for the levels bucket only. Never commit it.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  GAME_ID,
  levelName,
  levelOf,
  manifestProblem,
  PACK_SIZE,
  packFile,
  prefix,
  type Manifest,
  type OnlineLevelsConfig,
  type PackRef,
} from '../../assets/scripts/core/levels/online';
import { r2, sha, type Creds } from './r2';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');
export const LEVEL_DIR = join(ROOT, 'client/assets/resources/config/levels');
const MANIFEST_CACHE = 'public, max-age=60';
const PACK_CACHE = 'public, max-age=31536000, immutable';

/** Where the files go: the bucket, or a folder */
export interface Target {
  get(key: string): Promise<string | null>;
  put(key: string, body: string, cache: string): Promise<unknown>;
}

const bucket = (c: Creds): Target => ({
  get: (key) => r2(c, 'GET', key),
  put: (key, body, cache) => r2(c, 'PUT', key, body, { 'content-type': 'application/json', 'cache-control': cache }),
});

export const folder = (dir: string): Target => ({
  get: async (key) => (existsSync(join(dir, key)) ? readFileSync(join(dir, key), 'utf8') : null),
  put: async (key, body) => {
    mkdirSync(dirname(join(dir, key)), { recursive: true });
    writeFileSync(join(dir, key), body);
  },
});

/** The game's own settings (game.json). Throws when the game ships all its levels in the package */
export function onlineConfig(text: string): OnlineLevelsConfig {
  const { codeName, onlineLevels: ol } = JSON.parse(text);
  if (!ol?.enabled) throw new Error('game.json onlineLevels.enabled is not true: this game ships all its levels in the package');
  if (!GAME_ID.test(codeName)) throw new Error(`codeName ${codeName} is not a valid game id`);
  return { url: ol.url, game: codeName, rules: ol.rules, bundled: ol.bundled };
}

interface Built {
  from: number;
  to: number;
  body: string;
  sha256: string;
}

export function buildPacks(dir: string, upTo?: number): Built[] {
  const byLevel = new Map<number, string[]>();
  for (const f of existsSync(dir) ? readdirSync(dir) : []) {
    if (!f.endsWith('.json')) continue;
    const name = f.slice(0, -5);
    const lv = levelOf(name);
    if (lv === null) continue; // e.g. showcase.json: not a numbered level, stays in the package
    if (!byLevel.has(lv)) byLevel.set(lv, []);
    byLevel.get(lv)!.push(name);
  }
  const top = upTo ?? Math.max(0, ...Array.from(byLevel.keys()));
  if (top < 1) throw new Error(`no level files in ${dir}`);
  for (let lv = 1; lv <= top; lv++) {
    if (!byLevel.get(lv)?.includes(levelName(lv))) throw new Error(`${levelName(lv)}.json is missing: levels must run from 1 to ${top} without gaps`);
  }
  const packs: Built[] = [];
  for (let from = 1; from <= top; from += PACK_SIZE) {
    const to = Math.min(top, from + PACK_SIZE - 1);
    const files: Record<string, unknown> = {};
    for (let lv = from; lv <= to; lv++) {
      for (const name of byLevel.get(lv)!.sort()) files[name] = JSON.parse(readFileSync(join(dir, name + '.json'), 'utf8'));
    }
    const body = JSON.stringify({ files });
    packs.push({ from, to, body, sha256: sha(body) });
  }
  return packs;
}

type Say = (line: string) => void;
const about = (m: Manifest | null): string => (m ? `v${m.version}, ${m.total} levels, ${m.packs.length} packs, published ${m.published}` : 'nothing published');

const liveManifest = async (t: Target, cfg: OnlineLevelsConfig): Promise<Manifest | null> => {
  const text = await t.get(`${prefix(cfg.game, cfg.rules)}/manifest.json`);
  return text ? (JSON.parse(text) as Manifest) : null;
};

/** Upload the packs that changed, then the manifest that names them */
export async function publish(t: Target, cfg: OnlineLevelsConfig, packs: Built[], o: { total?: number; dryRun?: boolean }, say: Say = console.log): Promise<void> {
  const base = prefix(cfg.game, cfg.rules);
  const top = packs[packs.length - 1].to;
  const total = o.total ?? top;
  if (total > top) throw new Error(`--total ${total} is above the highest level published (${top})`);
  if (top < cfg.bundled) say(`! only ${top} levels: fewer than the ${cfg.bundled} the package ships`);
  const live = await liveManifest(t, cfg);
  // Versions only go up, also after a rollback: the new one is above every version ever published
  let version = (live?.version ?? 0) + 1;
  while (await t.get(`${base}/manifests/v${version}.json`)) version++;
  const refs: PackRef[] = [];
  const upload: Built[] = [];
  for (const p of packs) {
    const old = live?.packs.find((q) => q.from === p.from && q.to === p.to && q.sha256 === p.sha256);
    if (!old) upload.push(p);
    refs.push({ from: p.from, to: p.to, file: old ? old.file : packFile(version, p.from), sha256: p.sha256, bytes: Buffer.byteLength(p.body) });
  }
  const m: Manifest = { game: cfg.game, rules: cfg.rules, version, total, published: new Date().toISOString(), packs: refs };
  const problem = manifestProblem(m);
  if (problem) throw new Error(`manifest check failed: ${problem}`);
  if (live && live.total === m.total && !upload.length && live.packs.length === refs.length) {
    say(`nothing changed (${about(live)})`);
    return;
  }
  say(`live: ${about(live)}\nnew:  v${version}, ${total} levels, ${refs.length} packs; upload ${upload.length} pack(s)`);
  for (const p of upload) say(`  ${packFile(version, p.from)}  levels ${p.from}-${p.to}  ${(Buffer.byteLength(p.body) / 1024).toFixed(0)} KB`);
  if (o.dryRun) {
    say('(dry run, nothing uploaded)');
    return;
  }
  for (const p of upload) await t.put(`${base}/${packFile(version, p.from)}`, p.body, PACK_CACHE);
  const body = JSON.stringify(m);
  await t.put(`${base}/manifests/v${version}.json`, body, MANIFEST_CACHE);
  // Manifest last: a device never sees a manifest whose packs are not uploaded yet
  await t.put(`${base}/manifest.json`, body, MANIFEST_CACHE);
  if ((await t.get(`${base}/manifest.json`)) !== body) throw new Error('read-back of manifest.json does not match what was uploaded');
  say(`published v${version}: ${cfg.url}/${base}/manifest.json (devices pick it up within a minute)`);
}

/** Point the live manifest at a version published before */
export async function goLive(t: Target, cfg: OnlineLevelsConfig, version: number, dryRun: boolean, say: Say = console.log): Promise<void> {
  const base = prefix(cfg.game, cfg.rules);
  const text = await t.get(`${base}/manifests/v${version}.json`);
  if (!text) throw new Error(`version ${version} was never published`);
  const m = JSON.parse(text) as Manifest;
  const problem = manifestProblem(m);
  if (problem) throw new Error(`manifests/v${version}.json: ${problem}`);
  say(`live: ${about(await liveManifest(t, cfg))}\n  ->  ${about(m)}`);
  if (!dryRun) await t.put(`${base}/manifest.json`, JSON.stringify(m), MANIFEST_CACHE);
  say(dryRun ? '(dry run, nothing changed)' : 'done; devices pick it up within a minute (manifest cache)');
}

function args(): Record<string, string | true> {
  const out: Record<string, string | true> = {};
  const a = process.argv.slice(2);
  for (let i = 0; i < a.length; i++) {
    if (!a[i].startsWith('--')) throw new Error(`unexpected argument ${a[i]}`);
    const k = a[i].slice(2);
    if (['dry-run', 'status'].includes(k)) out[k] = true;
    else if (['to', 'total', 'live', 'creds', 'out'].includes(k) && a[i + 1] !== undefined) out[k] = a[++i];
    else throw new Error(`unknown option --${k}`);
  }
  return out;
}

function intArg(v: string | true | undefined, name: string): number | undefined {
  if (v === undefined) return undefined;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1) throw new Error(`--${name} needs a positive whole number`);
  return n;
}

async function main(): Promise<void> {
  const a = args();
  const cfg = onlineConfig(readFileSync(join(ROOT, 'game.json'), 'utf8'));
  const live = intArg(a.live, 'live');
  // The level files first: a gap or a broken file shows before the bucket is asked
  const packs = a.status || live !== undefined ? [] : buildPacks(LEVEL_DIR, intArg(a.to, 'to'));
  const credsFile = typeof a.creds === 'string' ? a.creds : process.env.LEVELS_R2_CREDS ?? join(homedir(), '.config/littlejoy/levels-r2.json');
  const t = typeof a.out === 'string' ? folder(a.out) : bucket(JSON.parse(readFileSync(credsFile, 'utf8')) as Creds);
  if (a.status) console.log(`${cfg.url}/${prefix(cfg.game, cfg.rules)}/manifest.json: ${about(await liveManifest(t, cfg))}`);
  else if (live !== undefined) await goLive(t, cfg, live, a['dry-run'] === true);
  else await publish(t, cfg, packs, { total: intArg(a.total, 'total'), dryRun: a['dry-run'] === true });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e: Error) => {
    console.error(`level-publish: ${e.message}`);
    process.exit(1);
  });
}
