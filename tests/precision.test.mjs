import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { engine, read } from '../scripts/common.mjs'

const layoutGuides = engine.author.Drafting.guides
const { anchorPosition, copyDiagramStyle, styleKeys, geo } = vm.runInNewContext(
  [
    read('public/geometry.js'),
    read('public/precision.js'),
    ';({anchorPosition,copyDiagramStyle,styleKeys,geo:createGeometry()})',
  ].join('\n'),
  { acts: {}, structuredClone, round: (n) => Math.round(n * 100) / 100 },
)
test('guides preserve columns, gutters and custom positions through save and load', () => {
  const d = engine.validate({
    name: 'Test',
    w: 900,
    h: 600,
    things: [],
    guides: { cols: 2, rows: 1, margin: 50, gutter: 20, x: [15], y: [200] },
  })
  const guides = layoutGuides(d)
  assert.deepEqual([...guides.filter((g) => g.axis === 'x').map((g) => g.pos)], [50, 440, 460, 850, 15])
  assert.deepEqual([...guides.filter((g) => g.axis === 'y').map((g) => g.pos)], [50, 550, 200])
  const b = { x: 12, y: 12, w: 50, h: 50 }
  const targets = guides.map((g) => ({ axis: g.axis, [g.axis]: g.pos, w: 0, h: 0 }))
  assert.equal(geo.guide(b, targets, 'x', 0, 4).diff, 3)
  assert.equal(geo.guide(b, targets, 'y', 0, 4), undefined)
  d.guides.visible = false
  assert.equal(layoutGuides(d).length, 0)
  for (const guides of [{ rows: 0 }, { cols: 200 }, { x: [Infinity] }, { y: [-2] }, { gutter: -2 }])
    assert.throws(() => engine.guideData(guides))
})
test('reference points use rotated local coordinates', () => {
  const box = { x: 20, y: 80, w: 100, h: 40, rot: 90 }
  assert.deepEqual([...anchorPosition(box, 4)], [70, 100])
  assert.deepEqual([...anchorPosition(box, 0)], [90, 50])
  assert.deepEqual([...anchorPosition(box, 8)], [50, 150])
  assert.deepEqual([...anchorPosition(box, -1)], [20, 80])
})
test('style transfer preserves plotted data and individual strand lengths', () => {
  const doc = engine.validate(JSON.parse(read('examples/figure-assembly.cellfolio')))
  const [a, b] = doc.things.filter((o) => o.chart),
    [first, second] = doc.things.filter((o) => o.duplex)
  a.chart.palette = 'violet'
  const before = structuredClone(b.chart)
  copyDiagramStyle(b, a)
  assert.equal(b.chart.palette, 'violet')
  assert.deepEqual(b.chart.rows, before.rows)
  assert.equal(b.chart.type, 'box')
  first.duplex.first = '#eeeeee'
  copyDiagramStyle(second, first)
  assert.equal(second.duplex.first, '#eeeeee')
  assert.deepEqual(second.duplex.ends, [0, 3, 2, 0])
  assert.notEqual(first.duplex.bases, second.duplex.bases)
  second.tag = 4
  const saved = engine.validate(doc).things.find((o) => o.id === second.id)
  assert.equal(styleKeys(saved).tag, 4)
  assert.equal(styleKeys(saved).brush, 'letters')
})
