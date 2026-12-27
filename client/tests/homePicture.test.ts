// The checks of the home background (client/tools/ui/home_picture.ts): the warning about a busy one tells the approved pictures from the
// ones the owner sent back; the ban on blur lets every sharp picture through and catches the same pictures blurred or fogged.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import sharp from 'sharp';
import { blurred, busyMiddle, LIMIT } from '../tools/ui/home_picture';
import { ROOT } from './helpers';

const of = (name: string): Promise<number> => busyMiddle(join(ROOT, 'docs/ux/img', `home_bg_${name}.jpg`));

// The sample pictures belong to the base; a game that copied no docs/ has only the check itself
const skip = !existsSync(join(ROOT, 'docs/ux/img/home_bg_ok_ship.jpg'));

describe('home background: calm behind the hero', { skip }, () => {
  for (const name of ['ok_ship', 'ok_animal']) it(`approved ${name}: no warning`, async () => assert.ok((await of(name)) < LIMIT - 2, String(await of(name))));
  for (const name of ['bad_ship', 'bad_car']) it(`sent back ${name}: warning`, async () => assert.ok((await of(name)) > LIMIT + 2, String(await of(name))));
});

describe('backgrounds: never blurred', { skip }, () => {
  for (const name of ['ok_ship', 'ok_animal', 'bad_ship', 'bad_car']) {
    const file = join(ROOT, 'docs/ux/img', `home_bg_${name}.jpg`);
    it(`${name}: sharp passes, blurred and fogged are caught`, async () => {
      assert.equal(await blurred(file), null);
      const small = await sharp(file).resize(512).jpeg({ quality: 95 }).toBuffer();
      assert.match(String(await blurred(await sharp(small).blur(2.5).jpeg({ quality: 95 }).toBuffer())), /blurred|fogged/);
      // Fog: everything drawn 95 % of the way to white
      assert.match(String(await blurred(await sharp(small).linear(0.05, 242).jpeg({ quality: 95 }).toBuffer())), /fogged/);
    });
  }
});
