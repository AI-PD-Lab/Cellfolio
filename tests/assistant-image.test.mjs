import test from 'node:test'
import assert from 'node:assert/strict'
import { service } from '../server/api.mjs'
import { engine as E } from '../scripts/common.mjs'
import { scienceService } from '../scripts/science.mjs'

const AI = E.author.AssistantImage
function fixture(t) {
  const sc = scienceService()
  if (!sc) return t.skip('Requires the science worker')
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
  return { run, records, sc }
}

test('Image prompts recognize settings explicitly and distinguish native tools sharing a display name', async (t) => {
  const session = fixture(t)
  if (!session) return
  const { run, records } = session
  for (const [question, id, values] of [
    ['Gaussian blur with sigma 1.8', 'image:filters.gaussian', { sigma: 1.8 }],
    ['Apply a Gaussian blur to my image with sigma 1.5', 'image:filters.gaussian', { sigma: 1.5 }],
    ['3D Gaussian blur with sigma XY 2 sigma Z 1', 'image:filters.gaussian3d', { sigma_xy: 2, sigma_z: 1 }],
    ['Median filter with radius 3 px', 'image:filters.median', { radius: 3 }],
    [
      'Analyze particles with minimum size 20 and maximum area 140',
      'image:analyze.particles',
      { min_size: 20, max_size: 140 },
    ],
    ['Count bright spots with auto-threshold', 'image:analyze.particles', { auto_threshold: true }],
    ['image:analyze.particles min size 8', 'image:analyze.particles', { min_size: 8 }],
    ['Set brightness to -10', 'effect:light', { brightness: -10 }],
    ['Increase contrast by 14', 'effect:light', { brightness: 0, contrast: 14 }],
    ['Apply an Otsu threshold', 'image:threshold.compute', { method: 'Otsu' }],
    ['Image histogram with 20 bins', 'image:analyze.histogram', { bins: 20 }],
    ['Plot a histogram of my image with 23 bins', 'image:analyze.histogram', { bins: 23 }],
  ]) {
    const r = await run('assist_figure', { question, imageSample: true, preview: true })
    assert.equal(r.image.tool, id, question)
    assert.equal(r.image.simulated, true)
    assert.deepEqual(r.tools.at(-1).inputs.options, values, question)
    assert.equal(r.tools.at(-1).edit.arguments.dryRun, true)
    assert.match(r.preview, /^data:image\/png/)
    const { sources, recipe } = r.tools.at(-1).edit.arguments
    const exact = await run('process_image', { sources, recipe, maxSide: 960 })
    assert.ok(exact.preview === r.preview, question)
    if (values.min_size === 20) assert.equal(r.image.table.rows, 25)
    if (values.bins) assert.equal(r.image.table.rows, values.bins)
  }
  assert.equal(records.size, 0)
})
test('Recipes preserve source settings and keep simulated preparation off selected images', async (t) => {
  const session = fixture(t)
  if (!session) return
  const { run, records, sc } = session
  const { id, object } = await run('edit_image', {
    name: 'Source',
    sources: [{ sample: 'spots' }],
    recipe: {
      steps: [],
      position: { z: 0 },
      layers: [{ kind: 'adjust', effect: 'light', params: { contrast: 2 } }],
    },
  })
  const saved = JSON.stringify(records.get(id))
  const ask = (question, options = {}) =>
    run('assist_figure', { id, ids: [object], question, preview: true, ...options })
  const first = await ask('Count bright spots with auto-threshold')
  const call = first.tools[0].edit
  assert.deepEqual(call.arguments.append, [{ op: 'analyze.particles', params: { auto_threshold: true } }])
  assert.equal(call.arguments.sources, undefined)
  assert.equal(call.arguments.copy, true)
  const second = await ask('Gaussian blur', { imageOptions: { sigma: 2.4 }, imageScope: 'plane' })
  assert.equal(second.tools[0].inputs.scope, 'plane')
  assert.equal(second.tools[0].edit.arguments.append[0].params.sigma, 2.4)
  const third = await ask('Set brightness to -7')
  assert.equal(third.tools[0].edit.arguments.layers.length, 2)
  assert.deepEqual(third.tools[0].edit.arguments.layers[0].params, { contrast: 2 })
  assert.equal(records.size, 1)
  for (const entry of [first, second, third]) {
    const call = entry.tools[0].edit
    const staged = await run(call.name, { ...call.arguments, preview: true })
    assert.equal(staged.dryRun, true)
    const copy = await run(call.name, { ...call.arguments, dryRun: false })
    assert.equal(copy.count, 2)
    assert.notEqual(copy.object, object)
    const actual = await run('read_image', { id: copy.id, object: copy.object, maxSide: 960 })
    assert.ok(entry.preview === actual.preview)
  }
  assert.equal(JSON.stringify(records.get(id)), saved)
  await assert.rejects(ask('Gaussian blur with sigma 1', { imageOptions: { sigma: 4 } }), /disagree/)
  await assert.rejects(ask('Gaussian blur', { imageOptions: { sigma: -1 } }), /at least/)
  await assert.rejects(ask('Gaussian blur', { imageOptions: { unknown: 4 } }), /Image Lab/)
  await assert.rejects(ask('Gaussian blur', { imageSample: true }), /either/)
  await assert.rejects(ask('Gaussian blur', { imageScope: 'selection' }))
  assert.equal((await ask('Gaussian blur', { ids: [] })).preview, undefined)
  const tool = AI.info(await sc.run('image_catalog'), 'image:edit.invert')
  const input = {
    sources: [{ sample: 'spots' }],
    recipe: {
      steps: [],
      roi: { type: 'rect', x: 10, y: 15, w: 40, h: 60 },
      position: { z: 0 },
      overlays: false,
    },
  }
  const intent = AI.assemble(tool, input, { scope: 'plane' })
  assert.deepEqual(structuredClone(intent.input.recipe.steps[0].roi), input.recipe.roi)
  assert.equal(intent.input.recipe.roi, undefined)
  assert.equal(input.recipe.steps.length, 0)
  assert.equal(intent.input.recipe.overlays, false)
  assert.throws(() => AI.assemble(tool, input, { worked: true }), /belongs/)
})

