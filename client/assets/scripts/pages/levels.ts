// Level select (docs/09 "Level select"), the "pasture path" from Animal Out (owner 2026-12-12: the scaffold's level select
// is Animal Out's; it replaced the chapter cards and the 4 x 5 grid). A sandy road winds up a top-down lawn, one stop per level,
// scrolled up and down; every `map.every` levels is a block with its own season, the roadside has trees, hay, ponds, fences
// and flowers. It opens on the next level.
// Stops come in three states: cleared green + check, the next level gold, one size up and breathing, the rest a dark frosted disc
// with a lock. Levels that unlock a booster show its icon beside the stop; progress-chest levels (economy.json `milestones`)
// show a chest until cleared. Past the end of the drawn path, two faded stops and a sign "N more levels ahead".
// The head is a title without a plate over a dark green scrim fading downwards (the tab bar is below, no back key).
// Lawn, road and shadows are drawn in code (Graphics) with a tiled grass texture (ui/map/grass_*); the props and stop discs are in ui/map/.
// The road is long, so only the blocks near the screen are built and far ones are torn down.
// Positions: core/meta/levelMap.ts; numbers: home.json `map`. Swap the ui/map pictures for the game's own world (docs/00).
import { Color, Graphics, Node, Sprite, Tween } from 'cc';
import type { Rgb } from '../core/meta/levelMap';
import * as LevelMap from '../core/meta/levelMap';
import * as Milestones from '../core/meta/milestones';
import { Rng } from '../core/rng/rng';
import { App } from '../services/app';
import { sfx } from '../services/audio';
import * as Flow from '../game/flow';
import * as fx from '../ui/fx';
import { tr } from '../ui/i18n';
import { at, box, capsule, hex, img, keyButton, onTap, opacity, text } from '../ui/kit';
import { keysIn, loadFrames } from '../ui/res';
import { Screen } from '../ui/screen';
import { Scroller } from '../ui/scroll';
import { Page, ui } from '../ui/shell';
import { barTop, hideTabs, refreshTabs, showTabs, tabsOn } from './tabs';

/** Stop disc size: cleared and locked, the next level */
const STOP = 104;
const STOP_NOW = 136;
/** Booster mark and chest beside a stop: size, distance from the stop's centre */
const MARK = 96;
const MARK_DX = 118;
const CHEST = 78;
const CHEST_DX = 108;
/** Road width and the darker edge on both sides */
const ROAD = 84;
const ROAD_EDGE = 7;
/** Height of the colour blend between two blocks (design units), strips in it */
const BLEND = 240;
const BLEND_STRIPS = 12;
/** Stop 0 (road start, not a level) above the content's bottom; room above the last stop (the road shows under the head) */
const PAD_BOTTOM = 40;
const PAD_TOP = 560;
/**
 * More levels past the end of the path (LevelMap.mapMore): faded locked stops after the end (opacity each), then a sign
 * "N more levels ahead" on the road; extra room on top for them, the sign's place (stops past the end), its height
 */
const MORE_GHOSTS = [170, 90];
const MORE_ROOM = 450;
const MORE_AT = 2.85;
const MORE_H = 64;
/** Where the next level sits when the page opens (screen heights from the centre line, negative = lower) */
const NOW_AT = -0.1;
/** Blocks within KEEP off screen are built, beyond DROP torn down */
const KEEP = 500;
const DROP = 1300;
/** Prop widths (design units) */
const PROP_W: Record<LevelMap.PropKind, number> = { tree: 150, pine: 132, hay: 124, pond: 186, fence: 132, flowers: 78 };
/** Lawn decor per season (LevelMap.DECOR_SLOTS slots, repeats allowed), widths, which ones get a shadow */
const DECOR: Record<string, readonly string[]> = {
  summer: ['bush', 'rocks', 'mushrooms', 'stump', 'sunflower', 'tuft'],
  autumn: ['leaves', 'rocks', 'mushrooms', 'stump', 'leaves', 'rocks'],
  winter: ['snowpile', 'snowman', 'rocks', 'stump', 'snowpile', 'snowpile'],
  spring: ['tulips', 'bush', 'rocks', 'mushrooms', 'tuft', 'stump'],
};
const DECOR_W: Record<string, number> = { bush: 92, rocks: 72, mushrooms: 64, stump: 72, sunflower: 86, leaves: 86, snowman: 88, snowpile: 98, tulips: 78, tuft: 70 };
const DECOR_SHADOW = new Set(['bush', 'stump', 'snowman']);
/** Grass tufts drawn in code: three blades, lean (-1 left, 1 right) and height (tuft widths) */
const TUFT_BLADES: readonly (readonly [number, number])[] = [[-0.8, 0.72], [0, 1.08], [0.8, 0.72]];
/**
 * Grass texture: a dark layer (map/grass_dark, tinted per season) and a light one (map/grass_light, white), GRASS_ROWS rows
 * per block (rows line up with blocks). Opacity of each; the winter lawn is white, so the light layer is stronger
 */
