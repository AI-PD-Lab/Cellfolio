import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { catalog, engine, library, read } from '../scripts/common.mjs'
import connector from '../desktop/live.cjs'
const byId = Object.fromEntries(catalog.map((o) => [o.id, o]))
const { art, chartDrawing, exportSvg } = vm.runInNewContext(
  ['public/data.js', 'public/art.js', 'public/ml-art.js', 'public/render.js'].map(read).join('\n') +
    '\n;({art,chartDrawing,exportSvg})',
  { byId },
)
const models = engine.templates.filter((t) => t.ml)
test('ML illustrations are unique, searchable and defined offline', () => {
  const ml = catalog.filter((o) => o.mlTopic)
  assert.equal(ml.length, 315)
  assert.equal(new Set(ml.map((o) => art[o.id])).size, ml.length)
  assert.equal(library.filter((o) => o.category === 'Machine learning').length, 342)
  assert.equal(engine.search('multi-head attention')[0].id, 'ml_heads')
  for (const o of ml) {
    const svg = decodeURIComponent(art[o.id])
    assert.match(svg, /<svg /)
    assert.doesNotMatch(svg, /NaN|undefined|<script|Infinity/)
  }
})
test('all ML templates round-trip and export to SVG', () => {
  assert.equal(models.length, 16)
  for (const t of models) {
    const doc = engine.validate(JSON.parse(JSON.stringify(engine.fromTemplate(t.id))))
    assert.ok(doc.things.length >= 4)
    const svg = exportSvg(doc)
    assert.match(svg, /<svg /)
    assert.doesNotMatch(svg, /NaN|undefined|Infinity/, t.id)
  }
})
test('network edges point to editable endpoints', () => {
  const d = engine.validate(engine.neuralDiagram([5, 8, 6, 2]))
  const ids = new Set(d.things.filter((o) => o.kind === 'ellipse').map((o) => o.id))
  const lines = d.things.filter((o) => o.kind === 'line')
  assert.equal(ids.size, 21)
  assert.equal(lines.length, 100)
  for (const o of lines) assert.ok(ids.has(o.from) && ids.has(o.to))
  assert.throws(() => engine.neuralDiagram([4, 13]))
  assert.throws(() => engine.neuralDiagram([2, 0, 1]))
  assert.throws(() => engine.neuralDiagram([4]))
})
test('block stacks keep their label and dimensions as grouped text', () => {
  const things = engine.moduleParts('Encoder', '256 × 64', 1, 4, 230, 92, 350, 240)
  const d = engine.validate({ name: 'Unit', w: 720, h: 480, things })
  assert.equal(d.things.length, 6)
  assert.equal(new Set(d.things.map((o) => o.group)).size, 1)
  assert.equal(d.things.at(-1).text, '256 × 64')
})
const chart = {
  type: 'line',
  palette: 'ocean',
  title: '<script>',
  y: 'loss',
  headers: ['step', 'validation'],
  rows: [
    [1, 3],
    [2, 3],
    [5, 3],
  ],
}
test('numeric chart axes handle uneven spacing, flat data and untrusted labels', () => {
  const data = engine.chartData(chart)
  const svg = chartDrawing(data)
  assert.match(svg, /&lt;script&gt;/)
  assert.doesNotMatch(svg, /NaN|Infinity|<script>/)
  assert.match(svg, /cx="215"/)
  data.rows[0][1] = 2
  assert.equal(chart.rows[0][1], 3)
  const metrics = engine.validate(engine.fromTemplate('model-metrics'))
  assert.deepEqual(metrics.things.map((o) => o.chart.type).sort(), ['bar', 'line', 'matrix', 'scatter'])
})
test('chart validation rejects malformed or unsafe ranges', () => {
  for (const rows of [
    [
      ['a', 1],
      [1, 2],
    ],
    [
      [0, 2],
      [0, NaN],
    ],
    [
      [1, 1],
      [2, 1 + Number.EPSILON],
    ],
    [[1], [2]],
    Array(501).fill([0, 2]),
  ]) {
    assert.throws(() => engine.chartData({ ...chart, rows }))
  }
  assert.throws(() => engine.chartData({ ...chart, type: 'matrix', rows: Array(13).fill(['a', 1]) }))
})
test('local app imports reject web origins and arbitrary actions', async () => {
  for (const headers of [{}, { origin: 'https://example.com', 'x-cellfolio-import': '1' }]) {
    const res = await connector.live(
      new Request('cellfolio://studio/api/live', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: '{}',
      }),
    )
    assert.equal(res.status, 403)
  }
  await assert.rejects(connector.importLive({ app: 'pymol', action: 'run' }), /Unknown import/)
  await assert.rejects(connector.importLive({ app: 'other', action: 'list' }), /Unknown import/)
})

