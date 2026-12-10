// Online levels (docs/15-online-levels.md): pure rules shared by the game (services/levels.ts) and the publish tool
// (tools/level/publish.ts). The package ships levels 1..bundled; every level (those too) and the level total come from
// R2: <url>/<game>/r<rules>/manifest.json lists immutable packs of PACK_SIZE levels each.

/** Levels per pack (pack k holds levels k*PACK_SIZE+1 .. (k+1)*PACK_SIZE, with all their variant files) */
export const PACK_SIZE = 50;

export interface PackRef {
  /** first and last level number in the pack */
  from: number;
  to: number;
  /** path under the rules prefix, e.g. "v3/p0051.json"; a changed pack always gets a new path */
  file: string;
  /** sha256 hex of the pack file (the publish tool reuses an unchanged pack's old path by it) */
  sha256: string;
  bytes: number;
}

export interface Manifest {
  game: string;
  rules: number;
  version: number;
  /** level total the game shows and plays up to (never above the highest published level) */
  total: number;
  /** ISO time of the publish */
  published: string;
  packs: PackRef[];
}

/** One pack file: level file name (no extension, e.g. "level_0012", "level_0012_t3") -> the level's JSON */
export interface Pack {
  files: Record<string, unknown>;
}

export interface OnlineLevelsConfig {
  /** base URL of the levels bucket, no trailing slash */
  url: string;
  /** game id in the bucket (game.json codeName) */
  game: string;
  /** level format version (game.json onlineLevels.rules); bump when an app update changes what a level file can hold */
  rules: number;
  /** levels 1..bundled ship in the package */
  bundled: number;
}

export const GAME_ID = /^[a-z][a-z0-9-]{1,31}$/;
const LEVEL_NAME = /^level_(\d{4,})(?:_[a-z0-9]+)?$/;
const FILE = /^v\d+\/p\d{4,}\.json$/;
const SHA = /^[0-9a-f]{64}$/;

/** Bucket folder of a game's levels for one rules version */
export function prefix(game: string, rules: number): string {
  return `${game}/r${rules}`;
}

export function manifestUrl(c: OnlineLevelsConfig): string {
  return `${c.url}/${prefix(c.game, c.rules)}/manifest.json`;
}

export function packUrl(c: OnlineLevelsConfig, ref: PackRef): string {
  return `${c.url}/${prefix(c.game, c.rules)}/${ref.file}`;
}

/** Level number of a level file name ("level_0012_t3" -> 12); null for anything else (e.g. "showcase") */
export function levelOf(name: string): number | null {
  const m = LEVEL_NAME.exec(name);
  return m ? Number(m[1]) : null;
}

/** First level of the pack that holds this level */
export function packStart(level: number): number {
  return Math.floor((level - 1) / PACK_SIZE) * PACK_SIZE + 1;
}

/** Pack file name for a publish version: v3/p0051.json */
export function packFile(version: number, from: number): string {
  return `v${version}/p${String(from).padStart(4, '0')}.json`;
}

const posInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0;

/** Why a manifest is unusable, or '' when it is fine. Packs must run 1.. without gaps, PACK_SIZE apart */
export function manifestProblem(m: Manifest): string {
  if (!GAME_ID.test(m.game)) return `bad game id ${m.game}`;
  if (!posInt(m.rules) || !posInt(m.version)) return 'rules and version must be positive integers';
  if (!m.packs.length) return 'no packs';
  let next = 1;
  for (const p of m.packs) {
    if (p.from !== next || !posInt(p.to) || p.to < p.from || p.to - p.from >= PACK_SIZE) return `pack ${p.from}-${p.to} out of order`;
    if (p.to !== p.from + PACK_SIZE - 1 && p !== m.packs[m.packs.length - 1]) return `pack ${p.from}-${p.to} is short but not last`;
    if (!FILE.test(p.file) || !SHA.test(p.sha256) || !posInt(p.bytes)) return `pack ${p.from} has a bad file, sha256 or size`;
    next = p.to + 1;
  }
  if (!posInt(m.total) || m.total > next - 1) return `total ${m.total} is not within 1..${next - 1}`;
  return '';
}

/** Parse a downloaded or cached manifest; null when it is not one for this game and rules version */
export function parseManifest(raw: unknown, game: string, rules: number): Manifest | null {
  if (typeof raw !== 'object' || raw === null || !Array.isArray((raw as Manifest).packs)) return null;
  const m = raw as Manifest;
  if (m.game !== game || m.rules !== rules) return null;
  return manifestProblem(m) ? null : m;
}

/** Base file name of a level ("level_0012"); variants add a suffix ("level_0012_t3") */
export function levelName(level: number): string {
  return `level_${String(level).padStart(4, '0')}`;
}

/**
 * Parse a pack; null unless every file in it is a level of the pack's range and every level of the range has its base
 * file (variants are optional). A pack missing a level would otherwise be cached as complete and never fetched again (#219)
 */
export function parsePack(raw: unknown, ref: Pick<PackRef, 'from' | 'to'>): Pack | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const files = (raw as Pack).files;
  if (typeof files !== 'object' || files === null || Array.isArray(files)) return null;
  for (const n of Object.keys(files)) {
    const lv = levelOf(n);
    if (lv === null || lv < ref.from || lv > ref.to) return null;
  }
  for (let lv = ref.from; lv <= ref.to; lv++) if (!Object.prototype.hasOwnProperty.call(files, levelName(lv))) return null;
  return { files };
}

export function packFor(m: Manifest | null, level: number): PackRef | null {
  return m?.packs.find((p) => level >= p.from && level <= p.to) ?? null;
}

/**
 * Packs to download for a new manifest: those not stored yet (`stored` says whether this exact pack file is on the device).
 * The pack holding `current` (the level the player is on) goes first, then the rest in order
 */
export function packsToFetch(m: Manifest, stored: (ref: PackRef) => boolean, current = 1): PackRef[] {
  const need = m.packs.filter((p) => !stored(p));
  const first = need.findIndex((p) => current >= p.from && current <= p.to);
  if (first > 0) need.unshift(...need.splice(first, 1));
  return need;
}

/** Level total the game shows: the cached manifest's, else what ships in the package */
export function levelTotal(m: Manifest | null, bundled: number): number {
  return m ? m.total : bundled;
}
