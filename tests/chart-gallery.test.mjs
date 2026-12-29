import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Resvg } from '@resvg/resvg-js'
import { ScienceData as S, Worksheets as W, ScientificDrawing as D } from '../scripts/common.mjs'

const source = W.asSheet({ headers: ['Mass'], rows: [[1], [2]] }, 'Study', 'plot_source')
const panel = (p, s = {}) =>
  S.linked(
    source,
    {
      method: 'beeswarm',
      title: 'Chart',
      plots: [{ title: 'Assessment', x: 'Study', y: 'Response', ...p }],
    },
    0,
    'plot',
    { columns: [0] },
    s,
  )
const series = (shape, points) => ({ name: '<test image>', shape, points, paint: 0 })

test('Swarm packing preserves coordinates and avoids overlap in supported densities', () => {
  const vals = Array.from({ length: 35 }, (_, i) => (i * 31) % 12)
  for (const direction of [0, 1, -1]) {
    const { r, offsets } = D.packDots(vals, 5, 80, direction)
    assert.ok(r > 0.48 && r < 5)
    assert.deepEqual(D.packDots(vals, 5, 80, direction), { r, offsets })
    for (const [i, d] of offsets.entries()) {
      assert.ok(Math.abs(d) + r <= 80 && direction * d >= 0)
      for (let j = 0; j < i; j++) assert.ok(Math.hypot(d - offsets[j], vals[i] - vals[j]) >= 2 * r + 0.5999)
    }
  }
  const compact = D.packDots(Array(20000).fill(0), 12, 7, 1, 1)
  assert.equal(compact.r, 0.48)
  assert.ok(compact.offsets.every((x) => x >= 0 && x <= 7))
})
test('Bounded vector shapes, category labels and both orientations survive conversion', () => {
  const p = {
    categories: ['<study>'],
    series: [
      series('rainRight', [
        [0, 1],
        [0, 2],
        [0, 3],
      ]),
      series('cloudLeft', [
        [0, 1, 0.25],
        [0, 2, 1],
        [0, 3, 0.2],
      ]),
      series('box', [[0, 2, 1.5, 2.5, 1, 3]]),
    ],
  }
  for (const horizontal of [false, true]) {
    const chart = panel(p, {
      horizontal,
      swarmWidth: 0.65,
      swarmGap: 2.1,
      densityWidth: 0.85,
      whiskerWidth: 0.6,
    })
    const svg = D.svg(chart)
    assert.match(svg, /&lt;study&gt;/)
    assert.doesNotMatch(svg, /<image|<study>|NaN|Infinity|undefined/)
    assert.ok(new Resvg(svg).render().width > 0)
  }
  assert.throws(() => S.style({ swarmGap: 40 }), /swarmGap/)
  assert.throws(() => S.plot({ series: [series('rainLeft', [[1]])] }), /numeric/)
  assert.throws(() => S.plot({ series: [series('cloudLeft', [[0, 2, 1.1]])] }), /density/)
  assert.throws(() => S.plot({ series: [series('fan', [[0, 1, 2, 3, 4, NaN]])] }), /numeric/)
})
test('Vector-field angles, reversed axes and two-dimensional error bars stay editable', () => {
  const p = {
    equal: true,
    invertY: true,
    series: [
      series('vectors', [
        [0, 0, 1, 1],
        [1, 1, 2, 2],
      ]),
      series('xyerror', [[1, 1, 0, 2, 0, 2]]),
    ],
  }
  assert.equal(S.plot(p).equal, true)
  assert.equal(S.plot(p).invertY, true)
  const svg = D.svg(panel(p))
  assert.doesNotMatch(svg, /NaN|Infinity|undefined/)
  assert.notEqual(svg, D.svg(panel(p, { errors: 'none' })))
  assert.notEqual(svg, D.svg(panel(p, { invertY: false })))
  assert.throws(
    () => D.svg(panel({ ...p, series: [series('vectors', [[1, 1, 2, 2]])] }, { xScale: 'log' })),
    /linear/,
  )
})
