// The copy finder (tools/level/copies.ts) sees through what a copy tool changes: mirror, container order, names of colours and pictures.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { copies, fingerprint } from '../tools/level/copies';

test('a mirrored, renamed or reordered board is the same board, a changed one is not', () => {
  const shelf = { cols: 2, rows: 2, cells: [[0, 1], [1], null, [2, 2]], orders: [0, 1, 2], cover: [1] };
  const shelf2 = { cols: 2, rows: 2, cells: [[7], [5, 7], [9, 9], null], orders: [5, 7, 9], cover: [0] };
  assert.equal(fingerprint(shelf), fingerprint(shelf2));
  assert.notEqual(fingerprint(shelf), fingerprint({ ...shelf2, orders: [7, 5, 9] }));

  const tiles = { tiles: [{ x: 0, y: 0, z: 0, face: 'a' }, { x: 2, y: 1, z: 1, face: 'b', ice: 1 }] };
  assert.equal(fingerprint(tiles), fingerprint({ tiles: [{ x: 5, y: 1, z: 1, face: 'c', ice: 1 }, { x: 7, y: 0, z: 0, face: 'd' }] }));

  const ropes = { ropes: [{ f: [0, 1], pot: 0, cap: 3 }, { f: [1, 0, 1], pot: 1, cap: 3, lock: 0, need: 1 }, { f: [], pot: -1, cap: 3 }], waves: [{ f: [0], pot: 1, cap: 3 }, null] };
  const again = { ropes: [{ f: [4, 2, 4], pot: 4, cap: 3, lock: 2, need: 1 }, { f: [], pot: -1, cap: 3 }, { f: [2, 4], pot: 2, cap: 3 }], waves: [{ f: [2], pot: 4, cap: 3 }, null] };
  assert.equal(fingerprint(ropes), fingerprint(again));

  const cars = { cols: 4, rows: 3, units: [{ x: 0, y: 0, w: 2, h: 1, facing: 'left' }, { x: 3, y: 1, w: 1, h: 2, facing: 'up' }] };
  const other = { cols: 4, rows: 3, units: [{ x: 2, y: 0, w: 2, h: 1, facing: 'right' }, { x: 0, y: 1, w: 1, h: 2, facing: 'up' }] };
  assert.equal(fingerprint(cars), fingerprint(other));
  assert.deepEqual(copies([[1, cars], [2, shelf], [5, other], [9, cars]]), [{ id: 5, first: 1, last: 1 }, { id: 9, first: 1, last: 5 }]);
});
