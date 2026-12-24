// The loading page's two paintings and their numbers (assets/boot/picture.json) on every shape of screen
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { type BootPicture, pictureSpot } from '../assets/scripts/core/play/bootPicture';

const boot = (f: string) => fileURLToPath(new URL(`../assets/boot/${f}`, import.meta.url));
const cfg = JSON.parse(readFileSync(boot('picture.json'), 'utf8')) as BootPicture;
const size = async (f: string) => {
  const m = await sharp(boot(`${f}.jpg`)).metadata();
  return { w: m.width ?? 0, h: m.height ?? 0 };
};

/** Design units: name, width, height, first free line under the camera or the status bar */
const SCREENS: [string, number, number, number][] = [
  ['393x852', 750, 1626, 113], ['402x874', 750, 1631, 116], ['430x932', 750, 1626, 103], ['440x956', 750, 1630, 106],
  ['19:9', 750, 1583, 60], ['20:9', 750, 1667, 75], ['21:9', 750, 1750, 60], ['22:9', 750, 1833, 60],
  ['18:9', 750, 1500, 50], ['375x667', 750, 1334, 40], ['16:10', 834, 1334, 25], ['3:4', 1000, 1334, 31], ['iPad Air', 938, 1334, 27],
];

test('the painting covers every screen, title below the camera, hero above the loading bar', async () => {
  for (const [name, w, h, top] of SCREENS) {
    const art = h / w >= cfg.tallFrom ? cfg.tall : cfg.wide;
    const px = await size(art.file);
    // ui/loading.ts place(): half the bar and its rim above the bar's middle
    const bar = h * (1 - cfg.barY) - 22;
    const p = pictureSpot({ w, h, top, bar }, { ...art, ...px });
    assert.ok(Math.abs(p.w / p.h - px.w / px.h) < 1e-6, `${name}: stretched`);
    assert.ok(p.w >= w && p.h - p.cut >= h, `${name}: an edge is bare`);
    assert.ok(p.cut > -8, `${name}: more than a little sky is missing (${p.cut})`);
    assert.ok(p.h * art.from - p.cut >= top + 3.9, `${name}: the title is at the camera`);
    assert.ok(p.h * art.to - p.cut <= bar, `${name}: the hero stands in the bar`);
    // The middle 64 % of the width hold title and hero
    assert.ok(w / p.w >= 0.64, `${name}: the sides are cut`);
  }
});

test('a picture too high for the room gives way in the right order', () => {
  // Hero in the bar: the picture goes up, but never so far that the title reaches the camera
  const art = { w: 750, h: 2000, from: 0.05, to: 0.95, over: 0 };
  const p = pictureSpot({ w: 748, h: 1400, top: 40, bar: 1300 }, art);
  assert.equal(p.cut, 2000 * 0.05 - 40 - 4);
});