const GRASS_ROWS = 4;
const GRASS_DARK = 128;
const GRASS_LIGHT = 87;
const GRASS_LIGHT_SNOW = 230;
/** Flower patches drawn in code: petals and hearts in spring and summer, leaves in autumn, snow lumps in winter */
const PETALS = [hex('#FFFFFF'), hex('#FFB7D5'), hex('#FFE66B')];
const HEARTS = [hex('#FFC533'), hex('#FFE66B'), hex('#F2952A')];
const LEAVES = [hex('#E88A2E'), hex('#D45A2C'), hex('#EDBE40')];
const SNOW_LUMP = hex('#FFFFFF');
const SNOW_LUMP_SHADE = new Color(128, 162, 204, 110);
/** Outlines of the title and stop numbers */
const INK = hex('#183424');
const INK_DONE = hex('#24781F');
const INK_NOW = hex('#BE6E00');
const LOCKED_INK = hex('#DCE8DC');
/** Dark scrim behind the head (stops scrolling under the title stay readable): height, strips, top alpha */
const SCRIM_H = 360;
const SCRIM_STRIPS = 45;
const SCRIM_ALPHA = 140;
const HEAD_TITLE = 50;

const rgb = (c: Rgb, a = 255): Color => new Color(c[0], c[1], c[2], a);
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** The road's edge: a little darker than the lawn */
const edgeOf = (ground: Rgb): Rgb => [ground[0] * 0.84, ground[1] * 0.86, ground[2] * 0.84];

type StopState = 'done' | 'current' | 'locked';

/** Booster unlocked at level n (economy.json `features`, `skill_<id>`), or null */
function boosterAt(n: number): string | null {
  for (const [f, lv] of Object.entries(App.config.eco.features)) if (lv === n && f.startsWith('skill_')) return f.slice(6);
  return null;
}

export class LevelsPage extends Page {
  private root!: Node;
  private scroller: Scroller | null = null;
  private on = false;
  /** Seven layers bottom up: lawn, dark grass, light grass, lawn decor drawn in code, road, shadows and props, stops */
  private layers: Node[] = [];
  /** Grass texture rows built: row -> its nodes in the two grass layers */
  private rows = new Map<number, Node[]>();
  /** Blocks built: block -> its nodes in the layers */
  private blocks = new Map<number, Node[]>();
  /** Last stop drawn, content height, levels past the end (0 = no faded stops or sign) */
  private end = 0;
  private total = 0;
  private more = 0;

  private get m(): LevelMap.MapConfig {
    return App.config.home.map;
  }

  build(root: Node): void {
    this.root = root;
  }

  /** Stop 0 above the content's bottom: scrolled to the bottom, stop 0 sits above the tab bar */
  private get padBottom(): number {
    return PAD_BOTTOM + barTop() + Screen.H / 2;
  }

  override show(): void {
    this.on = true;
    showTabs('levels');
    void loadFrames(keysIn('ui/map'))
      .catch(() => undefined)
      .then(() => this.on && this.render(true));
  }

  override hide(): void {
    this.on = false;
    hideTabs('levels');
  }