test('Paper uses crisp opaque blocks and removes the background behind workflow steps', () => {
  const blocks = engine.fromTemplate('unet').things.filter((o) => o.kind === 'rect')
  assert.ok(blocks.length > 1)
  assert.ok(blocks.every((o) => o.opacity === 1 && o.color === '#ffffff' && o.stroke && o.radius === 0))
  const steps = engine.fromTemplate('transformer').things.filter((o) => o.kind === 'rect')
  assert.ok(steps.length > 1)
  assert.ok(steps.every((o) => o.mlPanel && o.noFill && !o.stroke))
  for (const t of models) {
    assert.ok(engine.fromTemplate(t.id).things.every((o) => o.opacity === 1))
  }
})
test('restyling can restore a frameless stack and survives project validation', () => {
  const doc = engine.validate(engine.fromTemplate('unet', undefined, { mode: 'bare' }))
  const rects = doc.things.filter((o) => o.kind === 'rect')
  assert.ok(rects.every((o) => o.noFill && !o.stroke))
  for (const o of rects) engine.styleBlock(o, { mode: 'solid', weight: 1.5, radius: 6 })
  const saved = engine.validate(doc).things.filter((o) => o.kind === 'rect')
  assert.ok(
    saved.every((o) => o.stroke && o.radius === 6 && o.weight === 1.5 && !o.noFill && o.opacity === 1),
  )
  assert.equal(new Set(saved.map((o) => o.color)).size, 3)
  const old = { kind: 'rect', group: 'g', color: '#eaf8f6', radius: 21, w: 210, h: 312 }
  engine.styleBlock(old, { mode: 'solid' })
  assert.equal(old.mlPanel, true)
  engine.styleBlock(old, { mode: 'paper' })
  assert.equal(old.noFill, true)
  assert.equal(engine.styleOptions({ mode: 'other', radius: 1e6, weight: -2 }).mode, 'paper')
})
test('raster previews preserve embedded operator symbols and recolor individual lettering', async () => {
  const d = engine.validate({
    name: 'Symbols',
    w: 480,
    h: 400,
    things: ['ml_softmax', 'ml_tokens', 'ml_tokenizer'].map((key, i) => ({
      id: 'symbol' + i,
      kind: 'icon',
      key,
      x: i * 112,
      y: 20,
      w: 112,
      h: 100,
      opacity: 1,
      rot: 0,
      ...(i === 0 ? { inkMap: { '#538BDD': '#CE1932' } } : {}),
    })),
  })
  const before = JSON.stringify(d)
  const { pixels, width } = await engine.graphics().pixels(d, 480, true)
  const count = (l, t, r, b, check) => {
    let n = 0
    for (let y = t; y < b; y++)
      for (let x = l; x < r; x++) {
        const i = 4 * (width * y + x)
        if (pixels[i + 3] && check(pixels[i], pixels[i + 1], pixels[i + 2])) n++
      }
    return n
  }
  assert.ok(count(28, 56, 84, 82, (r, g, b) => r > 150 && g < 94 && b < 124) > 55, 'operator text')
  assert.ok(count(124, 64, 211, 77, (r, g, b) => r < 110 && g < 130 && b < 175) > 12, 'token numbers')
  assert.ok(count(246, 39, 314, 57, (r, g, b) => r < 110 && g < 130 && b < 175) > 23, 'sequence label')
  assert.equal(JSON.stringify(d), before)
})
