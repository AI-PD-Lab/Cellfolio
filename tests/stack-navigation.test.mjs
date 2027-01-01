import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
const N = E.author.StackNavigation
test('pointer anchors stay within one source pixel while zooming into very large planes', () => {
  for (const shape of [
    { x: 768, y: 2345 },
    { x: 9001, y: 1 },
    { x: 2147483647, y: 1655443211 },
  ]) {
    const base = N.whole(shape)
    for (const u of [0, 0.001, 0.1, 0.375, 0.5, 0.801, 1]) {
      const cursor = N.pixel(base, u, 1 - u)
      const view = N.zoom(shape, base, 44, u, 1 - u)
      const after = N.pixel(view, u, 1 - u)
      for (const k of ['x', 'y']) assert.ok(Math.abs(cursor[k] - after[k]) <= 1)
      const left = N.pan(shape, view, -3e9, -3e9)
      const right = N.pan(shape, view, 3e9, 3e9)
      for (const k of ['x', 'y']) {
        assert.equal(left[k][0], 0)
        assert.equal(right[k][1], shape[k] - 1)
        assert.equal(N.size(left[k]), N.size(right[k]))
        assert.equal(N.size(left[k]), N.size(view[k]))
      }
      assert.ok(N.full(shape, N.zoom(shape, view, 0.001)))
    }
  }
})
test('handles change only their intended edges, retain steps and never invert ranges', () => {
  const shape = { x: 83, y: 97 },
    area = { x: [15, 30, 4], y: [20, 40, 2], z: [1, 6, 2] },
    start = { x: 19, y: 27 }
  const next = N.adjust(shape, area, 'ne', start, { x: 65, y: 55 })
  assert.deepEqual(next, { x: [15, 65, 4], y: [40, 40, 2], z: [1, 6, 2] })
  assert.deepEqual(N.adjust(shape, area, 'move', start, { x: 0, y: 96 }), {
    x: [0, 15, 4],
    y: [76, 96, 2],
    z: [1, 6, 2],
  })
  const square = N.adjust(shape, area, 'draw', start, { x: 10, y: 95 }, true)
  assert.deepEqual(square, { x: [0, 19, 4], y: [27, 46, 2], z: [1, 6, 2] })
  assert.deepEqual(area, { x: [15, 30, 4], y: [20, 40, 2], z: [1, 6, 2] })
  assert.deepEqual(N.relative({ x: [20, 39], y: [25, 74] }, area), {
    left: '-25%',
    top: '-10%',
    width: '80%',
    height: '42%',
  })
})