  /** Save changed (cloud save swapped in): redraw with the new progress, keep the scroll position */
  override refresh(): void {
    refreshTabs();
    if (this.on) this.render(false);
  }

  /** No ad entries here */
  override adsChanged(): void {}

  private get padTop(): number {
    return PAD_TOP + (this.more > 0 ? MORE_ROOM : 0);
  }

  /** y in the scroll content of a point v above stop 0 (content origin at the top, downwards negative) */
  private y(v: number): number {
    return -(this.total - this.padBottom - v);
  }

  /** Rebuild the page; jump = scroll to the next level */
  private render(jump: boolean): void {
    const m = this.m;
    const level = App.save.data.level;
    const count = App.config.levelCount;
    const keep = jump || !this.scroller ? -1 : this.scroller.offsetNow;
    this.scroller?.stop();
    this.root.destroyAllChildren();
    this.blocks.clear();
    this.rows.clear();
    this.end = LevelMap.mapEnd(m, count, level);
    this.more = LevelMap.mapMore(m, count, level);
    this.total = LevelMap.stopY(m, this.end) + this.padBottom + this.padTop;

    const sc = new Scroller(this.root, Screen.W, Screen.H);
    this.scroller = sc;
    this.layers = ['ground', 'grassDark', 'grassLight', 'lawn', 'road', 'props', 'stops'].map((n) => box(n, sc.content));
    sc.setContentHeight(this.total);
    sc.onMove = (offset) => this.sync(offset);
    // The next level a little below the centre line: the next few stops above, the last cleared ones below
    const now = this.y(LevelMap.stopY(m, Math.min(level, this.end)));
    sc.scrollTo(keep >= 0 ? keep : -now - Screen.H * (0.5 - NOW_AT));
    this.head();
  }

  /** Head: title without a plate (tab bar below, no back key; the "simple" home layout gets a back key) */
  private head(): void {
    const y = Screen.headY;
    const g = box('scrim', this.root).addComponent(Graphics);
    const top = Screen.H / 2;
    const dh = SCRIM_H / SCRIM_STRIPS;
    for (let k = 0; k < SCRIM_STRIPS; k++) {
      const t = 1 - (k + 0.5) / SCRIM_STRIPS;
      g.fillColor = new Color(INK.r, INK.g, INK.b, Math.round(SCRIM_ALPHA * t * t));
      // strips must not overlap: an overlap shows as a darker line on a phone
      g.rect(-Screen.W / 2, top - (k + 1) * dh, Screen.W, dh);
      g.fill();
    }
    at(text(this.root, tr('H_FEAT_LEVELS'), HEAD_TITLE, { outline: INK, sharp: 2 }).node, 0, y);
    if (!tabsOn()) at(keyButton(this.root, 'blue', 'kit/ic_back', 84, () => ui.back()), Screen.left + 24 + 42, y);
  }

  /** Scrolled: build the blocks near the screen, tear down far ones */
  private sync(offset: number): void {
    const m = this.m;
    if (!this.layers[0]?.isValid) return;
    const every = Math.max(1, m.every);
    const span = every * m.step;
    // screen top and bottom above stop 0
    const top = this.total - this.padBottom - offset;
    const bottom = top - Screen.H;
    const last = LevelMap.blockOf(every, this.end);
    // block b runs from stop b * every + 0.5 to (b + 1) * every + 0.5
    const blockAt = (v: number): number => Math.max(0, Math.min(last, Math.floor((v / m.step - 0.5) / every)));
    for (let b = blockAt(bottom - KEEP); b <= blockAt(top + KEEP); b++) if (!this.blocks.has(b)) this.blocks.set(b, this.block(b));
    for (const [b, nodes] of this.blocks) {
      const lo = (b * every + 0.5) * m.step;
      if (lo + span > bottom - DROP && lo < top + DROP) continue;
      for (const n of nodes) n.destroy();
      this.blocks.delete(b);
    }
    // grass texture row by row, aligned with blocks (row 0 from stop 0.5); also past the content's ends
    const tile = span / GRASS_ROWS;
    const base = 0.5 * m.step;
    const rowAt = (v: number): number => Math.floor((v - base) / tile);
    const r0 = Math.max(rowAt(bottom - KEEP), rowAt(-this.padBottom - m.step));
    const r1 = Math.min(rowAt(top + KEEP), rowAt(this.total - this.padBottom + m.step));
    for (let r = r0; r <= r1; r++) if (!this.rows.has(r)) this.rows.set(r, this.grassRow(r, tile, base, last));
    for (const [r, nodes] of this.rows) {
      const lo = base + r * tile;
      if (lo + tile > bottom - DROP && lo < top + DROP) continue;
      for (const n of nodes) n.destroy();
      this.rows.delete(r);
    }
  }

