import assert from 'node:assert/strict'
import test from 'node:test'
import { engine as E } from '../scripts/common.mjs'
import { scienceService } from '../scripts/science.mjs'
import { service } from '../server/api.mjs'

const C = E.author.ImageSequence
const previous = C.step('image:filters.gaussian', { sigma: 2 })
test('Interpret an image follow-up only in context and preserve requested settings', () => {
  const next = (q) => C.follow(previous, q)
  assert.deepEqual(next('set sigma to 1.5'), { replace: true, step: C.step(previous.id, { sigma: 1.5 }) })
  assert.deepEqual(next('Apply before measurements'), {
    replace: true,
    step: { ...previous, beforeMeasurements: true },
  })
  assert.deepEqual(next('Now invert it'), { step: C.step('image:edit.invert') })
  assert.deepEqual(next('make a binary mask with Li'), {
    step: C.step('image:binary.make', { method: 'Li' }),
  })
  assert.deepEqual(next('Then add a histogram with 20 bins'), {
    step: C.step('image:analyze.histogram', { bins: 20 }),
  })
  assert.deepEqual(next('Then add a median filter with radius 5'), {
    step: C.step('image:filters.median', { radius: 5 }),
  })
  assert.deepEqual(next('use the maximum z projection'), {
    step: C.step('image:stacks.z_project', { method: 'Max Intensity' }),
  })
  const light = C.step('effect:light', { brightness: 4 })
  assert.deepEqual(C.follow(light, 'set contrast to 7'), {
    replace: true,
    step: C.step('effect:light', { brightness: 4, contrast: 7 }),
  })
  assert.equal(C.follow(null, 'now invert it'), null)
  for (const q of [
    'How can I invert this?',
    'What is a histogram?',
    'Do not change sigma to 3',
    'use an example of a median filter',
    'plot a histogram of Area',
    'Plot a histogram of samples on worksheet Trial',
    'Make an icon of a histogram',
    'Add labels to a histogram',
    'Use the same chart',
  ])
    assert.equal(next(q), null, q)
})
test('All image actions can be chosen by their catalog ID for a subsequent step', async (t) => {
  const sc = scienceService()
  if (!sc) return t.skip('Requires the science worker')
  t.after(() => sc.close())
  const catalog = await sc.run('image_catalog')
  const ids = [
    ...catalog.commands.map((t) => 'image:' + t.id),
    ...catalog.layers.effects.map((t) => 'effect:' + t.id),
  ]
  assert.equal(ids.length, 535)
  for (const id of ids) {
    const action = C.follow(previous, id)
    assert.equal(action?.step.id, id, id)
    assert.deepEqual(C.clean(catalog, action.step), action.step, id)
  }
  for (const d of [
    { ...previous, bytes: 'bad' },
    { ...previous, id: 'image:unknown' },
    { ...previous, values: { sigma: -1 } },
    { ...previous, scope: 'invalid' },
    { ...previous, beforeMeasurements: 'yes' },
    { ...previous, values: { input: 123 } },
  ])
    assert.throws(() => C.clean(catalog, d))
  assert.throws(() => C.assemble(catalog, {}, Array(13).fill(previous)), /12/)
})
test('A proposal can be extended and revised before insertion. It targets one saved image and carries no pixels.', async (t) => {
  const sc = scienceService()
  if (!sc) return t.skip('Requires the science worker')
  t.after(() => sc.close())
  const records = new Map()
  const run = service(
    E,
    {
      write: (r) => records.set(r.id, structuredClone(r)),
      read: (key) => structuredClone(records.get(key)),
    },
    'cellfolio://studio',
    sc,
  ).execute
  const demo = await sc.run('image', { sources: [{ sample: 'spots' }], recipe: { steps: [] } })
  const sources = [{ name: 'Private test.png', bytes: demo.preview.split(',')[1] }]
  const { id, object } = await run('edit_image', { name: 'Signal', sources })
  const untouched = JSON.stringify(records.get(id))
  for (const start of [{ id, ids: [object] }, { imageSample: true }]) {
    let result, plan
    const n = records.size
    const ask = async (question, size) => {
      result = await run('assist_figure', {
        ...(plan ? { previousImage: plan } : start),
        question,
        preview: true,
        useModel: false,
      })
      plan = result.imagePlan
      assert.equal(plan.steps.length, size)
      assert.doesNotMatch(JSON.stringify(plan), /data:|bytes|\.png|sources|recipe/)
      const call = result.tools[0].edit
      assert.equal(call.arguments.dryRun, true)
      const temp = await run(call.name, { ...call.arguments, dryRun: true })
      assert.equal(temp.dryRun, true)
      assert.equal(records.size, n)
      if (!start.imageSample && size > 1) {
        assert.deepEqual(call.arguments.imageSteps, plan.steps)
        assert.doesNotMatch(JSON.stringify(call.arguments), /Private|bytes|base64|data:image/)
        const actual = await run('read_image', { id, object, imageSteps: plan.steps, maxSide: 960 })
        assert.equal(actual.preview === result.preview, true, question)
        if (result.image.table)
          assert.deepEqual(actual.tables.at(-1).rows.slice(0, 6), result.image.table.values)
      }
    }
    await ask('Gaussian blur with sigma 1.5', 1)
    await ask('Change sigma to 3', 1)
    assert.equal(plan.steps[0].values.sigma, 3)
    await ask('Invert it', 2)
    await ask('Show a histogram with 20 bins', 3)
    assert.equal(result.image.table.rows, 20)
    await ask('Use 12 bins', 3)
    assert.equal(result.image.table.rows, 12)
    await ask('Set brightness to 8', 4)
    await ask('Then add a median filter with radius 2', 5)
    await ask('Move it before measurements', 5)
    assert.deepEqual(result.imageOrder.processing.slice(-4), [
      'filters.gaussian',
      'edit.invert',
      'filters.median',
      'analyze.histogram',
    ])
    assert.ok(result.imageOrder.display.includes('light'))
    const saved = await run('edit_image', {
      ...result.tools[0].edit.arguments,
      dryRun: false,
      profiles: [0],
    })
    const doc = records.get(saved.id).doc
    assert.deepEqual(
      doc.things
        .at(-2)
        .imageLab.recipe.steps.slice(-4)
        .map((s) => s.op),
      result.imageOrder.processing.slice(-4),
    )
    assert.equal(doc.things.at(-1).chart.imageResult.image, saved.object)
    assert.equal(records.size, n + 1)
    assert.equal(JSON.stringify(records.get(id)) === untouched, true)
    await assert.rejects(
      run('assist_figure', { previousImage: plan, id: saved.id, question: 'Invert it' }),
      /differs/,
    )
    await assert.rejects(
      run('assist_figure', { previousImage: plan, question: 'Do not change anything' }),
      /Name one/,
    )
    await assert.rejects(
      run('assist_figure', {
        previousImage: plan,
        question: 'Show a histogram with 10 bins',
        imageOptions: { bins: 11 },
      }),
      /disagree/,
    )
    await assert.rejects(run('assist_figure', { previousImage: plan, question: 'edit', skill: 'edit' }))
    await assert.rejects(
      run('edit_image', { id, object, imageSteps: plan.steps, append: [{ op: 'edit.invert' }] }),
      /separately/,
    )
  }
})
