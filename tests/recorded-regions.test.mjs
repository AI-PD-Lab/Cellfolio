import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
import { scienceService } from '../scripts/science.mjs'
test('Selection-aware recordings use private geometry, move a copy and replay independently of the original project', async (t) => {
  const sc = scienceService()
  if (!sc) return t.skip('Requires the desktop science worker')
  t.after(() => sc.close())
  const records = new Map()
  const run = service(
    E,
    {
      write(r) {
        records.set(r.id, structuredClone(r))
      },
      read(k) {
        return structuredClone(records.get(k))
      },
    },
    'cellfolio://studio',
    sc,
  ).execute
  const source = {
    image: {
      shape: { x: 400, y: 300 },
      region: { type: 'rect', x: 40, y: 20, w: 60, h: 90, name: 'Reference' },
    },
    source:
      'getSelectionBounds(x,y,w,h); run("Measure"); Roi.translate(w+10,0); Roi.setName("Neighbor"); run("Measure");',
    review: true,
  }
  const plan = await run('image_macro', source)
  const { recipe } = plan
  assert.deepEqual(plan.bindings, ['selection'])
  assert.equal(plan.steps.length, 2)
  const [initial, shifted] = recipe.steps
  assert.deepEqual(initial.roi, source.image.region)
  assert.deepEqual(shifted.roi, { ...source.image.region, x: 110, name: 'Neighbor' })
  const recorded = await run('image_macro', { recipe })
  assert.ok(recorded.complete)
  assert.match(recorded.text, /Roi.setName/)
  assert.deepEqual((await run('image_macro', { source: recorded.text })).recipe, recipe)
  const result = await run('process_image', {
    sources: [{ sample: 'spots' }],
    recipe,
    returnPreview: false,
  })
  assert.deepEqual(
    result.tables[0].rows.map((r) => r[0]),
    ['Reference', 'Neighbor'],
  )
  assert.ok(result.tables[0].rows[0][2] !== result.tables[0].rows[1][2])
  assert.equal(result.tables[0].rows[0][1], result.tables[0].rows[1][1])
  const selected = await run('image_macro', {
    image: { ...source.image, regions: [initial.roi, shifted.roi] },
    source: 'n=roiManager("count");roiManager("Select",n-1);Roi.translate(1,1);run("Measure");',
  })
  assert.deepEqual(selected.recipe.steps[0].roi, { ...shifted.roi, x: 111, y: 21 })
  const bad = await run('image_macro', { ...source, source: 'run("Measure");Roi.translate(1000,0);' })
  assert.match(bad.issue, /Line 1/)
  assert.ok(!bad.recipe)
  assert.equal(records.size, 0)
})
