import test from 'node:test'
import assert from 'node:assert/strict'
import { service } from '../server/api.mjs'
import { engine as E } from '../scripts/common.mjs'
const A = E.author,
  M = A.VectorFlood,
  P = A.PathStudio
const rect = (id, x = 80, y = 80, w = 200, h = 200, kind = 'rect') => ({
  id,
  x,
  y,
  w,
  h,
  kind,
  noFill: true,
  stroke: '#374358',
  weight: 3,
  color: '#5773ca',
  radius: 0,
  rot: 0,
  opacity: 1,
})
const circle = (id, x = 180, y = 180, r = 100) => rect(id, x - r, y - r, 2 * r, 2 * r, 'ellipse')
const line = (id, x1, y1, x2, y2) => ({
  ...rect(id, Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1), 'line'),
  rx: x1 > x2,
  ry: y1 > y2,
  color: '#263452',
})
const path = (id, d) => ({ ...rect(id, 0, 0, 1, 1, 'path'), matrix: [1, 0, 0, 1, 0, 0], d })
const box = rect('a'),
  oval = circle('b'),
  vertical = line('c', 180, 60, 180, 300),
  horizontal = line('d', 40, 180, 320, 180)
const doc = (...things) => E.validate({ name: 'Flood', w: 740, h: 500, things })
const regions = (items, a) => M.inspect(items, a).regions
const fill = (t, options) => A.edit(t, [{ op: 'flood', ids: t.things.map((o) => o.id), options }])
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
function near(x, y, eps = 1e-4) {
  assert.ok(Math.abs(x - y) < eps, x + ' vs ' + y)
}
test('Open lines, self-crossings, open ends, retraced strokes and duplicate contours make deterministic faces', () => {
  const lines = [
    line('a', 50, 80, 330, 80),
    line('b', 50, 280, 330, 280),
    vertical,
    line('e', 80, 0, 80, 380),
  ]
  const open = regions(lines)
  assert.equal(open.length, 1)
  near(open[0].area, 20000)
  assert.deepEqual(new Set(open[0].sources), new Set(['a', 'b', 'c', 'e']))
  const crossed = regions([path('o', 'M80 80L280 280L80 280L280 80Z')])
  assert.deepEqual(
    crossed.map((o) => Math.round(o.area)),
    [10000, 10000],
  )
  const repeated = regions([
    box,
    { ...box, id: 'copy' },
    line('e', 80, 80, 180, 80),
    line('f', 120, 180, 200, 140),
  ])
  assert.equal(repeated.length, 1)
  near(repeated[0].area, 40000)
  const touch = regions([oval, circle('a', 380)])
  assert.equal(touch.length, 2)
  assert.ok(touch.every((o) => !o.neighbors.length))
  assert.deepEqual(regions([vertical, horizontal]), [])
})
test('Nearest-edge gap closure is optional and leaves the original paths unchanged', () => {
  const items = [box, line('b', 160, 83, 160, 277)]
  const t = doc(...items)
  assert.equal(regions(items, { gap: 2.99 }).length, 1)
  const result = M.inspect(items, { gap: 3 })
  assert.equal(result.links.length, 2)
  assert.deepEqual(
    result.regions.map((o) => Math.round(o.area)),
    [16000, 24000],
  )
  const r = fill(t, { gap: 3, under: true, regions: [0, 1], color: '#CC3322' })
  assert.deepEqual(r.doc.things.slice(-2), t.things)
  assert.equal(r.selection.length, 1)
  const contour = P.from(r.doc.things[0])
  near(contour.area, 40000)
  assert.equal(M.inspect(items, { minArea: 18000, gap: 3 }).total, 1)
})
test('Three nested loops preserve holes, interior samples and symmetric edge neighbors', () => {
  const items = [box, circle('b', 180, 180, 55), circle('c', 180, 180, 15)]
  const result = M.solve(items)
  assert.deepEqual(
    result.regions.map((o) => o.holes),
    [1, 1, 0],
  )
  assert.deepEqual(
    result.regions.map((o) => o.neighbors),
    [[1], [0, 2], [1]],
  )
  for (const r of result.regions) {
    assert.equal(M.at(result, r.point), r.index)
    assert.ok(r.path.getNearestPoint(r.point).getDistance(r.point) > 0.01)
  }
  near(M.combined(result, [0, 1, 2]).area, 40000)
  const outer = M.combined(result, [0, 2])
  assert.ok(outer.contains([180, 180]))
  assert.ok(!outer.contains([180, 150]))
  assert.ok(outer.contains([80.2, 110]))
  const r = fill(doc(...items), {
    points: [
      [100, 100],
      [180, 180],
    ],
    color: '#228833',
  })
  assert.equal(r.selection.length, 1)
  assert.equal(r.doc.things.at(-1).evenOdd, true)
})
test('Curved arcs are retained, merged boundaries lose shared seams and independent fills keep their own coordinates', async () => {
  const items = [oval, vertical, horizontal]
  const t = doc(...items)
  const r = M.solve(items)
  assert.equal(r.regions.length, 4)
  assert.ok(r.regions.every((v) => /[cC]/.test(v.d)))
  const layers = [
    {
      type: 'linear',
      color: '#223366',
      stops: [
        [0, '#22cc88'],
        [1, '#44aaff'],
      ],
    },
    { type: 'hatch', color: '#333333', opacity: 0.6 },
  ]
  const joined = fill(t, { layers, regions: [0, 1] })
  const v = joined.doc.things.at(-1)
  assert.equal(v.appearance.paints[1].opacity, 0.6)
  near(v.w, 200)
  near(v.h, 100)
  near(P.from(v).area, P.from(oval).area / 2)
  const separate = fill(t, { layers, regions: [0, 1], merge: false, group: true })
  assert.equal(separate.selection.length, 2)
  const [a, b] = separate.doc.things.slice(-2)
  assert.ok(a.group && a.group === b.group)
  near(a.w, 100)
  const svg = await E.graphics().svg(separate.doc)
  assert.match(svg, /linearGradient/)
  assert.match(svg, /pattern/)
})
test('Automatic coloring favors distinct neighbors and is reproducible with a palette', () => {
  const r = M.solve([box, vertical, horizontal])
  const colors = ['#c98421', '#4da6b6']
  const plan = M.automatic(r, colors)
  assert.deepEqual(plan, M.automatic(r, colors))
  assert.equal(plan.length, 2)
  const color = (id) => plan.find((p) => p.regions.includes(id)).color
  for (const x of r.regions) for (const y of x.neighbors) assert.notEqual(color(x.index), color(y))
  const painted = fill(doc(box, vertical, horizontal), { colors })
  assert.equal(painted.selection.length, 2)
})
test('Tiles snapshot a source by ID for use after deletion', async () => {
  const t = doc(box, vertical)
  t.things.push({ id: 'asset', x: 0, y: 0, w: 40, h: 40, rot: 0, kind: 'icon', key: 'bio_lymphocyte' })
  const result = A.edit(t, [
    {
      op: 'flood',
      ids: ['a', 'c'],
      options: { regions: [0], fill: { from: 'asset', tileSize: [42, 42] } },
    },
    { op: 'delete', ids: ['asset'] },
  ])
  const tile = result.doc.things.at(-1).appearance.paints[0]
  assert.equal(tile.source.key, 'bio_lymphocyte')
  assert.equal(tile.type, 'tile')
  const svg = await E.graphics().svg(result.doc)
  assert.match(svg, /pattern/)
})
test('Malformed configurations and doubly assigned regions never change the document', () => {
  const t = doc(box, vertical),
    prior = structuredClone(t)
  for (const opts of [
    { gap: 101, regions: [0] },
    { regions: [3] },
    { regions: [0], color: '#zzbbcc' },
    { points: [[20, 10]] },
    { points: [[NaN, 10]] },
    { paints: [{ regions: [0] }, { regions: [0] }] },
    { regions: [1], layers: [] },
    { regions: [1], fill: { type: 'tile', from: 'no' } },
  ])
    assert.throws(() => fill(t, opts))
  assert.throws(() => fill(doc(vertical, horizontal), { points: [[180, 180]] }))
  assert.deepEqual(prior, t)
})
test('Complex drawings tile a bounding rectangle with true interior points and exact shared-edge cancellation', () => {
  for (let test = 1; test <= 18; test++) {
    let seed = test * 12447
    const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
    const list = [
      rect('bound', 0, 0, 500, 500),
      ...Array.from({ length: 6 }, (_, i) =>
        circle('a' + i, 120 + rnd() * 260, 120 + rnd() * 260, 12 + rnd() * 104),
      ),
      ...Array.from({ length: 4 }, (_, i) => line('l' + i, 0, rnd() * 500, 500, rnd() * 500)),
    ]
    const result = M.solve(list, { minArea: 0 })
    near(
      result.regions.reduce((a, b) => a + b.area, 0),
      250000,
      0.005,
    )
    for (const r of result.regions) assert.equal(M.at(result, r.point), r.index)
    const merged = M.combined(
      result,
      result.regions.map((r) => r.index),
    )
    near(merged.area, 250000, 0.005)
  }
})
test('MCP returns clickable regions and creates a non-destructive child revision with patterned fills', async () => {
  const api = service(E, memory(), 'http://127.0.0.1:4173')
  const spec = await api.execute('editor_guide', { command: 'flood' })
  assert.ok(JSON.stringify(spec).includes('inspect_regions'))
  const p = await api.execute('import_figure', { project: doc(oval, vertical, horizontal) })
  const ids = ['b', 'c', 'd']
  const info = await api.execute('inspect_regions', { id: p.id, ids, limit: 2, paths: true })
  assert.equal(info.total, 4)
  assert.equal(info.nextOffset, 2)
  assert.ok(info.regions[0].d)
  const result = await api.execute('edit_figure', {
    id: p.id,
    commands: [
      {
        op: 'flood',
        ids,
        options: {
          paints: [
            { points: [info.regions[0].point], color: '#228844' },
            { regions: [3], fill: { type: 'dots', color: '#335599' } },
          ],
        },
      },
    ],
  })
  assert.ok(result.id && result.id !== p.id)
  const other = await api.execute('inspect_regions', { id: result.id, ids, limit: 2, offset: 2 })
  assert.equal(other.regions[0].index, 2)
  assert.equal(other.regions[0].d, undefined)
})
