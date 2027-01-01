import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
import { scienceService } from '../scripts/science.mjs'
const { Worksheets, ScienceData } = E.author
const sample = {
  method: 'global_fit',
  table: {
    headers: ['Time (min)', 'Fast', 'Slow'],
    rows: [
      [0, 9.7, 10.8],
      [0.25, 8.9, 9.8],
      [0.5, 6.1, 7.8],
      [0.75, 6.4, 8.4],
      [1, 4.5, 7.8],
      [1.5, 4.2, 6.6],
      [2, 2.4, 5.3],
      [2.5, 3.8, 5.8],
      [3, 2.1, 4.1],
      [4, 2.4, 4.7],
      [5, 1.3, 2.7],
      [6, 2.2, 3.1],
      [7, 2.5, 2.8],
      [8, 1.7, 2.2],
    ],
  },
  options: {
    equation: 'exp_decay',
    shared: ['Start', 'Plateau'],
    curveBootstrap: 'wild',
    curveUnits: 'rows',
    curveEnvelope: 'simultaneous',
    curveCoefficient: 3,
    curveJoint: 4,
    curveDraws: 200,
    seed: 42,
    curveReadings: { targets: [{ kind: 'level', value: 50 }], compare: 'first', contrast: 'ratio' },
  },
  layout: { collection: 'uncertainty', slices: true, frames: true, preset: 'paper' },
  preview: true,
}
const charts = (doc) => doc.things.filter((x) => x.chart).map((x) => x.chart)
function session(t) {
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
  return { records, run }
}
test('A paired uncertainty page uses one source, keeps result names, updates after edits and exports vectors', async (t) => {
  const context = session(t)
  if (!context) return
  const { records, run } = context
  const catalog = await run('science_catalog', { area: 'analysis', id: 'global_fit' })
  assert.equal(Object.keys(catalog.controls.curveBootstrap.guide.schemes).length, 5)
  assert.equal(catalog.controls.curveUnits.choices[1][0], 'rows')
  const test = await run('analyze_figure', { ...sample, dryRun: true })
  assert.match(test.preview, /^data:image\/png/)
  assert.equal(records.size, 0)
  const page = await run('analyze_figure', sample)
  assert.equal(page.analysis.collections.find((c) => c.id === 'uncertainty').outputs.length, 4)
  assert.deepEqual(page.warnings, [])
  const saved = records.get(page.id).doc
  const before = charts(saved)
  const names = [
    'Bootstrap mean curves',
    'Bootstrap distribution',
    'Bootstrap joint estimates',
    'Bootstrap intervals',
  ]
  assert.deepEqual(
    before.map((x) => x.link.outputName),
    names,
  )
  assert.equal(before[3].table.headers.length, 5)
  assert.match(before[3].table.headers[4], /95% CI high/)
  assert.equal(before[2].plot.series[0].points.length, 200)
  assert.ok(before[2].style.tones[1].dot > before[2].style.tones[0].dot)
  assert.ok(before.every((x) => x.link.sheet === page.sheet))
  const edit = await run('edit_worksheet', {
    id: page.id,
    action: 'paste',
    sheet: page.sheet,
    values: [[5.2]],
    at: { row: 4, column: 1 },
  })
  assert.equal(edit.updated.length, 4)
  const after = charts(E.validate(JSON.parse(JSON.stringify(records.get(edit.id).doc))))
  assert.deepEqual(
    after.map((x) => x.link.outputName),
    names,
  )
  for (const [i, v] of after.entries()) {
    assert.equal(v.link.revision, 2)
    assert.notDeepEqual(v.table || v.plot, before[i].table || before[i].plot)
    assert.deepEqual(v.link.options, before[i].link.options)
  }
  assert.deepEqual(charts(records.get(page.id).doc), before)
  const pdf = await run('export_figure', { id: edit.id, format: 'pdf' })
  assert.equal(pdf.pages, 1)
  assert.equal(pdf.rasterLayers, 0)
})
test('Individual refit plots track the original named result and reject ambiguous recalculations', async (t) => {
  const context = session(t)
  if (!context) return
  const { records, run } = context
  const { method, table, options } = sample
  const r = await run('analyze_data', { method, table, options })
  const key = 'Bootstrap joint estimates'
  const i = r.plots.findIndex((x) => x.title === key)
  const page = await run('analyze_figure', {
    method,
    table,
    options,
    outputs: [{ kind: 'plot', index: i }],
  })
  const d = records.get(page.id).doc
  const item = charts(d)[0]
  assert.equal(item.link.outputName, key)
  d.sheets[0].revision++
  const swapped = { ...r, plots: r.plots.slice().reverse() }
  const revised = charts((await Worksheets.refresh(d, async () => swapped)).doc)[0]
  assert.equal(
    revised.link.index,
    swapped.plots.findIndex((x) => x.title === key),
  )
  assert.deepEqual(revised.plot, item.plot)
  for (const plots of [r.plots.filter((x) => x.title !== key), [...r.plots, r.plots[i]]]) {
    await assert.rejects(
      Worksheets.refresh(d, async () => ({ ...r, plots })),
      /joint estimates.*missing or ambiguous/,
    )
  }
  const tableIndex = r.tables.findIndex((t) => t.name === 'Bootstrap intervals')
  assert.equal(
    ScienceData.linked(d.sheets[0], r, tableIndex, 'table', options).link.outputName,
    'Bootstrap intervals',
  )
})

