// Result page title and background (from Animal Out, owner 2026-12-12: the scaffold's result page is Animal Out's).
// Title: "GREAT!" in six coloured letter pictures (ui/win/<letter>.png, Codex art) that drop one by one, squash and bounce,
// then wave together and hop left to right now and then with a couple of sparkles. Not translated (the same picture in every language).
// Background: warm sky, golden glow, clouds (ui/win/bg.jpg), no in-level scene behind. Swap the pictures for the game's own (docs/00).
import { Color, Node, tween, UITransform, Vec3 } from 'cc';
import * as fx from '../ui/fx';
import { at, box, img, lazyImg, opacity, tint } from '../ui/kit';
import { Screen } from '../ui/screen';

/** The six letter pictures (ui/win/<key>.png) and their widths at height LETTER_H */
const LETTERS: readonly [string, number][] = [
  ['g', 173],
  ['r', 150],
  ['e', 135],
  ['a', 168],
  ['t', 160],
  ['x', 88],
];
const LETTER_H = 200;
/** Gap between letters (negative: the white rims overlap a little and read as one word) */
const GAP = -8;
/** Delay of each letter after the previous one, drop height, fall time */
const STEP = 0.08;
const DROP = 260;
const FALL = 0.22;
/** Once landed: wave height, period and lag per letter; every few seconds the letters hop left to right, hop height */
const WAVE = { amp: 9, period: 1.3, lag: 0.11 };
const HOP = { every: 2.8, h: 34, lag: 0.07 };
/** Colour under the background until it loads (the sky's middle colour) */
const SKY = new Color(250, 178, 160, 255);

/** Pictures of the result page: preloaded when a level starts (gameView), so the win doesn't wait for them */
export const WIN_FRAMES: readonly string[] = [...LETTERS.map(([k]) => `win/${k}`), 'win/bg'];

/** Width of "GREAT!" at height LETTER_H */
const naturalW = (): number => LETTERS.reduce((s, [, w]) => s + w, 0) + GAP * (LETTERS.length - 1);

/** Full-screen background: sky colour first, the 9:16 picture on top once loaded (covers taller and wider screens); fades in */
export function winSky(parent: Node, fade = 0.25): Node {
  const n = box('win_sky', parent, Screen.W + 4, Screen.H + 4);
  tint(n, Screen.W + 4, Screen.H + 4, SKY, 'base');
  const h = Math.max(Screen.H, (Screen.W * 16) / 9) + 4;
  lazyImg(n, 'win/bg', (h * 9) / 16, h);
  const o = opacity(n);
  o.opacity = 0;
  tween(o).to(fade, { opacity: 255 }).start();
  return n;
}

/**
 * "GREAT!": `width` wide (height in proportion), the letters' baseline on y = 0 (node origin at the bottom centre). delay = when the first letter drops
 */
export function winTitle(parent: Node, width: number, delay = 0.05): Node {
  const root = box('win_title', parent);
  const k = width / naturalW();
  const h = LETTER_H * k;
  let x = -width / 2;
  const letters: Node[] = [];
  LETTERS.forEach(([key, w0], i) => {
    const w = w0 * k;
    // outer node waves up and down, inner node is the letter: drops, squashes, hops now and then. Anchor at the bottom, so it squashes on the ground
    const slot = box(`slot_${key}`, root);
    at(slot, x + w / 2, 0);
    const n = img(slot, `win/${key}`, w, h, `win_${key}`);
    (n.getComponent(UITransform) as UITransform).setAnchorPoint(0.5, 0);
    n.setPosition(0, DROP, 0);
    const op = opacity(n);
    op.opacity = 0;
    const t0 = delay + i * STEP;
    tween(op).delay(t0).to(0.08, { opacity: 255 }).start();
    tween(n)
      .delay(t0)
      .to(FALL, { position: new Vec3(0, 0, 0) }, { easing: 'quadIn' })
      .call(() => fx.sparkle(root, slot.position.x, h * 0.15, 4, 70, undefined, 26))
      .to(0.07, { scale: new Vec3(1.22, 0.74, 1) }, { easing: 'quadOut' })
      .to(0.1, { scale: new Vec3(0.92, 1.12, 1) }, { easing: 'quadOut' })
      .to(0.12, { scale: new Vec3(1, 1, 1) }, { easing: 'sineOut' })
      .start();
    letters.push(n);
    x += w + GAP * k;
  });
  // landed: wave, and a hop now and then
  const settled = delay + (LETTERS.length - 1) * STEP + FALL + 0.3;
  letters.forEach((n, i) => {
    const slot = n.parent as Node;
    const up = new Vec3(0, WAVE.amp * k, 0);
    const down = new Vec3(0, -WAVE.amp * k, 0);
    tween(slot)
      .delay(settled + i * WAVE.lag)
      .repeatForever(
        tween(slot)
          .by(WAVE.period / 2, { position: up }, { easing: 'sineInOut' })
          .by(WAVE.period / 2, { position: down }, { easing: 'sineInOut' }),
      )
      .start();
    const hop = HOP.h * k;
    tween(n)
      .delay(settled + 0.9 + i * HOP.lag)
      .repeatForever(
        tween(n)
          .to(0.06, { scale: new Vec3(1.1, 0.88, 1) })
          .to(0.16, { position: new Vec3(0, hop, 0), scale: new Vec3(0.94, 1.08, 1) }, { easing: 'quadOut' })
          .to(0.16, { position: new Vec3(0, 0, 0), scale: new Vec3(1, 1, 1) }, { easing: 'quadIn' })
          .to(0.06, { scale: new Vec3(1.08, 0.92, 1) })
          .to(0.08, { scale: new Vec3(1, 1, 1) })
          .call(() => {
            if (i === LETTERS.length - 1) fx.sparkle(root, (Math.random() - 0.5) * width * 0.8, h * (0.8 + Math.random() * 0.3), 3, 60, undefined, 24);
          })
          .delay(HOP.every - 0.52),
      )
      .start();
  });
  return root;
}

/** Letter height at `width` */
export const winTitleH = (width: number): number => (LETTER_H * width) / naturalW();
