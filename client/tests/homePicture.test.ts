// The warning about a busy home background must tell the approved pictures from the ones the owner sent back (client/tools/ui/home_picture.ts).
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { busyMiddle, LIMIT } from '../tools/ui/home_picture';
import { ROOT } from './helpers';

const of = (name: string): Promise<number> => busyMiddle(join(ROOT, 'docs/ux/img', `home_bg_${name}.jpg`));

describe('home background: calm behind the hero', () => {
  for (const name of ['ok_ship', 'ok_animal']) it(`approved ${name}: no warning`, async () => assert.ok((await of(name)) < LIMIT - 2, String(await of(name))));
  for (const name of ['bad_ship', 'bad_car']) it(`sent back ${name}: warning`, async () => assert.ok((await of(name)) > LIMIT + 2, String(await of(name))));
});
