// Publish levels to R2 (./run.sh level-publish, docs/15-online-levels.md). run.sh runs the level checks first.
//
//   ./run.sh level-publish                 publish every level file in config/levels (total = highest level)
//   ./run.sh level-publish --to 120        publish levels 1..120 only
//   ./run.sh level-publish --total 100     publish what is there but let the game play only up to 100
//   ./run.sh level-publish --dry-run       show what would change, upload nothing
//   ./run.sh level-publish --status        show the live manifest
//   ./run.sh level-publish --live 3        point the live manifest back (or forward) to version 3
//
// Packs are immutable files (v<version>/p<from>.json); an unchanged pack keeps its old file, so players download
// only what changed. Every version's manifest stays in manifests/v<n>.json for --live.
// Credentials: ~/.config/littlejoy/levels-r2.json (or LEVELS_R2_CREDS), a token for the levels bucket only. Never commit it.
import crypto from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  GAME_ID,
  levelOf,
  manifestProblem,
  PACK_SIZE,
  packFile,
  prefix,
  type Manifest,
  type PackRef,
} from '../../assets/scripts/core/levels/online';

interface Creds {
  accountId: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const LEVEL_DIR = join(ROOT, 'client/assets/resources/config/levels');
const MANIFEST_CACHE = 'public, max-age=60';
const PACK_CACHE = 'public, max-age=31536000, immutable';

// ---- R2 through its S3 API (SigV4, no dependencies) ----
const sha = (d: string | Buffer): string => crypto.createHash('sha256').update(d).digest('hex');
const hmac = (k: string | Buffer, d: string): Buffer => crypto.createHmac('sha256', k).update(d).digest();
const enc = (s: string): string => encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());

async function r2(c: Creds, method: 'GET' | 'PUT', key: string, body?: string, headers: Record<string, string> = {}): Promise<string | null> {
  const host = `${c.accountId}.r2.cloudflarestorage.com`;
  const path = `/${c.bucket}/${key.split('/').map(enc).join('/')}`;
  const amz = new Date().toISOString().replace(/[-:]|\.\d{3}/g, '');
  const day = amz.slice(0, 8);
  const payload = sha(body ?? '');
  const h: Record<string, string> = { host, 'x-amz-content-sha256': payload, 'x-amz-date': amz };
  for (const [k, v] of Object.entries(headers)) h[k.toLowerCase()] = v;
  const names = Object.keys(h).sort();
  const canon = [method, path, '', names.map((n) => `${n}:${h[n].trim()}\n`).join(''), names.join(';'), payload].join('\n');
  const scope = `${day}/auto/s3/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', amz, scope, sha(canon)].join('\n');
  const kSign = hmac(hmac(hmac(hmac('AWS4' + c.secretAccessKey, day), 'auto'), 's3'), 'aws4_request');
  h.authorization = `AWS4-HMAC-SHA256 Credential=${c.accessKeyId}/${scope}, SignedHeaders=${names.join(';')}, Signature=${crypto.createHmac('sha256', kSign).update(toSign).digest('hex')}`;
  delete h.host;
  const res = await fetch(`https://${host}${path}`, { method, headers: h, body });
  if (method === 'GET' && res.status === 404) return null;
  if (!res.ok) throw new Error(`R2 ${method} ${key}: ${res.status} ${(await res.text()).slice(0, 300)}`);
  return res.text();
}

const put = (c: Creds, key: string, body: string, cache: string): Promise<string | null> =>
  r2(c, 'PUT', key, body, { 'content-type': 'application/json', 'cache-control': cache });

