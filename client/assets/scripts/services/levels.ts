// Online levels (docs/15-online-levels.md): every level file and the level total come from R2 and are cached on the
// device; levels 1..bundled also ship in the package, so a first launch without network still plays them.
// No `cc` import: the bundled-file loader and the platform are passed in (tests drive it with fakes).
import {
  levelOf,
  levelTotal,
  manifestUrl,
  PACK_SIZE,
  packFor,
  packStart,
  packsToFetch,
  packUrl,
  parseManifest,
  parsePack,
  type Manifest,
  type OnlineLevelsConfig,
  type PackRef,
} from '../core/levels/online';

export interface LevelsHost {
  httpGet(url: string, timeoutMs?: number): Promise<string | null>;
  loadData(key: string): string;
  saveData(key: string, value: string): void;
}

/** Reads a level file shipped in the package (resources/config/levels/<name>); null when it is not there */
export type BundledLoader = (name: string) => Promise<unknown>;

interface CachedPack {
  file: string;
  files: Record<string, unknown>;
}

const MANIFEST_KEY = 'levels.manifest';
const packKey = (from: number): string => `levels.p${from}`;
/** Waiting for a level the player is about to play: shorter than the background download */
const PLAY_TIMEOUT = 6000;
/** Asking the server again when the player is past the total: at most this often */
const RETRY_MS = 60_000;

export class LevelStore {
  /** Manifest in use: the cached one, replaced by a fresh one once it has been downloaded this session */
  private manifest: Manifest | null = null;
  private packs = new Map<number, CachedPack | null>();
  private running: Promise<boolean> | null = null;
  private lastTry = -Infinity;
  private listeners: (() => void)[] = [];

  constructor(
    private readonly host: LevelsHost,
    private readonly cfg: OnlineLevelsConfig | undefined,
    private readonly bundled: BundledLoader,
    private readonly now: () => number = () => Date.now(),
  ) {
    if (cfg) this.manifest = parseManifest(this.readJson(MANIFEST_KEY), cfg.game, cfg.rules);
  }

  /** This game reads its levels online (game.json onlineLevels) */
  get online(): boolean {
    return this.cfg !== undefined;
  }

  /** Version of the manifest in use (0 = none yet), for the test panel and logs */
  get version(): number {
    return this.manifest?.version ?? 0;
  }

  /**
   * Level total the game shows and plays up to: the manifest's, else the bundled count.
   * `fallback` is the game's own count (config), used only when the game does not read levels online
   */
  total(fallback: number): number {
    return this.cfg ? levelTotal(this.manifest, this.cfg.bundled) : fallback;
  }

  /** Called when the total or level contents changed (a new manifest arrived) */
  onChange(cb: () => void): void {
    this.listeners.push(cb);
  }

  /**
   * One level file by name ("level_0012", "level_0012_t3"): newest cached pack, else the package, else download its pack
   * now. Null = not available (offline and never downloaded); the game then treats the level as not there yet
   */
  async level<T>(name: string): Promise<T | null> {
    const lv = this.cfg ? levelOf(name) : null;
    if (lv === null) return orNull<T>(await this.bundled(name));
    const cached = this.cachedFile(lv, name);
    if (cached !== undefined) return cached as T;
    const shipped = await this.bundled(name);
    if (shipped !== null && shipped !== undefined) return orNull<T>(shipped);
    if (!this.manifest) await this.refresh(lv, PLAY_TIMEOUT);
    const ref = packFor(this.manifest, lv);
    if (ref && (await this.download(ref, PLAY_TIMEOUT))) {
      const got = this.cachedFile(lv, name);
      if (got !== undefined) return got as T;
    }
    return null;
  }

  /**
   * The player reached `level`: if it is past the total, ask the server for a newer manifest (at most once a minute).
   * Resolves to the total afterwards
   */
  async ensure(level: number, fallback: number): Promise<number> {
    if (this.cfg && level > this.total(fallback) && this.now() - this.lastTry >= RETRY_MS) await this.refresh(level, PLAY_TIMEOUT);
    return this.total(fallback);
  }

