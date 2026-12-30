import test from 'node:test'
import assert from 'node:assert/strict'
import { Resvg } from '@resvg/resvg-js'
import { service } from '../server/api.mjs'
import { engine as E, ScienceData as S, ScientificDrawing as D } from '../scripts/common.mjs'
const map = (plot = {}, style = {}) =>
  S.chart({
    plot: {
      title: 'Counts',
      x: '',
      y: '',
      categories: ['1', '2', '3'],
      rowLabels: ['A', 'B'],
      series: [
        {
          shape: 'heat',
          points: [
            [0, 0, 1],
            [1, 0, 0],
            [2, 1, -1],
          ],
          name: 'Reading',
        },
      ],
      gridMeta: { scale: 'none', unit: 'Response', plate: true, counts: [1, 3, 4], levels: [] },
      ...plot,
    },
    style,
  })
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
const project = (chart) =>
  E.validate({
    name: 'Position maps',
    w: 800,
    h: 600,
    things: [{ id: 'map', kind: 'chart', x: 80, y: 100, w: 640, h: 400, chart }],
  })
test('Empty wells are distinct from zero and keep their positions after transpose and reversal', () => {
  const c = map()
  const a = {}
  const svg = D.svg(c, a)
  assert.equal(a.map.present, 3)
  assert.equal(a.map.zeros, 1)
  assert.equal(a.map.missing, 3)
  assert.equal(a.map.rows, 2)
  assert.equal(a.map.view, 'plate')
  assert.deepEqual(a.map.domain, [-1, 1])
  assert.match(svg, /A2 · 0 · n = 3/)
  assert.match(svg, /B2 · Missing/)
  assert.equal(new Resvg(svg).render().width, 640)
  const next = map(
    {},
    {
      mapFlipX: true,
      mapFlipY: true,
      mapTranspose: true,
      mapMissing: 'empty',
      heatValues: true,
      mapMarks: 'count',
    },
  )
  const b = {},
    rev = D.svg(next, b)
  assert.equal(b.map.rows, 3)
  assert.equal(b.map.columns, 2)
  assert.doesNotMatch(rev, /B2 · Missing/)
  assert.ok(rev.indexOf('B3 ·') < rev.indexOf('A1 ·'))
  assert.deepEqual(c.plot, next.plot)
})
test('All views render at every legend location with explicit limits, thresholds and label styles', () => {
  for (const mapView of ['plate', 'tiles', 'circles', 'hexagons'])
    for (const mapKey of ['top', 'bottom', 'left', 'right']) {
      const audit = {}
      const c = map(
        {},
        {
          mapView,
          mapKey,
          mapFrame: true,
          mapLabels: 'top',
          mapCorner: 17,
          heat: 'viridis',
          heatValues: true,
          mapMarks: 'address',
          mapBins: 6,
          heatMin: -0.8,
          heatMax: 0.9,
          mapMid: 0.22,
          ratio: 'square',
          mapKeyTicks: 5,
        },
      )
      const svg = D.svg(c, audit)
      assert.doesNotMatch(svg, /NaN|undefined|Infinity/)
      assert.equal(audit.map.clipped, 2)
      assert.ok(new Resvg(svg).render().width > 0)
    }
  assert.throws(() => D.svg(map({}, { mapRamp: 'log' })), /positive/)
  assert.throws(() => D.svg(map({}, { mapMid: 1.9 })), /between/)
  for (const k of ['mapEdgeWidth', 'mapKeyTicks', 'mapBins'])
    assert.throws(() => S.styleChange({}, { values: { [k]: 1000 } }))
  const constant = map({
    series: [
      {
        shape: 'heat',
        name: 'Level',
        points: [
          [0, 1, 1],
          [1, 1, 1],
          [2, 1, 1],
        ],
      },
    ],
  })
  for (const mapRamp of ['log', 'quantile', 'power', 'linear'])
    assert.doesNotMatch(D.svg({ ...constant, style: { mapRamp } }), /NaN|undefined/)
})
test('Categorical maps share editable colors with their key, escape labels and reject undefined levels', () => {
  const plot = {
    gridMeta: { scale: 'none', unit: '', plate: false, counts: [1, 2], levels: ['A & AA', '<B>'] },
    series: [
      {
        name: 'Type',
        shape: 'heat',
        points: [
          [1, 0, 0],
          [2, 1, 1],
        ],
      },
    ],
  }
  const c = map(plot, { heatValues: true, tones: [{ color: '#A853C1' }, { color: '#113355' }] })
  const a = {}
  const svg = D.svg(c, a)
  assert.equal(a.map.zeros, null)
  assert.match(svg, /A &amp; AA/)
  assert.match(svg, /&lt;B&gt;/)
  assert.doesNotMatch(svg, /<B>/)
  assert.ok((svg.match(/#A853C1/g) || []).length >= 2)
  assert.throws(() => map({ ...plot, gridMeta: { ...plot.gridMeta, levels: ['only'] } }), /category/)
  assert.throws(() => map({ ...plot, gridMeta: { ...plot.gridMeta, counts: [1] } }), /count/)
  assert.throws(
    () =>
      map({
        ...plot,
        series: [
          {
            name: 'Type',
            shape: 'heat',
            points: [
              [2, 1, 1],
              [2, 1, 1],
            ],
          },
        ],
      }),
    /one value/,
  )
})
test('Editable layer conversion retains vector plate geometry, outlines and labels', async () => {
  const d = project(
    map({}, { mapView: 'plate', mapFrame: true, mapKey: 'bottom', mapBins: 5, heatValues: true }),
  )
  const next = E.author.edit(d, [{ op: 'releaseChart', ids: ['map'], options: {} }]).doc
  assert.ok(next.things.some((o) => o.kind === 'rect' && o.radius > 0))
  assert.ok(next.things.some((o) => o.kind === 'text' && o.text === 'Missing'))
  const svg = await E.graphics().svg(next)
  assert.doesNotMatch(svg, /undefined|NaN/)
})
test('The MCP guide exposes formatting, inspection pages counts and style edits retain numeric inputs', async () => {
  const api = service(E, memory(), 'http://127.0.0.1:4173')
  const spec = await api.execute('chart_guide', { field: 'mapView' })
  assert.ok(spec.definition.enum.includes('plate'))
  const child = await api.execute('import_figure', { project: project(map()) })
  const r = await api.execute('edit_figure', {
    id: child.id,
    commands: [
      {
        op: 'chartStyle',
        ids: ['map'],
        options: { values: { mapKey: 'left', mapFlipX: true, mapRamp: 'quantile' } },
      },
    ],
  })
  const a = await api.execute('inspect_chart', { id: r.id, object: 'map', series: 0, limit: 2 })
  assert.equal(a.map.missing, 3)
  assert.equal(a.map.colorScale, 'quantile')
  assert.equal(a.map.flipX, true)
  assert.equal(a.positionMap.counts.next, 2)
  assert.deepEqual(a.positionMap.counts.values, [1, 3])
  assert.deepEqual(a.coordinates.values, [
    [0, 0, 1],
    [1, 0, 0],
  ])
})