test('The project assistant offers an explicit measurement boundary for pixel filters', async (t) => {
  const session = fixture(t)
  if (!session) return
  const { run, records } = session
  const initial = await run('edit_image', {
    name: 'Histogram',
    sources: [{ sample: 'spots' }],
    recipe: { steps: [{ op: 'analyze.histogram', params: { bins: 25 } }] },
    profiles: [0],
  })
  const image = { id: initial.id, ids: [initial.object] }
  const ask = (before) =>
    run('assist_figure', {
      ...image,
      question: 'Gaussian blur with sigma 6',
      imageBeforeMeasurements: before,
      preview: true,
    })
  const input = (entry) => entry.tools[0].edit.arguments
  const before = await ask(true)
  const after = await ask(false)
  assert.ok(after.preview === before.preview)
  assert.deepEqual(
    input(before).recipe.steps.map((s) => s.op),
    ['filters.gaussian', 'analyze.histogram'],
  )
  const series = (id) => records.get(id).doc.things.find((o) => o.chart).chart.plot.series
  for (const [request, changed] of [
    [before, true],
    [after, false],
  ]) {
    assert.equal(request.tools[0].inputs.beforeMeasurements, changed)
    const update = await run('edit_image', { ...input(request), copy: false, dryRun: false })
    assert.equal(JSON.stringify(series(update.id)) !== JSON.stringify(series(initial.id)), changed)
    const view = await run('read_image', { id: update.id, object: initial.object, maxSide: 960 })
    assert.ok(view.preview === request.preview)
    assert.deepEqual(view.tables[0].rows.slice(0, 6), request.image.table.values)
  }
  await assert.rejects(
    run('assist_figure', { question: 'Gaussian blur', imageSample: true, imageBeforeMeasurements: true }),
    /existing/,
  )
  await assert.rejects(
    run('assist_figure', { ...image, question: 'Set brightness to 7', imageBeforeMeasurements: true }),
    /compatible/,
  )
  assert.equal(records.size, 3)
})