  /** One row of grass texture across the screen in both layers; returns the nodes (for teardown) */
  private grassRow(r: number, tile: number, base: number, last: number): Node[] {
    const m = this.m;
    const season = LevelMap.blockSeason(m, Math.max(0, Math.min(last, Math.floor(r / GRASS_ROWS))));
    const shade = m.shade[season] ?? m.shade[m.seasons[0]];
    const y = this.y(base + (r + 0.5) * tile);
    const cols = Math.ceil((Screen.W + 4) / tile);
    const row = (layer: number, key: string, color: Color): Node => {
      const node = at(box(`grass${r}`, this.layers[layer]), 0, y);
      for (let k = 0; k < cols; k++) {
        const n = at(img(node, key, tile, tile), (k - (cols - 1) / 2) * tile, 0);
        (n.getComponent(Sprite) as Sprite).color = color;
      }
      return node;
    };
    return [
      row(1, 'map/grass_dark', rgb(shade, GRASS_DARK)),
      row(2, 'map/grass_light', new Color(255, 255, 255, season === 'winter' ? GRASS_LIGHT_SNOW : GRASS_LIGHT)),
    ];
  }

  /** Build one block: lawn, road, props, its stops. Returns its nodes in the layers (for teardown) */
  private block(b: number): Node[] {
    const m = this.m;
    const every = Math.max(1, m.every);
    const last = LevelMap.blockOf(every, this.end);
    const season = LevelMap.blockSeason(m, b);
    const next = LevelMap.blockSeason(m, b + 1);
    const first = m.seasons[0];
    const ground = m.ground[season] ?? m.ground[first];
    const road = m.road[season] ?? m.road[first];
    // this block's stretch of road (stop numbers, fractional); the first runs off the bottom, the last off the top
    const lo = b === 0 ? -this.padBottom / m.step - 1 : b * every + 0.5;
    const hi = (b + 1) * every + 0.5;
    const topEnd = b === last ? this.end + this.padTop / m.step + 1 : hi;
    const half = BLEND / m.step / 2;
    const blend = b < last;
    // this block's own colour (the blend into the next block belongs to this block's top)
    const own0 = b === 0 ? lo : lo + half;
    const own1 = blend ? hi - half : topEnd;
    const groundNext = m.ground[next] ?? ground;
    const roadNext = m.road[next] ?? road;

    // lawn: one colour per season, blended into the next block in strips (blocks never overlap, build order doesn't matter)
    const g = box(`ground${b}`, this.layers[0]).addComponent(Graphics);
    const w = Screen.W + 4;
    const fill = (v0: number, v1: number, col: Rgb): void => {
      g.rect(-w / 2, this.y(v0 * m.step), w, (v1 - v0) * m.step + 1);
      g.fillColor = rgb(col);
      g.fill();
    };
    fill(own0, own1, ground);
    const pieces: { t0: number; t1: number; road: Rgb; edge: Rgb }[] = [{ t0: own0, t1: own1, road, edge: edgeOf(ground) }];
    if (blend) {
      const dv = (2 * half) / BLEND_STRIPS;
      for (let k = 0; k < BLEND_STRIPS; k++) {
        const t = (k + 0.5) / BLEND_STRIPS;
        const v0 = hi - half + dv * k;
        const col = mix(ground, groundNext, t);
        fill(v0, v0 + dv, col);
        pieces.push({ t0: v0, t1: v0 + dv, road: mix(road, roadNext, t), edge: edgeOf(col) });
      }
    }

    // lawn decor drawn in code (light / dark patches, tufts, flowers) on its own layer: above every block's lawn, below the road.
    // In winter the patches are snow shading and the tufts dry grass
    const lawn = box(`lawn${b}`, this.layers[3]).addComponent(Graphics);
    const snow = season === 'winter';
    const lightC = new Color(255, 255, 255, snow ? 84 : 28);
    const darkC = snow ? new Color(120, 160, 205, 40) : new Color(18, 84, 0, 26);
    const bladeC = snow ? new Color(150, 176, 204, 170) : rgb(mix(ground, [16, 84, 8], 0.42), 215);
    // the stretch past the first / last block that shows on screen borrows the neighbouring block's spots
    const spots = <T extends { i: number }>(get: (blk: number) => T[]): T[] => [
      ...get(b),
      ...(b === 0 ? get(-1).filter((p) => p.i >= lo) : []),
      ...(b === last ? get(b + 1).filter((p) => p.i <= topEnd) : []),
    ];
    for (const p of spots((k) => LevelMap.blockPatches(m, every, k, Screen.W / 2))) {
      lawn.ellipse(p.x, this.y(LevelMap.stopY(m, p.i)), p.rx, p.ry);
      lawn.fillColor = p.light ? lightC : darkC;
      lawn.fill();
    }
    lawn.fillColor = bladeC;
    for (const p of spots((k) => LevelMap.blockTufts(m, every, k, Screen.W / 2, ROAD / 2 + ROAD_EDGE + 6))) {
      const x = p.x;
      const y = this.y(LevelMap.stopY(m, p.i));
      const tw = p.rx;
      for (const [dx, h] of TUFT_BLADES) {
        const bx = x + dx * tw * 0.5;
        lawn.moveTo(bx - tw * 0.17, y);
        lawn.lineTo(bx + dx * tw * 0.55, y + h * tw);
        lawn.lineTo(bx + tw * 0.17, y);
        lawn.close();
      }
      lawn.fill();
    }
    for (const p of spots((k) => LevelMap.blockBlooms(m, every, k, Screen.W / 2, ROAD / 2 + ROAD_EDGE + 4))) {
      const x = p.x;
      const y = this.y(LevelMap.stopY(m, p.i));
      const rr = p.r;
      if (snow) {
        lawn.fillColor = SNOW_LUMP_SHADE;
        lawn.ellipse(x, y - rr * 0.22, rr * 1.25, rr * 0.72);
        lawn.fill();
        lawn.fillColor = SNOW_LUMP;
        lawn.ellipse(x, y + rr * 0.12, rr * 1.15, rr * 0.64);
        lawn.fill();
      } else if (season === 'autumn') {
        // a leaf: pointed ends, round middle, turned by `turn`
        const a = p.turn * Math.PI * 2;
        const ux = Math.cos(a) * rr * 1.15;
        const uy = Math.sin(a) * rr * 1.15;
        const vx = -Math.sin(a) * rr * 0.95;
        const vy = Math.cos(a) * rr * 0.95;
        lawn.fillColor = LEAVES[p.tone % LEAVES.length];
        lawn.moveTo(x - ux, y - uy);
        lawn.quadraticCurveTo(x + vx, y + vy, x + ux, y + uy);
        lawn.quadraticCurveTo(x - vx, y - vy, x - ux, y - uy);
        lawn.close();
        lawn.fill();
      } else {
        lawn.fillColor = PETALS[p.tone % PETALS.length];
        for (let k = 0; k < 5; k++) {
          const a = p.turn * Math.PI * 2 + (k * Math.PI * 2) / 5;
          lawn.circle(x + Math.cos(a) * rr * 0.62, y + Math.sin(a) * rr * 0.62, rr * 0.48);
        }
        lawn.fill();
        lawn.fillColor = HEARTS[p.tone % HEARTS.length];
        lawn.circle(x, y, rr * 0.42);
        lawn.fill();
      }
    }

    // road: first the darker edges (butt caps, never over another block's road), then the surface (round caps, joins the blocks)
    const r = box(`road${b}`, this.layers[4]).addComponent(Graphics);
    const trace = (t0: number, t1: number): void => {
      const n = Math.max(1, Math.ceil((t1 - t0) / 0.08));
      for (let k = 0; k <= n; k++) {
        const t = t0 + ((t1 - t0) * k) / n;
        const x = LevelMap.stopX(m, t);
        const y = this.y(LevelMap.stopY(m, t));
        if (k === 0) r.moveTo(x, y);
        else r.lineTo(x, y);
      }
    };
    r.lineJoin = Graphics.LineJoin.ROUND;
    r.lineCap = Graphics.LineCap.BUTT;
    r.lineWidth = ROAD + ROAD_EDGE * 2;
    for (const p of pieces) {
      trace(p.t0, p.t1);
      r.strokeColor = rgb(p.edge);
      r.stroke();
    }
    r.lineCap = Graphics.LineCap.ROUND;
    r.lineWidth = ROAD;
    for (const p of pieces) {
      trace(p.t0, p.t1);
      r.strokeColor = rgb(p.road);
      r.stroke();
    }
    // light pebbles on the road
    const rng = new Rng(4201 + b * 53);
    r.fillColor = new Color(255, 244, 214, 150);
    for (let k = 0; k < 46; k++) {
      const t = lo + rng.randf() * (topEnd - lo);
      const off = (rng.randf() * 2 - 1) * (ROAD / 2 - 8);
      r.circle(LevelMap.stopX(m, t) + off, this.y(LevelMap.stopY(m, t)), 2 + rng.randf() * 1.5);
      r.fill();
    }

    // shadows (one Graphics per block) and props: higher ones first, lower ones overlap them
    const props = box(`props${b}`, this.layers[5]);
    const sh = box('shadows', props).addComponent(Graphics);
    const shadowColor = snow ? new Color(70, 100, 130, 46) : new Color(26, 70, 12, 54);
    const shadow = (x: number, y: number, rx: number, ry: number): void => {
      sh.ellipse(x, y, rx, ry);
      sh.fillColor = shadowColor;
      sh.fill();
    };
    // flower props only in spring and summer
    const big = LevelMap.blockProps(m, every, b, Screen.W / 2, season === 'spring' || season === 'summer');
    const kinds = DECOR[season] ?? DECOR.summer;
    for (const p of LevelMap.blockDecor(m, every, b, Screen.W / 2, big, kinds).sort((p, q) => q.i - p.i)) {
      const name = kinds[p.slot % kinds.length];
      const dw = DECOR_W[name] ?? 72;
      const y = this.y(LevelMap.stopY(m, p.i));
      if (DECOR_SHADOW.has(name)) shadow(p.x + 4, y - dw * 0.34, dw * 0.38, dw * 0.13);
      const n = img(props, `map/${name}`, dw);
      at(n, p.x, y);
      if (p.flip) n.setScale(-1, 1, 1);
    }
    for (const p of big.sort((p, q) => q.i - p.i)) {
      const name = p.kind === 'tree' ? `tree_${season}` : p.kind === 'pond' && snow ? 'pond_winter' : p.kind;
      const pw = PROP_W[p.kind];
      const y = this.y(LevelMap.stopY(m, p.i));
      // ponds, flowers and fences lie flat: no shadow
      if (p.kind !== 'pond' && p.kind !== 'flowers' && p.kind !== 'fence') shadow(p.x + 6, y - pw * 0.34, pw * 0.4, pw * 0.14);
      const n = img(props, `map/${name}`, pw);
      at(n, p.x, y);
      if (p.flip) n.setScale(-1, 1, 1);
    }

    // stops, with the booster mark and chest beside them
    const stops = box(`stops${b}`, this.layers[6]);
    const eco = App.config.eco;
    const from = Math.max(1, b * every + 1);
    const to = Math.min(this.end, (b + 1) * every);
    for (let n = from; n <= to; n++) {
      const x = LevelMap.stopX(m, n);
      const y = this.y(LevelMap.stopY(m, n));
      const state = this.stateOf(n);
      const side = LevelMap.markSide(m, n);
      const booster = boosterAt(n);
      if (booster) {
        const ax = x + side * MARK_DX;
        shadow(ax, y - MARK * 0.36, MARK * 0.36, MARK * 0.12);
        at(img(props, `icon/skill_${booster}`, MARK, MARK, 'booster'), ax, y + 8);
      }
      if (Milestones.isMilestone(eco, n) && state !== 'done') {
        const cx = x - side * CHEST_DX;
        shadow(cx, y - CHEST * 0.34, CHEST * 0.4, CHEST * 0.13);
        at(img(props, 'icon/chest', CHEST, CHEST, 'chest'), cx, y + 2);
      }
      const d = state === 'current' ? STOP_NOW : STOP;
      shadow(x, y - d * 0.44, d * 0.46, d * 0.16);
      at(this.stop(stops, n, state), x, y);
    }
    if (b === last && this.more > 0) this.ahead(stops);
    return [g.node, lawn.node, r.node, props, stops];
  }

