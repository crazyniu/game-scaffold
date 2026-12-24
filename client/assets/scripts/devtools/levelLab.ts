// Level Lab data (scaffold devtools, docs/10 §9). Enabled by Boot in test builds unless game.json levelLab is false;
// release builds never init it.
// - Per-level tiers: the level tool may store one tier per 10% of normal-play clear rate in resources/config/levels_lab/
//   (index.json + level_XXXX_p{tier}.json, dev only, never packaged). The lab picks one to replace the bundled level
//   (services/config.ts loadLevel asks override() first), kept on the device. Levels are stored as raw dicts; the game parses
//   them. A game without tiers: the lab pages through every level and shows none of the tier rows
// - Global tier: -1 hard, 0 standard, 1 easy, kept on the device; what it changes is the game's onTier (game/labHooks.ts applyTier)
import { JsonAsset, resources } from 'cc';
import type { PlatformBase } from '../platform/platformBase';

/** One tier's measurements: natural = careful player clear %, casual = random tapper clear %, think = thinking player clear %, run = longest route combo */
export interface LabVersion {
  natural: number;
  casual?: number;
  think: number;
  run: number;
}

/** One level: which tier the package uses (base), its target %, and every tier */
export interface LabLevel {
  base: number;
  target: number;
  versions: Record<string, LabVersion>;
}

type Dict = Record<string, unknown>;

// v2 key (tiers by normal-play clear rate); v1 picks are not reused
const PICKS_KEY = 'lab_levels2';
const TIER_KEY = 'lab_tier';
const DIR = 'config/levels_lab';

const pad = (n: number) => String(n).padStart(4, '0');

function loadJson<T>(path: string): Promise<T> {
  return new Promise((resolve, reject) => {
    resources.load(path, JsonAsset, (err: Error | null, asset: JsonAsset) => {
      if (err || !asset || asset.json === null || asset.json === undefined) reject(err ?? new Error(`cannot read ${path}`));
      else resolve(asset.json as T);
    });
  });
}

export class LevelLab {
  /** True once Boot has called init (test builds with levelLab on) */
  enabled = false;
  index: Record<string, LabLevel> = {};
  /** Level -> the picked tier (raw dict) and its number */
  readonly picks = new Map<number, { lv: Dict; ver: number }>();
  tier = 0;
  /** What the game does when the global tier changes (read at start, switched in the lab) */
  onTier: (tier: number) => void = () => undefined;
  private platform: PlatformBase | null = null;

  init(platform: PlatformBase, onTier?: (tier: number) => void): void {
    this.enabled = true;
    this.platform = platform;
    if (onTier) this.onTier = onTier;
    const t = Number(platform.loadData(TIER_KEY) || '0');
    this.setTier(Number.isFinite(t) ? t : 0);
    try {
      const raw = JSON.parse(platform.loadData(PICKS_KEY) || '{}') as Record<string, { lv: Dict; ver: number }>;
      for (const id of Object.keys(raw)) this.picks.set(Number(id), { lv: raw[id].lv, ver: Number(raw[id].ver) });
    } catch {
      this.picks.clear();
    }
    void loadJson<Record<string, LabLevel>>(`${DIR}/index`)
      .then((x) => (this.index = x))
      .catch(() => (this.index = {}));
  }

  /** Levels that have tiers, ascending */
  ids(): number[] {
    return Object.keys(this.index)
      .map(Number)
      .sort((a, b) => a - b);
  }

  /** The picked tier's level dict for this level (level loading asks this first); null = none picked */
  override(id: number): Dict | null {
    if (!this.enabled) return null;
    const p = this.picks.get(id);
    return p ? JSON.parse(JSON.stringify(p.lv)) : null;
  }

  async pick(id: number, ver: number): Promise<void> {
    const lv = await loadJson<Dict>(`${DIR}/level_${pad(id)}_p${ver}`);
    this.picks.set(id, { lv, ver });
    this.save();
  }

  unpick(id: number): void {
    this.picks.delete(id);
    this.save();
  }

  setTier(tier: number): void {
    this.tier = Math.max(-1, Math.min(1, Math.round(tier)));
    this.platform?.saveData(TIER_KEY, String(this.tier));
    this.onTier(this.tier);
  }

  private save(): void {
    const out: Record<string, unknown> = {};
    for (const [id, v] of this.picks) out[String(id)] = v;
    this.platform?.saveData(PICKS_KEY, JSON.stringify(out));
  }
}

/** The one instance */
export const lab = new LevelLab();