  /**
   * Download the manifest and every changed pack (the one holding `current` first), then cache the manifest.
   * Runs once at a time; resolves to whether a manifest is in use afterwards. Never throws
   */
  refresh(current = 1, timeoutMs = 15000): Promise<boolean> {
    if (!this.cfg) return Promise.resolve(false);
    if (!this.running) {
      this.lastTry = this.now();
      this.running = this.fetchAll(this.cfg, current, timeoutMs).finally(() => (this.running = null));
    }
    return this.running;
  }

  private async fetchAll(cfg: OnlineLevelsConfig, current: number, timeoutMs: number): Promise<boolean> {
    const text = await this.host.httpGet(manifestUrl(cfg), timeoutMs);
    const m = text === null ? null : parseManifest(safeParse(text), cfg.game, cfg.rules);
    if (!m) return this.manifest !== null;
    const changed = !this.manifest || this.manifest.version !== m.version || this.manifest.total !== m.total;
    this.manifest = m;
    if (changed) this.emit();
    let all = true;
    for (const ref of packsToFetch(m, (from) => this.readPack(from)?.file ?? null, current)) {
      if (!(await this.download(ref, timeoutMs))) all = false;
    }
    // Packs first, manifest last: a cached manifest always has its packs cached too (one failed = try again next launch)
    if (all) {
      for (const from of this.storedStarts()) if (!m.packs.some((p) => p.from === from)) this.write(packKey(from), '');
      this.write(MANIFEST_KEY, JSON.stringify(m));
    }
    return true;
  }

  private async download(ref: PackRef, timeoutMs: number): Promise<boolean> {
    if (this.readPack(ref.from)?.file === ref.file) return true;
    const text = await this.host.httpGet(packUrl(this.cfg!, ref), timeoutMs);
    const pack = text === null ? null : parsePack(safeParse(text), ref);
    if (!pack) return false;
    const entry: CachedPack = { file: ref.file, files: pack.files };
    this.packs.set(ref.from, entry);
    this.write(packKey(ref.from), JSON.stringify(entry));
    return true;
  }

  /** A level file from the cached pack that holds it (even an older pack than the manifest names); undefined = none */
  private cachedFile(level: number, name: string): unknown {
    const p = this.readPack(packStart(level));
    return p && Object.prototype.hasOwnProperty.call(p.files, name) ? p.files[name] : undefined;
  }

  private readPack(from: number): CachedPack | null {
    if (!this.packs.has(from)) {
      this.packs.set(from, asCachedPack(this.readJson(packKey(from)), from));
    }
    return this.packs.get(from) ?? null;
  }

  /** Pack starts that may be on disk: the cached manifest's plus whatever was read this session */
  private storedStarts(): number[] {
    const starts = new Set<number>(this.packs.keys());
    const m = parseManifest(this.readJson(MANIFEST_KEY), this.cfg!.game, this.cfg!.rules);
    for (const p of m?.packs ?? []) starts.add(p.from);
    return Array.from(starts);
  }

  private readJson(key: string): unknown {
    try {
      const s = this.host.loadData(key);
      return s ? safeParse(s) : null;
    } catch {
      return null;
    }
  }

  /** Storage full or broken: keep it in memory for this session only */
  private write(key: string, value: string): void {
    try {
      this.host.saveData(key, value);
    } catch {
      /* memory only */
    }
  }

  private emit(): void {
    for (const cb of this.listeners) {
      try {
        cb();
      } catch {
        /* a listener's bug must not stop the download */
      }
    }
  }
}

/** A level file's JSON as the game's type (the game knows its own format); null/undefined = not there */
function orNull<T>(v: unknown): T | null {
  return v === null || v === undefined ? null : (v as T);
}

function asCachedPack(raw: unknown, from: number): CachedPack | null {
  if (typeof raw !== 'object' || raw === null || typeof (raw as CachedPack).file !== 'string') return null;
  return parsePack(raw, { from, to: from + PACK_SIZE - 1 }) ? (raw as CachedPack) : null;
}

function safeParse(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}