  private stateOf(n: number): StopState {
    const level = App.save.data.level;
    return n < level ? 'done' : n === level ? 'current' : 'locked';
  }

  /** Past the end of the path: a few faded locked stops, then a sign with how many levels are left */
  private ahead(stops: Node): void {
    const m = this.m;
    MORE_GHOSTS.forEach((alpha, k) => {
      const n = this.end + k + 1;
      const s = this.stop(stops, n, 'locked');
      opacity(s).opacity = alpha;
      at(s, LevelMap.stopX(m, n), this.y(LevelMap.stopY(m, n)));
    });
    const msg = tr('LV_MORE', this.more);
    const sign = capsule(stops, 0, MORE_H, 'kit/ic_lock', msg, 32, 'skin/f_hud', msg);
    at(sign.node, 0, this.y(LevelMap.stopY(m, this.end + MORE_AT)));
  }

  /** One stop: disc + level number */
  private stop(parent: Node, n: number, state: StopState): Node {
    // test mode opens unplayed levels too (App.reach): drawn like cleared ones, without check or lock
    const open = n <= App.reach();
    const d = state === 'current' ? STOP_NOW : STOP;
    const holder = box(`lv${n}`, parent, d, d);
    if (state === 'current') {
      // gold, one size up, soft glow behind, the disc breathes (the press scales the holder: two tweens never share a node)
      const glow = img(holder, 'kit/fx_glow', d * 1.9, d * 1.9, 'glow');
      opacity(glow).opacity = 150;
      const ball = img(holder, 'map/stop_gold', d, d, 'ball');
      at(text(ball, String(n), 62, { outline: INK_NOW, sharp: 2 }).node, 0, 5);
      fx.breathe(ball, 0.05, 1.2);
    } else if (open) {
      const ball = img(holder, 'map/stop_green', d, d, 'ball');
      at(text(ball, String(n), 46, { outline: INK_DONE, sharp: 2 }).node, 0, 4);
      if (state === 'done') at(img(holder, 'kit/ic_check', 40, 40, 'check'), d * 0.38, d * 0.36);
    } else {
      // not reached: dark frosted disc (the home keys' and booster keys' kind), set back
      const ball = img(holder, 'clay/prop_disc', d, d, 'ball');
      at(text(ball, String(n), 32, { color: LOCKED_INK, outline: INK }).node, 0, 18);
      at(img(ball, 'kit/ic_lock', 30, 30, 'lock'), 0, -18);
    }
    onTap(holder, () => this.open(n, holder), { sound: null });
    return holder;
  }

  private open(n: number, holder: Node): void {
    const ball = holder.getChildByName('ball');
    if (n > App.reach()) {
      if (ball) fx.shake(ball, 8);
      sfx('blocked');
      ui.toast(tr('LV_LOCKED'));
      return;
    }
    sfx('tap');
    if (ball) Tween.stopAllByTarget(ball);
    this.scroller?.stop();
    Flow.startLevel(n);
  }
}
