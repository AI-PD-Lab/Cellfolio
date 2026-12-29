import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Resvg } from '@resvg/resvg-js'
import { ScienceData as S, ScientificDrawing as D, engine as E } from '../scripts/common.mjs'

const chart = (shape, points, plot = {}, style = {}) =>
  S.chart({
    plot: { title: 'Map', x: 'X', y: 'Y', series: [{ shape, points, name: '<Height>' }], ...plot },
    style,
  })
const mesh = [
  [-1, -1, 0, 0, 0],
  [1, -1, 1, 1, 0],
  [-1, 1, 1, 0, 1],
  [1, 1, 0.4, 1, 1],
]
test('Project measurements through all quadrants and preserve vector output when releasing layers', () => {
  for (const a of [-180, -135, -90, -45, 0, 45, 90, 135, 180]) {
    for (const [type, points, plot] of [
      ['meshXYZ', mesh],
      ['pointXYZ', mesh.map((q) => q.slice(0, 3))],
      ['trackXYZ', mesh.map((q) => q.slice(0, 3))],
      [
        'columnXYZ',
        [
          [0, 0, -1],
          [0, 1, 2],
          [1, 1, 5],
        ],
        { categories: ['One', 'Two'], rowLabels: ['A', 'B'] },
      ],
      [
        'ridgeXYZ',
        [
          [1, 0, 2],
          [2, 0, 3],
          [3, 0, 0],
        ],
        { categories: ['Height'] },
      ],
      [
        'arrowXYZ',
        [
          [0, 1, 2, 1, -1, 3, 2],
          [0, 0, 1, 0, 0, 1, 0],
        ],
      ],
    ]) {
      const c = chart(type, points, plot, {
        azimuth: a,
        elevation: (Math.abs(a) % 80) + 5,
        z: '<θ>',
        spaceColor: 'value',
        meshEdges: true,
        values: true,
      })
      const svg = D.svg(c)
      assert.doesNotMatch(svg, /NaN|Infinity|<image|<Height>|<θ>/)
      assert.match(svg, /&lt;θ&gt;/)
      assert.deepEqual(S.chart(c), c)
      if (a === 45) {
        assert.ok(new Resvg(svg).render().width > 0)
        const o = E.item('chart', 0, 0, ...S.sizes(c), { chart: c })
        assert.ok(E.author.ChartLayers.preview(o).objects > 20)
        const d = E.validate({ name: 'Map', things: [o], w: 900, h: 640 })
        const result = E.author.edit(d, [
          { op: 'releaseChart', ids: [o.id], options: { detail: 'compact' } },
        ])
        assert.ok(result.doc.things.some((v) => v.kind === 'path'))
      }
    }
  }
})
test('Field plots accept different ring winds, multiple bands and binned maps', () => {
  const bands = [
    [0, 0, 1, 0, 0],
    [2, 0, 1, 0, 0],
    [2, 2, 1, 0, 0],
    [0, 2, 1, 0, 0],
    [0, 0, 1, 0, 0],
    [0.5, 0.5, 1, 0, 1],
    [0.5, 1.5, 1, 0, 1],
    [1.5, 1.5, 1, 0, 1],
    [1.5, 0.5, 1, 0, 1],
    [0.5, 0.5, 1, 0, 1],
  ]
  const series = [
    { shape: 'contourBands', points: bands },
    {
      shape: 'isoLines',
      points: [
        [0, 0, 1, 0],
        [2, 2, 1, 0],
      ],
    },
    { shape: 'fieldSites', points: [[1, 1, 1]] },
  ]
  const c = chart('', [], { series, domain: [0, 2] }, { fieldPoints: true, equal: true, meshEdges: false })
  const s = D.svg(c)
  assert.match(s, /ZM/)
  assert.match(s, /<circle/)
  for (const shape of ['hexField', 'rectField']) {
    const c = chart(
      shape,
      [
        [1, 1, 3, 1, 1],
        [2, 1, 2, 1, 1],
      ],
      {},
      { invertX: true, invertY: true, values: true },
    )
    const out = D.svg(c)
    assert.doesNotMatch(out, /NaN|Infinity/)
    assert.ok(new Resvg(out).render().height > 0)
  }
  assert.throws(() => chart('contourBands', bands), /contour/)
  assert.throws(() => chart('contourBands', bands.slice(0, 2), { domain: [0, 2] }), /contour/)
  assert.throws(() => chart('hexField', [[1, 1, 3, -2, 1]]), /bins/)
})
test('Spatial contracts reject bad indices, invalid ranges, missing cells and mixed geometry', () => {
  assert.throws(() => chart('meshXYZ', mesh.slice(0, 3)), /square/)
  assert.throws(() => chart('meshXYZ', [...mesh, mesh[0]]), /coordinates/)
  assert.throws(
    () => chart('columnXYZ', [[1, 0, 5]], { categories: ['X'], rowLabels: ['Y'] }),
    /categories/,
  )
  assert.throws(() => chart('trackXYZ', [[1, 1, 1]]), /two/)
  assert.throws(() => S.styleChange({}, { values: { elevation: 200 } }))
  assert.throws(() => S.styleChange({}, { values: { spaceColor: 'paint' } }))
  const style = S.styleChange(
    {},
    {
      values: {
        elevation: 53,
        azimuth: -18,
        spaceColor: 'series',
        height3d: 1.75,
        spaceWalls: false,
        hideZ: true,
      },
    },
  )
  assert.equal(style.height3d, 1.75)
  assert.equal(style.hideZ, true)
  assert.equal(style.spaceWalls, false)
  assert.equal(style.azimuth, -18)
})

test('Continuous measurement and area keys use independent titles, values and linked labels', () => {
  const raw = [
    [0, 1, 1, -2],
    [1, 2, 2, 0],
    [2, 5, 4, 3],
  ]
  const c = chart(
    'heatBubble',
    raw,
    { rowLabels: ['Area'] },
    {
      heat: 'viridis',
      areaTitle: 'Count',
      rampTitle: 'Gradient',
      annotations: [{ series: 0, point: 0, x: 0, y: 1, content: 'mapped' }],
    },
  )
  const audit = { collect: true }
  const svg = D.svg(c, audit)
  assert.match(svg, /Gradient/)
  assert.match(svg, /Count/)
  assert.match(svg, /#440154/i)
  assert.match(svg, /#fde725/i)
  assert.equal(audit.samples.size, 3)
  assert.match(audit.samples.get(2).extras, /Count 4/)
  assert.match(audit.samples.get(2).extras, /Gradient 3/)
  assert.equal(audit.samples.get(1).mapped, '0')
  assert.equal(audit.samples.get(2).area, '4')
  const hidden = D.svg({ ...c, style: { ...c.style, areaKey: false, colorKey: false } })
  assert.doesNotMatch(hidden, /Count|Gradient/)
  assert.throws(() => chart('heatBubble', [[0, 1, -3, 4]]), /nonnegative/)
  assert.throws(() => D.svg({ ...c, style: { ...c.style, heatMin: 2, heatMax: -1 } }), /limits/)
  const points = chart(
    'colorXYZ',
    raw,
    { rowLabels: ['Height'] },
    { heat: 'viridis', rampTitle: 'Channel' },
  )
  const spatial = D.svg(points)
  assert.match(spatial, /Height/)
  assert.match(spatial, /Channel/)
  assert.match(spatial, /#440154/i)
  assert.match(spatial, /#fde725/i)
  const restored = S.chart(JSON.parse(JSON.stringify(points)))
  assert.deepEqual(restored.plot, points.plot)
  assert.equal(D.svg(restored), spatial)
})
