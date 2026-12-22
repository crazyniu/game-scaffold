// The place behind the hero on home (docs/03 section 4.10, docs/09 section 6): two questions.
//
// 1. Is it SHARP? A failure for every picture in ui/bg. Never blur, fog or fade a picture to calm it (owner 2026-12-22 on Car Jam:
// 「模糊效果做得太差劲了，还不如不做呢」); draw it smaller and simpler. Measured: of the small squares holding a clear step between
// light and dark, the share where that step is smeared over many pixels. Ground truth: the four pictures below have 1 to 4 %, the same
// pictures blurred by 4 px of 1024 have 68 % and more. A picture with next to no clear step at all is fogged. One blurred object in a
// sharp picture passes: the eye decides.
//
// 2. Is it calm? A warning, never a failure: the eye decides.
// Measured: the share of pixels with a hard edge in the middle of the picture, between the shortcut columns, from under the top row to
// the hero. Ground truth of 2026-12-22, two pictures the owner approved and two sent back (docs/ux/img/home_bg_*.jpg):
//   approved  Ship Jam's calm harbour 3.1, Animal Out's farm 8.2      sent back  Ship Jam's first harbour 19.0, Car Jam's car park 20.6
// The strips behind the icons are NOT measured: Animal Out's approved farm is the busiest of the four there, so a limit would be wrong.
// Usage (in client/): npx tsx tools/ui/home_picture.ts [picture ...] [--top=<px>]
//   without a picture: the shipped home background, and for sharpness every picture in ui/bg; --top = first row of the 9:16 part that home shows, when the picture is longer
import { existsSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { readAccepted, sift } from './accepted';

/** Percent of hard edges above which the place competes with the hero */
export const LIMIT = 12;
/** The middle: x and y as parts of the 9:16 picture */
export const MIDDLE = { x0: 0.23, x1: 0.77, y0: 0.2, y1: 0.65 };
const W = 375;
const EDGE = 24;

/** Percent of pixels in the middle whose grey value jumps to the next one */
export async function busyMiddle(picture: string | Buffer, top = 0): Promise<number> {
  const m = await sharp(picture).metadata();
  // The part home shows: the whole width at 9:16; of a lower picture the whole height and the middle of its width
  const h0 = Math.min(m.height - top, Math.round((m.width * 16) / 9));
  const w0 = Math.min(m.width, Math.round((h0 * 9) / 16));
  const left = Math.round((m.width - w0) / 2);
  const h = Math.round((W * h0) / w0);
  const { data } = await sharp(picture).extract({ left, top, width: w0, height: h0 }).resize(W, h).greyscale().raw().toBuffer({ resolveWithObject: true });
  let n = 0;
  let hard = 0;
  for (let y = Math.floor(MIDDLE.y0 * h); y < Math.floor(MIDDLE.y1 * h) - 1; y++) {
    for (let x = Math.floor(MIDDLE.x0 * W); x < Math.floor(MIDDLE.x1 * W) - 1; x++) {
      const i = y * W + x;
      n++;
      if (Math.hypot(data[i + 1] - data[i], data[i + W] - data[i]) > EDGE) hard++;
    }
  }
  return Math.round((1000 * hard) / n) / 10;
}

/** Percent of smeared edges above which a picture counts as blurred; clear steps under which it counts as fogged */
export const SOFT_LIMIT = 35;
export const STEPS_LEAST = 60;
const SHARP_W = 512;
const SQUARE = 8;

/** How many squares of the picture hold a clear step, and the percent of them where the step is smeared */
export async function softEdges(picture: string | Buffer): Promise<{ steps: number; soft: number }> {
  const { data, info } = await sharp(picture).resize(SHARP_W).greyscale().raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = Math.min(info.height, Math.round((SHARP_W * 16) / 9));
  let steps = 0;
  let soft = 0;
  for (let by = 0; by + SQUARE < h; by += SQUARE) {
    for (let bx = 0; bx + SQUARE < w; bx += SQUARE) {
      let lo = 255;
      let hi = 0;
      let jump = 0;
      for (let y = by; y < by + SQUARE; y++) {
        for (let x = bx; x < bx + SQUARE; x++) {
          const v = data[y * w + x];
          lo = Math.min(lo, v);
          hi = Math.max(hi, v);
          jump = Math.max(jump, Math.abs(data[y * w + x + 1] - v), Math.abs(data[(y + 1) * w + x] - v));
        }
      }
      if (hi - lo <= 14) continue;
      steps++;
      if (jump < (hi - lo) * 0.3) soft++;
    }
  }
  return { steps, soft: steps ? Math.round((100 * soft) / steps) : 0 };
}

/** What is wrong with it, or null */
export async function blurred(picture: string | Buffer): Promise<string | null> {
  const { steps, soft } = await softEdges(picture);
  if (steps < STEPS_LEAST) return `only ${steps} clear edges in it (least ${STEPS_LEAST}): fogged or faded`;
  return soft > SOFT_LIMIT ? `${soft}% of its edges are smeared (most ${SOFT_LIMIT}): blurred` : null;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const top = Number(args.find((a) => a.startsWith('--top='))?.slice(6) ?? 0);
  const given = args.filter((a) => !a.startsWith('--'));
  const bg = fileURLToPath(new URL('../../assets/resources/ui/bg/', import.meta.url));
  const list = readAccepted();
  if (!given.length && !list.look.check) return console.log(`backgrounds: not checked: ${list.look.reason}`);
  const files = given.length ? given : ['home.jpg', 'home.png'].map((f) => join(bg, f)).filter((f) => existsSync(f));
  if (!files.length) console.log('home picture: no bg/home here; measure yours with npx tsx tools/ui/home_picture.ts <picture>');
  for (const f of files) {
    const v = await busyMiddle(f, top);
    console.log(
      v > LIMIT
        ? `WARNING home picture ${basename(f)}: ${v}% hard edges behind the hero (calm: under ${LIMIT}). The place must be small and simple, one or two objects in softer colours, and sharp: docs/03 section 4.10. Look at it at phone size with the hero and the icons on it.`
        : `home picture ${basename(f)}: calm (${v}% hard edges behind the hero, limit ${LIMIT})`,
    );
  }
  const all = given.length ? given : existsSync(bg) ? readdirSync(bg).filter((f) => /\.(jpg|png)$/.test(f)).map((f) => join(bg, f)) : [];
  const soft = (await Promise.all(all.map(async (f) => ({ rule: 'blur', file: basename(f), text: (await blurred(f)) ?? '' })))).filter((r) => r.text);
  const { left: bad, kept, wrong } = given.length ? { left: soft, kept: 0, wrong: [] } : sift(soft, list, ['blur']);
  for (const w of wrong) console.error(`client/tools/ui/accepted.json: ${w}`);
  for (const r of bad) console.error(`${r.file}: ${r.text}. Never blur, fog or fade a background; draw it again, smaller and simpler (docs/03 section 4.10)`);
  if (bad.length || wrong.length) process.exit(1);
  console.log(`backgrounds: ${all.length} pictures, ${kept ? `${kept} accepted, the others` : 'all'} sharp`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) void main();
