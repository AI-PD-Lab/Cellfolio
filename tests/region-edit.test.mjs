import assert from 'node:assert/strict'
import { test } from 'node:test'
import vm from 'node:vm'
import { read } from '../scripts/common.mjs'
const R = vm.runInThisContext('(()=>{' + read('public/region-edit.js') + ';return RegionEdit})()')
const screen = { x: 120, y: 100 }

test('Region resize, translation and snap preserve fractional coordinates and bounds', () => {
  const r = { type: 'rect', x: 10, y: 15, w: 40, h: 20 }
  assert.deepEqual(R.drag({ region: r, grip: 4 }, 70, 90, screen, true), { ...r, w: 110, h: 55 })
  assert.deepEqual(R.drag({ region: r, grip: 0 }, 70, 90, screen), { ...r, x: 50, y: 35, w: 20, h: 55 })
  assert.deepEqual(R.shift({ ...r, x: 10.5 }, 1, 2, screen), { ...r, x: 11.5, y: 17 })
  assert.deepEqual(R.shift(r, -50, 125, screen), { ...r, x: 0, y: 80 })
  assert.equal(R.hit(r, 45, 33, 1), true)
  assert.equal(R.nearest(r, 50, 35, 1), 4)
  assert.equal(R.nearest(r, 30, 25, 1), null)
  const line = { type: 'line', x1: 0, y1: 0, x2: 35, y2: 40 }
  const out = R.drag({ region: line, grip: 1 }, 50, 48, screen, true)
  assert.equal(out.x2, out.y2)
  assert.equal(R.hit(line, 35, 5, 1), false)
})
test('Polygon points insert on the nearest segment and mask pixels keep their islands', () => {
  const tri = {
    type: 'polygon',
    points: [
      [0, 0],
      [100, 0],
      [0, 90],
    ],
  }
  const r = R.vertex(tri, 45, 47, 1, false)
  assert.deepEqual(r.points[2], [45, 47])
  assert.deepEqual(R.vertex(r, 45, 46, 1, true), tri)
  assert.equal(R.vertex(tri, 45, 46, 1, true), null)
  assert.ok(R.hit(tri, 22, 22, 1))
  assert.ok(!R.hit(tri, 98, 72, 1))
  const m = {
    type: 'mask',
    x: 10,
    y: 20,
    w: 3,
    h: 3,
    rle: [0, 4, 1, 4],
    outlines: [
      [
        [10, 20],
        [13, 20],
        [13, 23],
        [10, 23],
      ],
    ],
  }
  assert.equal(R.hit(m, 11, 21, 1), false)
  assert.equal(R.hit(m, 12, 22, 1), true)
  assert.equal(R.hit(m, 8, 21, 1), false)
  assert.deepEqual(R.shift(m, 2, -1, screen).outlines[0][0], [12, 19])
})
