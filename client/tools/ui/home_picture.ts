// Is the place behind the hero on home calm? (docs/03 section 4.10, docs/09 section 6)  A warning, never a failure: the eye decides.
// Measured: the share of pixels with a hard edge in the middle of the picture, between the shortcut columns, from under the top row to
// the hero. Ground truth of 2026-12-22, two pictures the owner approved and two sent back (docs/ux/img/home_bg_*.jpg):
//   approved  Ship Jam's calm harbour 3.1, Animal Out's farm 8.2      sent back  Ship Jam's first harbour 19.0, Car Jam's car park 20.6
// The strips behind the icons are NOT measured: Animal Out's approved farm is the busiest of the four there, so a limit would be wrong.
// Usage (in client/): npx tsx tools/ui/home_picture.ts [picture ...] [--top=<px>]
//   without a picture: the shipped home background; --top = first row of the 9:16 part that home shows, when the picture is longer
import { existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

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

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const top = Number(args.find((a) => a.startsWith('--top='))?.slice(6) ?? 0);
  const given = args.filter((a) => !a.startsWith('--'));
  const bg = fileURLToPath(new URL('../../assets/resources/ui/bg/', import.meta.url));
  const files = given.length ? given : ['home.jpg', 'home.png'].map((f) => join(bg, f)).filter((f) => existsSync(f));
  if (!files.length) console.log('home picture: no bg/home here; measure yours with npx tsx tools/ui/home_picture.ts <picture>');
  for (const f of files) {
    const v = await busyMiddle(f, top);
    console.log(
      v > LIMIT
        ? `WARNING home picture ${basename(f)}: ${v}% hard edges behind the hero (calm: under ${LIMIT}). The place must be simple, pale and hazy with one or two objects: docs/03 section 4.10. Look at it at phone size with the hero and the icons on it.`
        : `home picture ${basename(f)}: calm (${v}% hard edges behind the hero, limit ${LIMIT})`,
    );
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) void main();
