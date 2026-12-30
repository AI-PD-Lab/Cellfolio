import test from 'node:test'
import assert from 'node:assert/strict'
import { engine, read } from '../scripts/common.mjs'
import { scienceService } from '../scripts/science.mjs'
import { service } from '../server/api.mjs'

const project = () => engine.validate(JSON.parse(read('examples/cell-pair.cellfolio')))
const trace = (d) => d.things.find((o) => o.id === 'trace').chart.plot.series.map((o) => o.points)
test('The cell-pair example is an editable figure with a measured series for each region', async () => {
  const d = project()
  const sheet = d.sheets[0]
  assert.ok(sheet.example)
  assert.equal(sheet.imageResult.image, 'stack')
  const regions = d.things.find((o) => o.id === 'stack').imageLab.recipe.rois
  assert.equal(regions.length, 2)
  const points = trace(d)
  for (const [i, region] of regions.entries()) {
    assert.equal(points[i].length, 26)
    assert.deepEqual(
      points[i],
      sheet.rows.filter((r) => r[0] === region.name).map((r) => [r[7], r[2]]),
    )
  }
  const svg = await engine.graphics().svg(d)
  assert.ok(svg.includes('Simulated data') && svg.includes('data:image/png;base64,'))
  // The SVG credits name the source, without carrying the original stack.
  const source = d.things.find((o) => o.id === 'stack').imageLab.sources[0]
  assert.ok(svg.includes(source.name))
  assert.ok(!svg.includes(source.bytes.slice(0, 256)))
})
test('Changing the first measurement in the example refreshes exactly one trace', async (t) => {
  const sc = scienceService()
  if (!sc) return t.skip('Requires the local science runtime')
  t.after(() => sc.close())
  const d = project()
  const mem = new Map()
  const api = service(
    engine,
    {
      write: async (r) => mem.set(r.id, structuredClone(r)),
      read: async (k) => structuredClone(mem.get(k)),
    },
    'http://127.0.0.1:4173',
    sc,
  )
  const img = d.things.find((o) => o.id === 'stack')
  const recipe = structuredClone(img.imageLab.recipe)
  recipe.steps[0].roi.w = 35
  recipe.steps[0].roi.h = 35
  recipe.rois[0] = recipe.steps[0].roi
  const f = await api.save(d, 'test')
  const next = await api.execute('edit_image', { id: f.id, object: img.id, recipe })
  const g = mem.get(next.id).doc
  assert.equal(g.sheets[0].revision, d.sheets[0].revision + 1)
  assert.notDeepEqual(trace(d)[0], trace(g)[0])
  assert.deepEqual(trace(d)[1], trace(g)[1])
  assert.deepEqual(trace(d), trace(mem.get(f.id).doc))
})