// ---- arguments and game settings ----
function args(): Record<string, string | true> {
  const out: Record<string, string | true> = {};
  const a = process.argv.slice(2);
  for (let i = 0; i < a.length; i++) {
    if (!a[i].startsWith('--')) throw new Error(`unexpected argument ${a[i]}`);
    const k = a[i].slice(2);
    if (['dry-run', 'status'].includes(k)) out[k] = true;
    else if (['to', 'total', 'live', 'creds'].includes(k) && a[i + 1] !== undefined) out[k] = a[++i];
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

// ---- building packs from the level files ----
interface Built {
  from: number;
  to: number;
  body: string;
  sha256: string;
}

function buildPacks(upTo: number | undefined): { packs: Built[]; top: number } {
  const byLevel = new Map<number, string[]>();
  for (const f of readdirSync(LEVEL_DIR)) {
    if (!f.endsWith('.json')) continue;
    const name = f.slice(0, -5);
    const lv = levelOf(name);
    if (lv === null) continue; // e.g. showcase.json: not a numbered level, stays in the package
    if (!byLevel.has(lv)) byLevel.set(lv, []);
    byLevel.get(lv)!.push(name);
  }
  const top = upTo ?? Math.max(0, ...Array.from(byLevel.keys()));
  if (top < 1) throw new Error(`no level files in ${LEVEL_DIR}`);
  for (let lv = 1; lv <= top; lv++) {
    const base = `level_${String(lv).padStart(4, '0')}`;
    if (!byLevel.get(lv)?.includes(base)) throw new Error(`${base}.json is missing: levels must run from 1 to ${top} without gaps`);
  }
  const packs: Built[] = [];
  for (let from = 1; from <= top; from += PACK_SIZE) {
    const to = Math.min(top, from + PACK_SIZE - 1);
    const files: Record<string, unknown> = {};
    for (let lv = from; lv <= to; lv++) {
      for (const name of byLevel.get(lv)!.sort()) files[name] = JSON.parse(readFileSync(join(LEVEL_DIR, name + '.json'), 'utf8'));
    }
    const body = JSON.stringify({ files });
    packs.push({ from, to, body, sha256: sha(body) });
  }
  return { packs, top };
}

async function main(): Promise<void> {
  const a = args();
  const game = JSON.parse(readFileSync(join(ROOT, 'game.json'), 'utf8'));
  const ol = game.onlineLevels;
  if (!ol?.enabled) throw new Error('game.json onlineLevels.enabled is not true: this game ships all its levels in the package');
  const id: string = game.codeName;
  if (!GAME_ID.test(id)) throw new Error(`codeName ${id} is not a valid game id`);
  const base = `${prefix(id, ol.rules)}`;
  const credsFile = typeof a.creds === 'string' ? a.creds : process.env.LEVELS_R2_CREDS ?? join(homedir(), '.config/littlejoy/levels-r2.json');
  const creds = JSON.parse(readFileSync(credsFile, 'utf8')) as Creds;
  const liveText = await r2(creds, 'GET', `${base}/manifest.json`);
  const live = liveText ? (JSON.parse(liveText) as Manifest) : null;
  const say = (m: Manifest | null): string => (m ? `v${m.version}, ${m.total} levels, ${m.packs.length} packs, published ${m.published}` : 'nothing published');

  if (a.status) {
    console.log(`${ol.url}/${base}/manifest.json: ${say(live)}`);
    return;
  }

  const liveVersion = intArg(a.live, 'live');
  if (liveVersion !== undefined) {
    const text = await r2(creds, 'GET', `${base}/manifests/v${liveVersion}.json`);
    if (!text) throw new Error(`version ${liveVersion} was never published`);
    const m = JSON.parse(text) as Manifest;
    const problem = manifestProblem(m);
    if (problem) throw new Error(`manifests/v${liveVersion}.json: ${problem}`);
    console.log(`live: ${say(live)}\n  ->  ${say(m)}`);
    if (!a['dry-run']) await put(creds, `${base}/manifest.json`, JSON.stringify(m), MANIFEST_CACHE);
    console.log(a['dry-run'] ? '(dry run, nothing changed)' : 'done; devices pick it up within a minute (manifest cache)');
    return;
  }

  const { packs, top } = buildPacks(intArg(a.to, 'to'));
  const total = intArg(a.total, 'total') ?? top;
  if (total > top) throw new Error(`--total ${total} is above the highest level published (${top})`);
  if (top < ol.bundled) console.log(`! only ${top} levels: fewer than the ${ol.bundled} the package ships`);
  // Versions only go up, also after a rollback: the new one is above every version ever published
  let version = (live?.version ?? 0) + 1;
  while (await r2(creds, 'GET', `${base}/manifests/v${version}.json`)) version++;
  const refs: PackRef[] = [];
  const upload: Built[] = [];
  for (const p of packs) {
    const old = live?.packs.find((q) => q.from === p.from && q.to === p.to && q.sha256 === p.sha256);
    if (!old) upload.push(p);
    refs.push({ from: p.from, to: p.to, file: old ? old.file : packFile(version, p.from), sha256: p.sha256, bytes: Buffer.byteLength(p.body) });
  }
  const m: Manifest = { game: id, rules: ol.rules, version, total, published: new Date().toISOString(), packs: refs };
  const problem = manifestProblem(m);
  if (problem) throw new Error(`manifest check failed: ${problem}`);
  if (live && live.total === m.total && !upload.length && live.packs.length === refs.length) {
    console.log(`nothing changed (${say(live)})`);
    return;
  }
  console.log(`live: ${say(live)}\nnew:  v${version}, ${total} levels, ${refs.length} packs; upload ${upload.length} pack(s)`);
  for (const p of upload) console.log(`  ${packFile(version, p.from)}  levels ${p.from}-${p.to}  ${(Buffer.byteLength(p.body) / 1024).toFixed(0)} KB`);
  if (a['dry-run']) {
    console.log('(dry run, nothing uploaded)');
    return;
  }
  for (const p of upload) await put(creds, `${base}/${packFile(version, p.from)}`, p.body, PACK_CACHE);
  const body = JSON.stringify(m);
  await put(creds, `${base}/manifests/v${version}.json`, body, MANIFEST_CACHE);
  // Manifest last: a device never sees a manifest whose packs are not uploaded yet
  await put(creds, `${base}/manifest.json`, body, MANIFEST_CACHE);
  const check = await r2(creds, 'GET', `${base}/manifest.json`);
  if (check !== body) throw new Error('read-back of manifest.json does not match what was uploaded');
  console.log(`published v${version}: ${ol.url}/${base}/manifest.json (devices pick it up within a minute)`);
}

main().catch((e: Error) => {
  console.error(`level-publish: ${e.message}`);
  process.exit(1);
});