test('Bootstrap requests are scoped to a linked model and refit-specific revisions to a prior proposal', () => {
  const R = E.author.AssistantResults
  for (const q of [
    'what is a bootstrap?',
    'do not run 500 refits',
    'Explain uncertainty',
    'make an uncertain shape',
    'use a Gaussian blur',
    'refit the page',
    'change model 3 and release it',
  ])
    assert.equal(R.intent(q), null, q)
  const plan = R.intent('Please show me 1,000 paired wild bootstrap refits for this graph')
  assert.equal(plan.collection, 'uncertainty')
  assert.deepEqual(plan.refits, { curveDraws: 1000, curveBootstrap: 'wild', curveUnits: 'rows' })
  for (const [text, settings] of [
    ['Use 500 refits', { curveDraws: 500 }],
    ['Use 95% confidence', { confidence: 0.95 }],
    ['Try 90% simultaneous bands', { curveEnvelope: 'simultaneous', confidence: 0.9 }],
    ['Remove the mean band', { curveEnvelope: 'none' }],
    ['Set seed to 72', { seed: 72 }],
    ['Compare parameters 3 and 4', { curveCoefficient: 3, curveJoint: 4 }],
    ['Use the histogram for coefficient 2', { curveCoefficient: 2, curveJoint: 0 }],
    ['Include all draws', { curveSamples: true }],
    ['Keep worksheet rows together', { curveUnits: 'rows' }],
    ['Use independent curves', { curveUnits: 'independent' }],
    ['Try within-X', { curveBootstrap: 'replicates' }],
  ]) {
    assert.deepEqual(R.revision(text, plan)?.refits, settings, text)
    assert.equal(R.revision(text), null, text)
  }
})
test('Chat revises refits, preserves a named subset, and saves only the page the user reviewed', async (t) => {
  const ctx = session(t)
  if (!ctx) return
  const { run, records } = ctx
  const start = await run('analyze_figure', {
    method: sample.method,
    table: sample.table,
    options: { equation: 'exp_decay', shared: ['Start', 'Plateau'] },
  })
  const query = { id: start.id, ids: [start.outputs[0].object] }
  const initial = structuredClone(records.get(start.id))
  const first = await run('assist_figure', {
    ...query,
    question: 'Show 250 paired wild refits',
    preview: true,
  })
  assert.match(first.preview, /^data:image\/png/)
  assert.match(first.text, /Paired rows.*250 of 250/)
  assert.ok(!JSON.stringify(first.resultPlan).includes('Simulated signal'))
  assert.ok(!JSON.stringify(first.resultPlan).includes('rows":['))
  assert.equal(first.edit.arguments.dryRun, true)
  const ask = (prior, question) => run('assist_figure', { previousResults: prior.resultPlan, question })
  const paired = await ask(first, 'Compare parameters 3 and 4')
  assert.match(paired.text, /Fast · k vs Slow · k/)
  const band = await ask(paired, 'Use 90% simultaneous bands')
  const named = await ask(band, 'Keep the intervals and the curves')
  const saved = await ask(named, 'Include all draws')
  assert.deepEqual(
    saved.resultPlan.items.map((x) => x.name),
    ['Bootstrap intervals', 'Bootstrap mean curves'],
  )
  assert.notEqual(named.resultPlan.items[0].id, saved.resultPlan.items[0].id)
  const noBand = await ask(saved, 'Remove the mean band')
  assert.deepEqual(
    noBand.resultPlan.items.map((x) => x.name),
    ['Bootstrap intervals'],
  )
  const restored = await ask(noBand, 'Use pointwise bands')
  const add = await ask(restored, 'Add the joint plot')
  const style = await ask(add, 'Use one column')
  const more = await ask(style, 'Set the seed to 97')
  assert.equal(more.resultPlan.layout.columns, 1)
  assert.equal(more.resultPlan.refits.curveSamples, true)
  assert.equal(more.resultPlan.refits.confidence, 0.9)
  assert.equal(more.resultPlan.refits.seed, 97)
  assert.equal(more.resultPlan.refits.curveCoefficient, 3)
  for (const [q, why] of [
    ['Use Gaussian', /independent/],
    ['Set confidence to 100%', /confidence/],
    ['Use 99 refits', /200/],
    ['Compare parameters 2 and 2', /different/],
    ['Keep the contrasts', /available/],
    ['Drop the histogram', /current preview/],
  ])
    await assert.rejects(ask(more, q), why)
  for (const patch of [{ curveUnits: 'invalid' }, { seed: 2.5 }, { extra: 1 }, { confidence: 1 }]) {
    await assert.rejects(
      ask(
        { resultPlan: { ...more.resultPlan, refits: { ...more.resultPlan.refits, ...patch } } },
        'Use one column',
      ),
    )
  }
  assert.equal(records.size, 1)
  assert.deepEqual(records.get(start.id), initial)
  const edit = await run(more.edit.name, { ...more.edit.arguments, dryRun: false })
  const placed = charts(records.get(edit.id).doc)
  assert.deepEqual(
    placed.map((x) => x.link.outputName),
    more.resultPlan.items.map((x) => x.name),
  )
  assert.ok(placed.every((x) => x.link.options.seed === 97 && x.link.options.curveSamples))
  assert.equal(
    placed.find((x) => x.link.outputName === 'Bootstrap joint estimates').plot.series[0].points.length,
    250,
  )
})
test('Refitting a candidate preserves the review and rejects a different sampling design', async (t) => {
  const ctx = session(t)
  if (!ctx) return
  const { run } = ctx
  const start = await run('analyze_figure', { method: 'curve_set', example: true })
  const first = await run('assist_figure', {
    id: start.id,
    ids: [start.outputs[0].object],
    question: 'Show 200 wild bootstrap refits for this model',
  })
  const second = await run('assist_figure', {
    previousResults: first.resultPlan,
    question: 'Check model 2',
  })
  assert.match(second.text, /Checked model · Quadratic/)
  assert.equal(second.resultPlan.reviewCurve, 2)
  assert.equal(second.edit.arguments.options.curveBootstrap, 'wild')
  assert.equal(second.edit.arguments.options.curveDraws, 200)
  await assert.rejects(
    run('assist_figure', { previousResults: second.resultPlan, question: 'Use paired rows' }),
    /global fit/,
  )
  const other = await run('analyze_figure', { method: 'meanbar', example: true })
  await assert.rejects(
    run('assist_figure', {
      id: other.id,
      ids: [other.outputs[0].object],
      question: 'Show a bootstrap page',
    }),
    /curve fit/,
  )
})
test('Reranking every candidate uses linked panels, reviewable chat revisions and no observation data in plans', async (t) => {
  const ctx = session(t)
  if (!ctx) return
  const { run, records } = ctx
  const catalog = await run('science_catalog', { area: 'analysis', id: 'curve_set' })
  assert.equal(catalog.controls.curveRefitScope.choices[1][0], 'stability')
  const options = { curveModels: ['line', 'quadratic'], curveDraws: 200 }
  const start = await run('analyze_figure', { method: 'curve_set', example: true, options })
  const query = { id: start.id, ids: [start.outputs[0].object] }
  const proposal = await run('assist_figure', {
    ...query,
    question: 'Show model stability with 300 refits for this graph',
    preview: true,
  })
  const ask = (prior, question) => run('assist_figure', { previousResults: prior.resultPlan, question })
  const names = (r) => r.resultPlan.items.map((x) => x.name)
  const expected = ['Reweighted curve', 'First-place frequency', 'Model weights', 'Out-of-bag error']
  assert.deepEqual(names(proposal), expected)
  assert.match(proposal.preview, /^data:image\/png/)
  assert.match(proposal.text, /AICc · 300 of 300 complete/)
  assert.equal(proposal.resultPlan.refits.curveRefitScope, 'stability')
  assert.equal(proposal.resultPlan.refits.curveBootstrap, 'pairs')
  assert.ok(!JSON.stringify(proposal.resultPlan).includes('rows":['))
  assert.equal(proposal.edit.arguments.dryRun, true)
  const revise = await ask(proposal, 'Use simultaneous bands')
  assert.match(revise.text, /simultaneous band for the reweighted mean/)
  const wild = await ask(revise, 'Use wild')
  assert.deepEqual(names(wild), expected.slice(0, 3))
  const simulate = await ask(wild, 'Use model 2')
  assert.match(simulate.text, /Wild · Quadratic/)
  assert.equal(simulate.edit.arguments.options.reviewCurve, 2)
  const two = await ask(revise, 'Keep the curve and the weights')
  const three = await ask(two, 'Add the fit status')
  assert.deepEqual(names(three), [expected[0], expected[2], 'Candidate refit status'])
  const none = await ask(three, 'Remove the mean band')
  const samples = await ask(none, 'Include all draws')
  assert.deepEqual(names(samples), [expected[2], 'Candidate refit status'])
  await assert.rejects(ask(samples, 'Compare parameters 1 and 2'), /coefficient/)
  const committed = await run('analyze_figure', { ...revise.edit.arguments, dryRun: false })
  assert.equal(committed.analysis.collections.find((g) => g.id === 'stability').outputs.length, 4)
  const data = records.get(committed.id).doc
  const added = charts(data).slice(-4)
  assert.deepEqual(
    added.map((c) => c.link.outputName),
    expected,
  )
  assert.ok(added.every((c) => c.link.options.curveRefitScope === 'stability'))
  const refresh = await run('edit_worksheet', {
    id: committed.id,
    sheet: start.sheet,
    action: 'paste',
    values: [[5]],
    at: { row: 2, column: 1 },
  })
  assert.equal(refresh.updated.length, 5)
  const copy = E.validate(JSON.parse(JSON.stringify(records.get(refresh.id).doc)))
  assert.deepEqual(
    charts(copy)
      .slice(-4)
      .map((c) => c.link.outputName),
    expected,
  )
  assert.notDeepEqual(charts(copy).at(-1).plot.series, added.at(-1).plot.series)
})

