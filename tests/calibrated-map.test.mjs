import test from 'node:test'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { Resvg } from '@resvg/resvg-js'
import { engine as E, ScienceData as S, ScientificDrawing as D } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
import { scienceService } from '../scripts/science.mjs'
const data = new Float32Array([0, 5, 10, NaN, 0, 10])
const raster = { width: 3, height: 2, ramp: 'mono', values: Buffer.from(data.buffer).toString('base64') }
const p = {
  title: 'Motion',
  x: 'Distance (µm)',
  y: 'Time (s)',
  invertY: true,
  domain: [0, 10],
  bounds: [-1, 5, 0, 6],
  series: [
    {
      name: 'Intensity',
      shape: 'raster',
      points: [
        [-1, 0],
        [5, 6],
      ],
    },
  ],
  raster,
}
const doc = (chart) =>
  E.validate({
    name: 'Map',
    w: 740,
    h: 520,
    things: [{ id: 'one', kind: 'chart', x: 10, y: 15, w: 720, h: 480, chart }],
  })
test('Field values remain under the same linear axes when flipped or transposed', () => {
  for (const horizontal of [false, true])
    for (const invertY of [true, false])
      for (const invertX of [true, false]) {
        const audit = {}
        const chart = S.chart({ plot: p, style: { horizontal, invertY, invertX, scanPixels: true } })
        const svg = D.svg(chart, audit)
        const img = new Resvg(svg).render()
        const read = (x, y) => {
          const [L, T, R, B] = audit.axes.frame
          const u = invertX ? 1 - x : x,
            v = invertY ? 1 - y : y
          const a = L + (R - L) * (horizontal ? v : u),
            b = T + (B - T) * (horizontal ? u : 1 - v)
          const i = 4 * (Math.floor(b) * img.width + Math.floor(a))
          return Array.from(img.pixels.subarray(i, i + 3))
        }
        const black = read(1 / 6, 1 / 4),
          middle = read(0.5, 1 / 4),
          white = read(5 / 6, 1 / 4),
          below = read(0.5, 0.75)
        assert.ok(
          black[0] < 16 && middle[0] > 106 && middle[0] < 157 && white[0] > 235 && below[0] < 16,
          JSON.stringify({ black, middle, white, below, horizontal, invertY, invertX }),
        )
      }
})
test('Maps render with custom color limits, trace styles and missing values and export offline', async () => {
  const input = {
    ...p,
    series: [
      ...p.series,
      {
        name: 'Track A',
        shape: 'line',
        points: [
          [0, 1.5],
          [4, 4.5],
        ],
      },
    ],
  }
  const chart = S.chart({
    plot: input,
    style: { heat: 'ember', heatMax: 12, heatMin: 1, reverseRamp: true, tones: [{}, { color: '#2244AA' }] },
  })
  const d = doc(chart)
  const svg = await E.graphics().svg(d)
  assert.match(svg, /data:image\/png;base64,iVBOR/)
  assert.match(svg, /#2244aa/i)
  const png = new Resvg(svg).render()
  assert.equal(png.width, d.w)
  const saved = E.validate(JSON.parse(JSON.stringify(d)))
  assert.deepEqual(saved.things[0].chart.plot.raster, raster)
  for (const format of ['pdf', 'pptx']) {
    const out = await E.press().publish(saved, { format, editableCharts: format === 'pptx' })
    assert.ok(out.data.length > 1000)
  }
  const edit = E.author.edit(d, [
    {
      op: 'chartStyle',
      ids: ['one'],
      options: { values: { heat: 'viridis', scanPixels: true, scanOutline: false } },
    },
  ])
  assert.equal(edit.doc.things[0].chart.style.heat, 'viridis')
  assert.deepEqual(edit.doc.things[0].chart.plot.raster.values, raster.values)
})
test('Mismatched dimensions, invalid coordinates and nonlinear mapping cannot misplace a trace', () => {
  for (const m of [
    { values: 'data:text/html;base64,' + raster.values },
    { width: 4 },
    { height: 1 },
    { ramp: 'bad' },
    { values: raster.values.slice(2) + '==' },
  ])
    assert.throws(() => S.chart({ plot: { ...p, raster: { ...raster, ...m } } }))
  for (const v of [
    { series: [] },
    { bounds: [0, 5, 0, 6] },
    { raster: null },
    { domain: [1, 0] },
    { facets: {} },
  ])
    assert.throws(() => S.chart({ plot: { ...p, ...v } }))
  for (const style of [
    { yScale: 'log' },
    { secondAxis: 'series' },
    { axisBreaks: [{ axis: 'x', from: 1, to: 2 }] },
  ])
    assert.throws(() => D.svg(S.chart({ plot: p, style })))
})
test('MCP places a linked intensity plot and refreshes the source without losing map style', async (t) => {
  const sc = scienceService()
  if (!sc) return t.skip('Requires the packaged science runtime.')
  t.after(() => sc.close())
  const store = new Map()
  const svc = service(
    E,
    {
      write: async (r) => store.set(r.id, structuredClone(r)),
      read: async (k) => structuredClone(store.get(k)),
    },
    'http://127.0.0.1:4173',
    sc,
  )
  const src = {
    sources: [{ sample: 'motion' }],
    recipe: {
      steps: [
        {
          op: 'scan.kinetics',
          roi: { type: 'line', x1: 14, y1: 69, x2: 124, y2: 81 },
          params: {
            first: 1,
            last: 20,
            view: 'Kymograph',
            width: 5,
            ramp: 'Ember',
            traces: [
              {
                name: 'peak',
                mode: 'Bright',
                anchors: [
                  [0, 0.1],
                  [19, 0.9],
                ],
              },
            ],
          },
        },
      ],
    },
  }
  const { id, object, outputs } = await svc.execute('edit_image', { ...src, profiles: [0] })
  const layer = outputs[0].object
  const original = store.get(id).doc.things.find((o) => o.id === layer)
  assert.equal(original.chart.plot.series[1].points.length, 20)
  assert.equal(original.chart.plot.raster.ramp, 'ember')
  assert.equal(original.chart.imageResult.image, object)
  const styled = await svc.execute('edit_figure', {
    id,
    commands: [
      { op: 'chartStyle', ids: [layer], options: { values: { heat: 'magma', scanPixels: true } } },
    ],
  })
  src.recipe.steps[0].params.width = 9
  const next = await svc.execute('edit_image', { id: styled.id, object, recipe: src.recipe })
  const changed = store.get(next.id).doc.things.find((o) => o.id === layer).chart
  assert.equal(changed.style.heat, 'magma')
  assert.notEqual(changed.plot.raster.values, original.chart.plot.raster.values)
})

test('The motion example remeasures the selected scan and its live caption independently', async (t) => {
  const sc = scienceService()
  if (!sc) return t.skip('Requires the packaged science runtime.')
  t.after(() => sc.close())
  const store = new Map()
  const svc = service(
    E,
    {
      write: async (r) => store.set(r.id, structuredClone(r)),
      read: async (k) => structuredClone(store.get(k)),
    },
    'http://127.0.0.1:4173',
    sc,
  )
  const project = JSON.parse(
    await readFile(new URL('../examples/motion-along-a-path.cellfolio', import.meta.url), 'utf8'),
  )
  const { id } = await svc.execute('import_figure', { project })
  const d = store.get(id).doc
  const labels = (doc) => doc.things.filter((x) => x.field).map((v) => v.text)
  const values = (doc) =>
    doc.things.filter((o) => o.kind === 'chart').map((o) => o.chart.plot.raster.values)
  assert.deepEqual(labels(d), ['Net velocity   2.05 µm/s', 'Net velocity   -1.23 µm/s'])
  assert.equal(d.sheets.length, 4)
  const img = d.things.find((o) => o.imageLab)
  const recipe = structuredClone(img.imageLab.recipe)
  recipe.steps[0].params.traces[0].anchors[0][1] = 0.1
  recipe.steps[0].params.width = 3
  const result = await svc.execute('edit_image', { id, object: img.id, recipe })
  const next = store.get(result.id).doc
  assert.notEqual(values(next)[0], values(d)[0])
  assert.equal(values(next)[1], values(d)[1])
  assert.equal(labels(next)[1], labels(d)[1])
  assert.notEqual(labels(next)[0], labels(d)[0])
  assert.deepEqual(next.sheets[2].rows, d.sheets[2].rows)
  assert.deepEqual(next.sheets[3].rows, d.sheets[3].rows)
  assert.notDeepEqual(next.sheets[0].rows, d.sheets[0].rows)
  assert.deepEqual(
    next.sheets.map((o) => o.name),
    d.sheets.map((o) => o.name),
  )
})
