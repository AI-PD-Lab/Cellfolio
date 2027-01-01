import assert from 'node:assert/strict'
import test from 'node:test'
import { engine as E } from '../scripts/common.mjs'
import { scienceService } from '../scripts/science.mjs'
import { service } from '../server/api.mjs'

const A = E.author
const choose = A.ImageSequence.tableIndex
test('Use headings shared between image measurements only after explicit selection', () => {
  const tables = [{ headers: ['Label', 'Area', 'Mean'] }, { headers: ['Average Size', 'Mean', 'Count'] }]
  assert.equal(choose(tables, { fields: 'Area' }), 0)
  assert.equal(choose(tables, { fields: 'Mean' }), -1)
  assert.equal(choose(tables, { fields: 'Mean' }, 0), 0)
  assert.equal(choose(tables, { fields: 'Unknown' }), -1)
  assert.equal(choose(tables, { fields: 'Count' }), 1)
  assert.equal(choose(tables, {}, undefined, ['Count', 'Mean']), 1)
  assert.equal(choose(tables, {}, undefined, ['Mean']), -1)
  assert.throws(() => choose(tables, {}, -1))
  assert.throws(() => choose(tables, {}, 2))
  assert.throws(() => choose(tables, {}, 0.5))
})
test('Data identifiers select the correct skill even without slash shortcuts', async (t) => {
  const sc = scienceService()
  if (!sc) return t.skip()
  t.after(() => sc.close())
  const catalog = await sc.run('catalog')
  assert.equal(catalog.methods.length, 299)
  for (const m of catalog.methods) {
    const question = 'data:' + m.id
    assert.equal(
      A.StudioAssistant.route({ question }).skill,
      m.section === 'Make a graph' ? 'plot' : 'stats',
      m.id,
    )
  }
})
test('Carry a full measurement table into a graph, statistics and a linked recalculation with one proposed edit', async (t) => {
  const sc = scienceService()
  if (!sc) return t.skip()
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
  const prev = await run('assist_figure', {
    question: 'Analyze particles',
    imageSample: true,
    preview: true,
  })
  const previousImage = prev.imagePlan
  const ask = (question, extra = {}) =>
    run('assist_figure', { question, previousImage, useModel: false, preview: true, ...extra })
  assert.equal(prev.image.tables[0].rows, 30)
  const ambiguous = await ask('Descriptive statistics of Mean')
  assert.equal(ambiguous.preview, undefined)
  assert.equal(ambiguous.tools[0].edit, undefined)
  assert.match(ambiguous.next, /imageTable/)
  const choices = [
    ['Plot a histogram of Area with 8 bins', {}, 'hist', [1], 'plot'],
    ['data:hist', { inputColumns: ['Area'] }, 'hist', [1], 'plot'],
    ['Descriptive statistics of Area', {}, 'describe', [1], 'table'],
    ['Scatter plot of Mean vs Area', {}, 'xy', [1, 2], 'plot'],
    ['Descriptive statistics of Mean', { imageTable: 0 }, 'describe', [2], 'table'],
  ]
  let histogram
  for (const [text, extra, method, columns, kind] of choices) {
    const n = records.size
    const response = await ask(text, extra)
    assert.equal(response.saved, false)
    assert.equal(response.analysis.method, method)
    const row = response.tools[0]
    assert.equal(row.inputs.rows, 30)
    assert.equal(row.inputs.imageTable, 0)
    assert.equal(row.analyze, undefined)
    const args = row.edit.arguments
    assert.deepEqual(args.measurementAnalysis.options.columns, columns)
    assert.equal(args.dryRun, true)
    const trial = await run('edit_image', { ...args, preview: true })
    assert.equal(trial.preview === response.preview, true)
    assert.equal(records.size, n)
    const saved = await run('edit_image', { ...args, dryRun: false, preview: true })
    assert.equal(saved.preview === response.preview, true)
    assert.equal(records.size, n + 1)
    const d = records.get(saved.id).doc
    assert.equal(d.sheets[0].imageResult.image, d.things[0].id)
    assert.equal(d.sheets[0].rows.length, 30)
    const chart = d.things[1].chart
    assert.equal(chart.link.sheet, d.sheets[0].id)
    assert.ok(chart[kind])
    if (!histogram) histogram = { saved, d, args }
  }
  const { saved, d, args } = histogram
  assert.equal(d.things[1].chart.plot.x, 'Area (µm²)')
  const total = (c) => c.plot.series[0].points.reduce((s, p) => s + p[1], 0)
  assert.equal(total(d.things[1].chart), 30)
  const edited = await run('edit_image', {
    id: saved.id,
    object: d.things[0].id,
    recipe: {
      steps: [
        { op: 'binary.make', params: {} },
        { op: 'analyze.particles', params: { min_size: 40 } },
      ],
    },
  })
  const next = records.get(edited.id).doc
  assert.equal(next.sheets[0].rows.length, 17)
  assert.equal(total(next.things[1].chart), 17)
  assert.equal(next.things[1].chart.plot.x, 'Area (µm²)')
  assert.equal(next.things[1].chart.link.revision, 2)
  assert.equal(total(records.get(saved.id).doc.things[1].chart), 30)
  const n = records.size
  const nextPlan = await run('assist_figure', {
    id: edited.id,
    ids: [next.things[0].id],
    question: 'Gaussian blur with sigma 1',
    preview: true,
  })
  const linked = await ask('Plot a histogram of Area', { previousImage: nextPlan.imagePlan })
  const add = linked.tools[0].edit.arguments
  assert.equal(add.copy, true)
  assert.equal(add.sources, undefined)
  assert.deepEqual(add.imageSteps, nextPlan.imagePlan.steps)
  assert.equal(add.measurementAnalysis.table, 0)
  assert.equal((await run('edit_image', { ...add, preview: true })).preview === linked.preview, true)
  assert.equal(!!(await ask('Plot a histogram of Area', { preview: false })).preview, false)
  assert.ok(!(await ask('Plot a histogram of Area', { inputColumns: ['Mean'] })).tools[0].edit)
  await assert.rejects(ask('Plot a histogram of Area', { imageTable: 4 }))
  await assert.rejects(ask('Plot a histogram of Area', { imageScope: 'slice' }))
  await assert.rejects(run('assist_figure', { question: 'Plot a histogram of Area', imageTable: 0 }))
  await assert.rejects(run('edit_image', { ...args, keepSource: false, dryRun: false }))
  await assert.rejects(run('edit_image', { ...args, link: false, dryRun: false }))
  await assert.rejects(
    run('edit_image', {
      ...args,
      dryRun: false,
      measurementAnalysis: { ...args.measurementAnalysis, headers: ['Wrong'] },
    }),
  )
  assert.equal(records.size, n)
})