test('The omission tool refits separately and pins each named chart across source edits', async (t) => {
  const context = session(t)
  if (!context) return
  const { run, records } = context
  const catalog = await run('science_catalog', { area: 'analysis', id: 'global_fit' })
  assert.match(catalog.controls.curveOmit.guide.scope, /retained data/)
  const args = {
    method: sample.method,
    table: sample.table,
    options: {
      equation: 'exp_decay',
      shared: ['Start', 'Plateau'],
      curveOmit: 'row',
      omitCase: 3,
      omitParameter: 4,
    },
    layout: { collection: 'omissions', frames: true, slices: true },
    preview: true,
  }
  const page = await run('analyze_figure', args)
  const before = charts(records.get(page.id).doc)
  assert.deepEqual(
    before.map((x) => x.link.outputName),
    ['Omitted fit', 'Refit influence', 'Parameter change', 'Left-out errors'],
  )
  assert.match(before[0].plot.subtitle, /Case 3 · Row 3/)
  assert.match(before[2].plot.y, /Slow · k/)
  assert.equal(before[1].plot.series[0].points.length, 14)
  assert.equal(before[1].plot.series[1].points[0][0], 3)
  const updated = await run('edit_worksheet', {
    id: page.id,
    sheet: page.sheet,
    action: 'paste',
    values: [[5.2]],
    at: { row: 4, column: 1 },
  })
  assert.equal(updated.updated.length, 4)
  const after = charts(E.validate(JSON.parse(JSON.stringify(records.get(updated.id).doc))))
  for (const [i, v] of after.entries()) {
    assert.equal(v.link.revision, 2)
    assert.equal(v.link.outputName, before[i].link.outputName)
    assert.deepEqual(v.link.options, before[i].link.options)
    assert.notDeepEqual(v.plot, before[i].plot)
  }
  assert.deepEqual(charts(records.get(page.id).doc), before)
})
test('Omission chat checks retain only choices and never propose a worksheet deletion', async (t) => {
  const R = E.author.AssistantResults
  for (const q of [
    'Delete row 3',
    'Remove an observation',
    'Edit curve',
    'Explain leave one out',
    'Do not run leave-one-out',
    'Refit without row 3',
  ])
    assert.equal(R.intent(q), null, q)
  for (const q of [
    'Show leave-one-out diagnostics by X',
    'Refit without each X value',
    'Leave out one level at a time',
    'Run leave one out checks by level for this model',
  ]) {
    assert.deepEqual(R.intent(q)?.omissions, { curveOmit: 'level' }, q)
  }
  assert.equal(R.revision('Show case 3'), null)
  const context = session(t)
  if (!context) return
  const { run, records } = context
  const start = await run('analyze_figure', { method: 'curve_set', example: true })
  const initial = structuredClone(records.get(start.id))
  const first = await run('assist_figure', {
    id: start.id,
    ids: [start.outputs[0].object],
    question: 'Show leave-one-out checks by row',
    preview: true,
  })
  assert.match(first.preview, /^data:image\/png/)
  assert.match(first.text, /34 of 34 refitted/)
  assert.deepEqual(first.resultPlan.omissions, { curveOmit: 'row', omitCase: 0, omitParameter: 0 })
  const ask = (prior, question) => run('assist_figure', { previousResults: prior.resultPlan, question })
  const candidate = await ask(first, 'Review model 2')
  assert.match(candidate.text, /Checked model · Quadratic/)
  const levels = await ask(candidate, 'Use distinct X values')
  assert.match(levels.text, /17 of 17 refitted/)
  const change = await ask(levels, 'Inspect case 4')
  const param = await ask(change, 'Show parameter 3')
  const keep = await ask(param, 'Keep the curve and the parameter change')
  const extra = await ask(keep, 'Add the predictions')
  assert.deepEqual(extra.resultPlan.omissions, { curveOmit: 'level', omitCase: 4, omitParameter: 3 })
  assert.deepEqual(
    extra.resultPlan.items.map((r) => r.name),
    ['Omitted fit', 'Parameter change', 'Left-out predictions'],
  )
  assert.equal(extra.edit.arguments.dryRun, true)
  assert.equal(extra.resultPlan.reviewCurve, 2)
  assert.equal(extra.resultPlan.diagnostics, false)
  assert.ok(!JSON.stringify(extra.resultPlan).includes('rows":['))
  assert.equal(records.size, 1)
  await assert.rejects(ask(extra, 'Show case 99'), /omission number/)
  await assert.rejects(ask(extra, 'Inspect parameter 4'), /free coefficient/)
  for (const patch of [
    { curveOmit: 'magic' },
    { omitParameter: -3 },
    { omitCase: 2.5 },
    { seriesReview: 1 },
    { columns: [1] },
    { curveOmit: 'none' },
  ]) {
    await assert.rejects(
      ask(
        { resultPlan: { ...extra.resultPlan, omissions: { ...extra.resultPlan.omissions, ...patch } } },
        'Use one column',
      ),
    )
  }
  const saved = await run('analyze_figure', { ...extra.edit.arguments, dryRun: false })
  const plotted = charts(records.get(saved.id).doc)
  assert.equal(plotted.length, 3)
  assert.match(plotted[0].plot.subtitle, /Case 4/)
  assert.equal(plotted[2].link.options.curveOmit, 'level')
  assert.deepEqual(records.get(start.id), initial)
})
test('Omission checks on a second series follow its output titles and hold out only that series', async (t) => {
  const context = session(t)
  if (!context) return
  const { run } = context
  const start = await run('analyze_figure', { method: 'fit_series', example: true })
  const first = await run('assist_figure', {
    id: start.id,
    ids: [start.outputs[0].object],
    question: 'Leave one observation out at a time',
  })
  const next = await run('assist_figure', {
    previousResults: first.resultPlan,
    question: 'Inspect series 2',
  })
  const selected = await run('assist_figure', {
    previousResults: next.resultPlan,
    question: 'Keep the influence and the summary',
  })
  assert.equal(next.resultPlan.omissions.seriesReview, 2)
  assert.notEqual(first.resultPlan.items[0].name, next.resultPlan.items[0].name)
  assert.match(selected.resultPlan.items[0].name, /^Refit influence · /)
  assert.equal(selected.resultPlan.items[1].name, 'Omission summary')
})
