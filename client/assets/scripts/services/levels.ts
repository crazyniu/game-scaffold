// Online levels (docs/15-online-levels.md): every level file and the level total come from R2 and are cached on the
// device; levels 1..bundled also ship in the package, so a first launch without network still plays them.
// No `cc` import: the bundled-file loader and the platform are passed in (tests drive it with fakes).
import {
  levelOf,
  levelTotal,
  manifestUrl,
  packFor,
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

/**
 * The game's own look at one level file before it may be played (docs/15 §6): right number, every field there. A throw counts as no.
 * A pack with one bad file counts as not downloaded, so a slip while publishing never reaches a player's board
 */
export type LevelCheck = (level: number, file: unknown) => boolean;

type PackFetch = 'saved' | 'memory' | 'failed';

interface CachedPack {
  file: string;
  files: Record<string, unknown>;
}

/** Waiting for a level the player is about to play: shorter than the background download */
const PLAY_TIMEOUT = 6000;
const BACKGROUND_TIMEOUT = 15000;
/** Asking the server again when the player is past the total: at most this often */
const RETRY_MS = 60_000;

/**
 * Device cache, one space per game and rules version (an app update that bumps `rules` never reads the old space, #218):
 * - `levels.<game>.r<rules>.manifest`: the committed manifest. Every pack it names is on the device.
 * - `levels.<game>.r<rules>.<v>_<p>`: one pack, keyed by its immutable R2 path ("v3/p0051.json" -> "v3_p0051"). A new
 *   version of a pack goes under a new key, so the old one stays readable until the new manifest is committed.
 * A refresh stores the new packs first, then the manifest, then removes packs the new manifest no longer names.
 * A refresh that stops half way leaves the old manifest and all its packs, so a restart never mixes versions (#219).
 * The session that downloads a new version plays the old one until every pack of the new one is there. Only a device that has
 * nothing to play otherwise (no version yet, or the player stands past its total) takes the new one at once, pack by pack.
 */
export class LevelStore {
  /** Manifest in use: the committed one, replaced by a fresh one once all its packs are on hand (stored or in memory) */
  private manifest: Manifest | null = null;
  /** Manifest on the device (all its packs stored) */
  private committed: Manifest | null = null;
  /** Packs read or downloaded this session, by R2 path; null = not on the device */
  private packs = new Map<string, CachedPack | null>();
  /** Packs available for play, but not yet verified as persisted on the device. */
  private memoryOnly = new Set<string>();
  /** Paths whose files might exist on disk, including writes from interrupted refreshes. */
  private staged = new Set<string>();
  private fetching = new Map<string, Promise<PackFetch>>();
  private running: Promise<boolean> | null = null;
  private lastTry = -Infinity;
  private listeners: (() => void)[] = [];

  constructor(
    private readonly host: LevelsHost,
    private readonly cfg: OnlineLevelsConfig | undefined,
    private readonly bundled: BundledLoader,
    private readonly ok: LevelCheck = () => true,
    private readonly now: () => number = () => Date.now(),
  ) {
    if (cfg) {
      this.committed = this.manifest = parseManifest(this.readJson(this.manifestKey), cfg.game, cfg.rules);
      const staged = this.readJson(this.stagedKey);
      if (Array.isArray(staged)) {
        for (const file of staged) if (typeof file === 'string' && /^v\d+\/p\d{4,}\.json$/.test(file)) this.staged.add(file);
      }
    }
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

  /** Called when the total or level contents changed (a new manifest arrived, its packs finished downloading) */
  onChange(cb: () => void): void {
    this.listeners.push(cb);
  }

  /**
   * One level file by name ("level_0012", "level_0012_t3"): newest stored pack, else the package, else download its pack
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
   * The player is about to play `level`. If it is past the total, the server is asked for a newer manifest (at most once a minute), and a
   * download that is already running, as right after the launch, is waited for: only until the level is there, PLAY_TIMEOUT at most.
   * Resolves to the total afterwards
   */
  async ensure(level: number, fallback: number): Promise<number> {
    if (!this.cfg || level <= this.total(fallback)) return this.total(fallback);
    const asked = this.running ?? (this.now() - this.lastTry >= RETRY_MS ? this.refresh(level, PLAY_TIMEOUT) : null);
    if (asked) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      let there: () => void = () => undefined;
      const enough = new Promise<void>((done) => {
        there = () => {
          if (level <= this.total(fallback)) done();
        };
        this.listeners.push(there);
        timer = setTimeout(done, PLAY_TIMEOUT);
      });
      await Promise.race([asked, enough]);
      clearTimeout(timer);
      this.listeners = this.listeners.filter((cb) => cb !== there);
    }
    return this.total(fallback);
  }

  /**
   * Download the manifest and every pack not stored yet (the one holding `current` first), then commit the manifest.
   * Runs once at a time; resolves to whether a manifest is in use afterwards. Never throws
   */
  refresh(current = 1, timeoutMs = BACKGROUND_TIMEOUT): Promise<boolean> {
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
    if (!this.manifest || current > levelTotal(this.manifest, cfg.bundled)) this.use(m);
    // What is stored is read and checked pack by pack, a frame between them: hundreds of levels in one go would hold the screen for half a second
    for (const ref of m.packs) if (!this.packs.has(ref.file) && this.stored(ref)) await breath();
    let saved = true;
    let whole = true;
    let got = 0;
    for (const ref of packsToFetch(m, (r) => this.stored(r) !== null && !this.memoryOnly.has(r.file), current)) {
      const r = await this.fetchPack(ref, timeoutMs);
      if (r !== 'saved') saved = false;
      if (r === 'failed') whole = false;
      else got++;
    }
    // One missing pack: this session goes on with the version it has, the next launch asks again
    const told = whole && this.use(m);
    if (saved) this.commit(m);
    // Newer level contents are in now: pages holding level files drop them (unless the change of version has just told them)
    if (got > 0 && !told && this.manifest === m) this.emit();
    return true;
  }

  /** Play this version from now on. True = it is another one than before, and the pages were told */
  private use(m: Manifest): boolean {
    const old = this.manifest;
    this.manifest = m;
    if (old && old.version === m.version && old.total === m.total) return false;
    this.emit();
    return true;
  }

  /** Every pack of `m` is stored: write it as the device's manifest, then drop superseded and abandoned packs */
  private commit(m: Manifest): void {
    const keep = new Set(m.packs.map((p) => p.file));
    const obsolete = Array.from(new Set([...Array.from(this.staged), ...(this.committed?.packs.map((p) => p.file) ?? [])])).filter(
      (file) => !keep.has(file),
    );
    // Record deletion candidates before changing the manifest so a crash or failed deletion can be retried.
    const journal = new Set([...Array.from(this.staged), ...obsolete]);
    if (journal.size !== this.staged.size && !this.write(this.stagedKey, JSON.stringify(Array.from(journal)))) return;
    this.staged = new Set(journal);
    if (!this.write(this.manifestKey, JSON.stringify(m))) return;
    for (const file of obsolete) {
      if (!this.write(this.packKey(file), '')) continue;
      this.staged.delete(file);
      this.packs.delete(file);
      this.memoryOnly.delete(file);
    }
    for (const file of keep) this.staged.delete(file);
    if (this.staged.size !== journal.size) this.write(this.stagedKey, this.staged.size ? JSON.stringify(Array.from(this.staged)) : '');
    this.committed = m;
  }

  /** A pack the player needs now: stored already, or downloaded (kept for this session even if storage fails) */
  private async download(ref: PackRef, timeoutMs: number): Promise<boolean> {
    return this.stored(ref) !== null || (await this.fetchPack(ref, timeoutMs)) !== 'failed';
  }

  /** Share transport for an immutable pack; only one caller parses and persists it. */
  private fetchPack(ref: PackRef, timeoutMs: number): Promise<PackFetch> {
    // A foreground download may have filled this pack since the refresh queue was built.
    const stored = this.stored(ref);
    if (stored) return Promise.resolve(this.memoryOnly.has(ref.file) ? this.persistPack(stored) : 'saved');
    const shared = this.fetching.get(ref.file);
    // Keep the full background transport budget in either order, but bound each player's wait.
    const request = shared ?? this.fetchAndStore(ref, Math.max(BACKGROUND_TIMEOUT, timeoutMs)).finally(() => this.fetching.delete(ref.file));
    if (!shared) this.fetching.set(ref.file, request);
    return timeoutMs < BACKGROUND_TIMEOUT ? this.withDeadline(request, timeoutMs) : request;
  }

  /** A foreground deadline must not cancel a shared background transfer or its eventual cache write. */
  private async withDeadline(request: Promise<PackFetch>, timeoutMs: number): Promise<PackFetch> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const deadline = new Promise<PackFetch>((resolve) => {
        timer = setTimeout(() => resolve('failed'), timeoutMs);
      });
      return await Promise.race([request, deadline]);
    } finally {
      clearTimeout(timer);
    }
  }

  /** Download one pack: saved on the device, only in memory (storage failed), or failed. */
  private async fetchAndStore(ref: PackRef, timeoutMs: number): Promise<PackFetch> {
    const text = await this.host.httpGet(packUrl(this.cfg!, ref), timeoutMs);
    const pack = text === null ? null : this.parse(safeParse(text), ref);
    if (!pack) return 'failed';
    const entry: CachedPack = { file: ref.file, files: pack.files };
    this.packs.set(ref.file, entry);
    return this.persistPack(entry);
  }

  /** A pack with every level of its range, each file one the game can play; null = not usable */
  private parse(raw: unknown, ref: PackRef): ReturnType<typeof parsePack> {
    const pack = parsePack(raw, ref);
    try {
      return pack && Object.keys(pack.files).every((name) => this.ok(levelOf(name)!, pack.files[name])) ? pack : null;
    } catch {
      return null;
    }
  }

  private persistPack(entry: CachedPack): 'saved' | 'memory' {
    if (this.trackStaged(entry.file) && this.write(this.packKey(entry.file), JSON.stringify(entry))) {
      this.memoryOnly.delete(entry.file);
      return 'saved';
    }
    this.memoryOnly.add(entry.file);
    return 'memory';
  }

  private trackStaged(file: string): boolean {
    if (this.staged.has(file) || this.committed?.packs.some((p) => p.file === file)) return true;
    if (!this.write(this.stagedKey, JSON.stringify([...Array.from(this.staged), file]))) return false;
    this.staged.add(file);
    return true;
  }

  /**
   * A level file from the newest pack on hand that holds its level: the manifest in use first, then the committed one
   * (an older pack, while the newer one is not downloaded yet). undefined = none
   */
  private cachedFile(level: number, name: string): unknown {
    for (const m of [this.manifest, this.committed]) {
      const ref = packFor(m, level);
      const p = ref ? this.stored(ref) : null;
      if (p) return Object.prototype.hasOwnProperty.call(p.files, name) ? p.files[name] : undefined;
    }
    return undefined;
  }

  /** This exact pack (by R2 path), complete, from memory or the device; null = not stored */
  private stored(ref: PackRef): CachedPack | null {
    if (!this.packs.has(ref.file)) {
      const raw = this.readJson(this.packKey(ref.file));
      const ok = typeof raw === 'object' && raw !== null && (raw as CachedPack).file === ref.file && this.parse(raw, ref) !== null;
      this.packs.set(ref.file, ok ? (raw as CachedPack) : null);
    }
    return this.packs.get(ref.file) ?? null;
  }

  private get space(): string {
    return `levels.${this.cfg!.game}.r${this.cfg!.rules}`;
  }

  private get manifestKey(): string {
    return `${this.space}.manifest`;
  }

  private get stagedKey(): string {
    return `${this.space}.staged`;
  }

  /** "v3/p0051.json" -> "levels.<game>.r<rules>.v3_p0051" */
  private packKey(file: string): string {
    return `${this.space}.${file.replace(/\.json$/, '').replace('/', '_')}`;
  }

  private readJson(key: string): unknown {
    try {
      const s = this.host.loadData(key);
      return s ? safeParse(s) : null;
    } catch {
      return null;
    }
  }

  /** false = storage full or broken (the caller keeps it in memory for this session only) */
  private write(key: string, value: string): boolean {
    try {
      this.host.saveData(key, value);
      return true;
    } catch {
      return false;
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

/** Lets the screen draw */
const breath = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

function safeParse(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}
