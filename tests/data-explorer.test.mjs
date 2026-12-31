import test from 'node:test'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
import { scienceService } from '../scripts/science.mjs'
const A = E.author
const D = A.DataExplorer,
  W = A.Worksheets,
  P = A.FigurePanels,
  S = A.ScienceData,
  Grid = A.Artboards
const make = (headers, f, n = 21) =>
  W.asSheet({ headers, rows: Array.from({ length: n }, (_, i) => f(i)) }, 'Plate Reader', 'trial')
const list = [
  make(['Sample ID', 'Time (h)', 'Level', 'Velocity'], (i) => [
    i + 10,
    i,
    (i % 10) + (i + 1) ** 0.2,
    i / 4 + 3,
  ]),
  make(['Participant ID', 'Treatment', 'Abundance', 'Score'], (i) => [
    'S' + i,
    ['Unexposed', 'Control', 'Test'][i % 3],
    18 + Math.sin(i) + (i % 3),
    Math.cos(i) * 20,
  ]),
  make(['Area'], (i) => [i % 7 === 0 ? null : i + 5]),
  make(['Time', 'Group', 'Signal', 'Reading', 'Subject'], (i) => [
    i % 5,
    'Dose ' + (i % 3),
    Math.sin(i) + 3,
    i * 2,
    's' + (i % 5),
  ]),
  make(['Well', 'Fluorescence'], (i) => ['A' + (i + 1), Math.sin(i) + 4], 12),
  make(['Name', 'Signal', 'Ratio'], (i) => ['Unit ' + (i + 1), Math.sin(i) * 10 + 12, i + 1], 6),
  make(['Before', 'After'], (i) => [i + 0.1, (i % 3) + 4]),
]
function api(t) {
  const sc = scienceService()
  if (!sc) {
    t.skip('Requires the desktop science worker')
    return
  }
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
  const compute = (p) => sc.run('analyze', p)
  return { run, compute, records }
}
test('Worksheet profile distinguishes labels, dates, numeric identifiers and mixed values without returning labels from cells', () => {
  const t = make(
    ['ID', 'Day', 'Group', 'Visit date', 'Change', 'Notes', 'Unused'],
    (i) => [
      i,
      i,
      ['A', 'B'][i % 2],
      '2024-02-29',
      i === 1 ? 'NA' : i === 2 ? ' ' : String(i * 0.13),
      'Private participant ' + i,
      null,
    ],
    10,
  )
  const p = D.profile(t)
  assert.equal(p.missing, 11)
  assert.equal(p.complete, 0)
  assert.deepEqual(
    p.columns.map((c) => c.kind),
    ['numeric', 'numeric', 'text', 'date', 'mixed', 'text', 'empty'],
  )
  assert.deepEqual(p.columns[4].textRows, [2])
  assert.equal(p.columns[0].identifier, true)
  assert.equal(p.columns[0].measure, false)
  assert.equal(p.columns[2].category, true)
  assert.equal(p.columns[1].axis, true)
  assert.equal(p.columns[1].order, 'increasing')
  assert.ok(!JSON.stringify(p).includes('Private participant'))
  assert.ok(D.suggest(t).notes.some((s) => s.includes('Mixed columns')))
  assert.throws(() => D.suggest(t, { values: ['Change'] }), /numbers/)
  for (const raw of ['=1+1', '0xff', '1e209', '—', '2024-02-30', '1,000', 'Infinity'])
    assert.equal(D.profile(make(['Test'], (i) => [i ? i : raw], 4)).columns[0].kind, 'mixed')
  const empty = D.suggest(make(['Subject ID', 'Group'], (i) => ['A' + i, i % 2]))
  assert.deepEqual(empty.options, [])
  assert.match(D.explain(empty), /numeric response/)
})
test('Suggest graph inputs by their role, preserve heading order and require explicit matching', () => {
  const a = D.suggest(list[0])
  assert.deepEqual(a.roles, { x: 1, values: [2, 3], group: null, series: null, paired: false })
  assert.deepEqual(a.options[0].columns, ['Time (h)', 'Level'])
  assert.equal(a.options[0].id, 'line')
  assert.equal(D.suggest(list[1]).options[0].id, 'groups')
  assert.equal(D.suggest(list[4]).options[0].id, 'plate')
  assert.equal(
    D.suggest(list[3]).options.some((v) => v.id === 'line'),
    false,
  )
  assert.equal(
    D.suggest(list.at(-1)).options.some((v) => v.id === 'paired'),
    false,
  )
  assert.equal(D.suggest(list.at(-1), { paired: true }).options[0].id, 'paired')
  const b = D.suggest(list[3], {
    values: ['Reading', 'Signal'],
    group: 'Group',
    series: 'Subject',
    x: null,
  })
  assert.deepEqual(b.options[0].columns, ['Group', 'Reading', 'Subject'])
  assert.deepEqual(b.options[0].options.columns, [1, 3, 4])
  assert.equal(
    b.options.some((o) => o.id === 'scatter'),
    false,
  )
  for (const opts of [
    { values: [] },
    { x: 0, group: 0 },
    { group: null, series: 0 },
    { values: [1, 1] },
    { x: [0] },
    { x: 'unknown' },
    { x: 3, values: [3] },
    { values: ['Time'], paired: true },
    { values: [9] },
    { id: 'table' },
  ])
    assert.throws(() => D.suggest(list[3], opts))
  for (const v of [
    [],
    ['line', 'line'],
    ['unknown'],
    null,
    Array.from({ length: 7 }, (_, i) => a.options[i].id),
  ])
    assert.throws(() => D.choose(a, v))
})
test('Recognize requests to explore a sheet without overriding an explicit graph or analysis', () => {
  for (const q of [
    'What could I plot?',
    'What graphs would fit this?',
    'Explore my worksheet',
    'Compare graphs',
    'Suggest plots for the table',
    'Build a multi-panel figure of plots',
    '/plot Describe the attached data',
  ])
    assert.ok(D.intent(q), q)
  for (const q of [
    'Plot Day vs Count',
    'Give me the median',
    'Describe the selected graph',
    'Compare the selected layers',
    'Run a matched t test',
    'How should I plot a specific histogram?',
  ])
    assert.ok(!D.intent(q), q)
})
test('Render every suggested graph with the real worker and keep the shared sheet editable after placement', async (t) => {
  const ctx = api(t)
  if (!ctx) return
  const { compute } = ctx
  for (const [i, sheet] of list.entries()) {
    const plan = D.suggest(sheet, i === 6 ? { paired: true } : {})
    const entries = []
    for (const v of plan.options) {
      const entry = await D.calculate(sheet, v, compute)
      const chart = D.graphical(entry)
      assert.ok(A.ScientificDrawing.render(chart).length)
      assert.equal(chart.link.sheet, sheet.id)
      assert.deepEqual(chart.link.options.columns, v.options.columns)
      entries.push(entry)
    }
    const original = E.validate({ name: 'Trial', w: 1500, h: 1000, things: [], sheets: [sheet] })
    const results = D.choose(plan, D.recommended(plan)).map((o) => entries.find((r) => r.view === o))
    const { doc, panels, selection } = D.assemble(
      E,
      E.validate({ ...original, sheets: undefined }),
      sheet,
      results,
      { animate: true, slices: true },
    )
    assert.equal(doc.sheets.length, 1)
    assert.equal(P.read(doc).panels.length, results.length)
    assert.equal(doc.storyboard.length, results.length)
    assert.equal(doc.storyboard.at(-1).layers.length, doc.things.length)
    for (const id of selection) assert.equal(doc.things.find((o) => o.id === id).chart.link.sheet, sheet.id)
    assert.equal(doc.slices.length, panels.length)
    assert.equal(original.things.length, 0)
    assert.deepEqual(E.validate(doc), doc)
    const replay = P.build(E, { columns: 1 }, undefined, doc)
    assert.equal(replay.doc.sheets.length, 1)
    assert.deepEqual(
      replay.panels.map((p) => p.id),
      panels.map((p) => p.id),
    )
    assert.throws(() => D.assemble(E, doc, sheet, results), /changed/)
  }
})
test('Connected previews and revisions retain earlier artboards and refresh every linked graph together', async (t) => {
  const ctx = api(t)
  if (!ctx) return
  const { run, records } = ctx
  const sheet = list[0]
  const source = E.validate({
    name: 'Results',
    w: 1300,
    h: 870,
    things: [{ kind: 'rect', id: 'r', x: 10, y: 15, w: 100, h: 200, color: '#e4eeff' }],
    sheets: [sheet],
  })
  const { id } = await run('import_figure', { project: source })
  const draft = await run('assist_figure', {
    id,
    question: 'What could I plot from this worksheet?',
    preview: true,
  })
  assert.equal(draft.saved, false)
  assert.equal(draft.edit.name, 'explore_worksheet')
  assert.ok(draft.preview.startsWith('data:image/png;base64,'))
  const review = await run(draft.edit.name, draft.edit.arguments)
  assert.equal(review.dryRun, true)
  assert.equal(review.destination, 'board')
  assert.equal(records.size, 1)
  for (const a of [
    { dryRun: false },
    { views: ['unknown'] },
    { views: ['line', 'line'] },
    { views: ['line'], layout: { destination: 'page' } },
    { views: ['line'], layout: { animate: true } },
    { sheet: 'x' },
    { roles: { values: [1], x: 1 } },
    { views: ['summary'], layout: { columns: 3 } },
  ]) {
    await assert.rejects(run('explore_worksheet', { id, ...a }))
    assert.equal(records.size, 1)
  }
  const saved = await run(draft.edit.name, {
    ...draft.edit.arguments,
    layout: { animate: true, slices: true, preset: 'journal' },
    dryRun: false,
  })
  assert.equal(saved.selection.length, draft.recommended.length)
  assert.equal(records.size, 2)
  const doc = records.get(saved.id).doc
  assert.deepEqual(Grid.records(doc)[0].things, source.things)
  assert.equal(Grid.records(doc).length, 2)
  assert.equal(doc.storyboard.length, 4)
  assert.equal(doc.sheets.length, 1)
  const revised = await run('edit_worksheet', {
    id: saved.id,
    action: 'paste',
    sheet: saved.sheet,
    values: [[26]],
    at: { row: 1, column: 2 },
  })
  assert.equal(revised.updated.length, saved.panels.length)
  const modified = records.get(revised.id).doc
  assert.ok(modified.things.filter((o) => o.chart).every((o) => o.chart.link.revision === 2))
  assert.equal(modified.sheets[0].rows[1][2], 26)
  assert.deepEqual(records.get(id).doc, source)
  assert.deepEqual(E.validate(modified), modified)
})
test('A workflow can place a worksheet and its linked views in a single save', async (t) => {
  const ctx = api(t)
  if (!ctx) return
  const { run, records } = ctx
  const step = {
    tool: 'explore_worksheet',
    as: 'panel',
    arguments: { table: W.contents(list[0]), views: ['line', 'scatter-3'], layout: { animate: true } },
  }
  const out = await run('run_workflow', { steps: [step] })
  assert.equal(records.size, 1)
  assert.equal(records.get(out.id).doc.sheets.length, 1)
  assert.equal(records.get(out.id).doc.things.length, 4)
  await assert.rejects(
    run('run_workflow', {
      steps: [step, { ...step, as: 'other', arguments: { ...step.arguments, views: ['unknown'] } }],
    }),
  )
  assert.equal(records.size, 1)
})

test('Graph conversations choose matched or unpaired views only on request and preserve column order', () => {
  const t = list[6],
    prev = D.draft(t).state
  assert.equal(prev.roles.paired, false)
  const paired = D.draft(t, null, prev, 'The rows are matched')
  assert.deepEqual(paired.state.roles.values, [0, 1])
  assert.equal(paired.state.roles.x, null)
  assert.equal(paired.state.views[0], 'paired')
  const reverse = D.draft(t, null, paired.state, 'Use After and Before as responses')
  assert.deepEqual(reverse.state.roles.values, [1, 0])
  assert.deepEqual(D.draft(t, null, reverse.state, 'Only paired plot and summary').state.views, [
    'paired',
    'summary',
  ])
  assert.throws(() => D.draft(t, null, prev, 'Use Missing as X axis'), /heading/)
  assert.throws(() => D.draft({ ...t, revision: 2 }, null, prev, 'Keep only panel 1'), /changed/)
  assert.throws(() => D.draft(t, null, prev, 'Use six columns'), /more columns/)
  assert.throws(() => D.draft(t, null, prev, 'Drop panel 9'), /Choose a view/)
  assert.equal(D.alteration('Show me a cell'), null)
  assert.equal(D.alteration('Draw a histogram'), null)
  const long = list[3],
    first = D.draft(long).state
  const next = D.draft(long, null, first, 'Use Reading as response').state
  assert.deepEqual(next.roles.values, [3])
  assert.equal(next.roles.group, 1)
  assert.equal(D.draft(long, null, next, 'Remove grouping').state.roles.group, null)
  assert.deepEqual(
    D.draft(long, null, next, 'Keep panels 2 and 1').state.views,
    next.views.slice(0, 2).reverse(),
  )
})
test('assist_figure compares a saved worksheet, revises the proposal, then places only an accepted layout', async (t) => {
  const ctx = api(t)
  if (!ctx) return
  const { run, records } = ctx
  const doc = E.validate({ name: 'Trial', w: 1500, h: 1000, things: [], sheets: [list[0]] })
  const { id } = await run('import_figure', { project: doc })
  const initial = await run('assist_figure', { id, question: 'Suggest graphs from my worksheet' })
  assert.equal(initial.graphPlan.sheet, list[0].id)
  assert.equal(initial.graphPlan.project, id)
  assert.ok(!JSON.stringify(initial.graphPlan).includes('Velocity'))
  let proposal = initial
  for (const question of [
    'Use Velocity as response',
    'Only histogram and summary',
    'Move panel 2 first',
    'Use two columns',
    'Use the journal style',
    'Animate the panels',
  ]) {
    proposal = await run('assist_figure', {
      question,
      previousExploration: proposal.graphPlan,
      preview: true,
    })
    assert.ok(proposal.preview.startsWith('data:image/png;base64,'))
    assert.equal(proposal.saved, false)
    assert.equal(proposal.edit.arguments.dryRun, true)
    assert.equal(records.size, 1)
  }
  assert.deepEqual(proposal.graphPlan.roles.values, [3])
  assert.deepEqual(proposal.graphPlan.views, ['summary', 'histogram'])
  assert.deepEqual(proposal.graphPlan.layout, { columns: 2, preset: 'journal', animate: true })
  const again = { question: 'Add scatter', previousExploration: proposal.graphPlan }
  for (const other of [
    { id: 'wrong' },
    { sheet: 'changed' },
    { inputColumns: ['Time (h)'] },
    { skill: 'present' },
    { previousExploration: { ...proposal.graphPlan, revision: 9 } },
    { question: 'Delete everything' },
  ]) {
    await assert.rejects(run('assist_figure', { ...again, ...other }))
    assert.equal(records.size, 1)
  }
  const created = await run(proposal.edit.name, { ...proposal.edit.arguments, dryRun: false })
  const copy = records.get(created.id)
  assert.equal(copy.doc.storyboard.length, 2)
  assert.deepEqual(
    copy.doc.things.filter((v) => v.chart).map((v) => v.chart.link.options.columns),
    [[3], [3]],
  )
  assert.equal(records.get(id).doc.things.length, 0)
})

test('Replicated series, faceted observations and multiple responses use distinct explicit options', async (t) => {
  const ctx = api(t)
  if (!ctx) return
  const source = make(
    ['Time', 'Group', 'Signal', 'Intensity'],
    (i) => [Math.floor(i / 6), 'ABC'[i % 3], 2 + i * 0.4, 6 - i * 0.2],
    36,
  )
  const plan = D.suggest(source)
  const [lines, spread, panels, overlay] = D.choose(plan, ['series', 'spread', 'multiples', 'overlay'])
  assert.deepEqual(spread.options.columns, [0, 1, 2])
  assert.equal(spread.options.error, 'sd')
  assert.equal(lines.options.error, 'none')
  assert.equal(lines.options.showData, true)
  assert.equal(lines.options.connect, true)
  assert.deepEqual(panels.options.columns, [0, 2])
  assert.deepEqual(panels.options.facet.by, [1])
  assert.equal(panels.options.mark, 'points')
  assert.deepEqual(overlay.options.columns, [0, 2, 3])
  assert.equal(overlay.options.mark, 'points')
  for (const opt of [lines, spread, panels, overlay]) {
    const entry = await D.calculate(source, opt, ctx.compute),
      chart = D.graphical(entry)
    assert.ok(A.ScientificDrawing.render(chart).length)
    assert.deepEqual(chart.link.options, opt.options)
    if (opt === spread) {
      const [x, label, n, mean, low, high] = entry.result.tables[0].rows[0]
      assert.deepEqual([x, label, n], [0, 'A', 2])
      assert.ok(Math.abs(mean - 2.6) < 1e-8)
      assert.ok(Math.abs(low - 2.6 + Math.SQRT2 * 0.6) < 1e-8)
      assert.ok(Math.abs(high - 2.6 - Math.SQRT2 * 0.6) < 1e-8)
    }
    if (opt === panels) {
      assert.equal(chart.plot.facets.cells.length, 3)
      assert.equal(chart.style.facetScales, 'fixed')
      assert.equal(chart.style.ratio, 'portrait')
    }
  }
  source.rows[3][2] = ''
  const sparse = D.suggest(source)
  assert.ok(!sparse.options.some((v) => v.id === 'spread'))
  assert.equal(D.choose(sparse, ['multiples'])[0].complete, 35)
  const items = D.draft(source, null, D.draft(source).state, 'Keep only grouped XY and separate plots')
  assert.deepEqual(items.state.views, ['series', 'multiples'])
})

test('The downloadable signal workbook and documented comparison stay linked through a worksheet revision', async (t) => {
  const ctx = api(t)
  if (!ctx) return
  const { run, records } = ctx
  const file = readFileSync(new URL('../docs/downloads/signal-panels.cfpack', import.meta.url))
  const original = A.ProjectPackage.read(file)
  assert.deepEqual(
    original,
    JSON.parse(readFileSync(new URL('../examples/signal-panels.cellfolio', import.meta.url), 'utf8')),
  )
  const { id } = await run('import_figure', { project: original })
  const text = readFileSync(new URL('../docs/mcp.md', import.meta.url), 'utf8')
  const ask = JSON.parse(
    text.split('## Assemble several graphs from one worksheet')[1].split('```json')[1].split('```')[0],
  )
  assert.equal(ask.id, 'PROJECT_ID')
  assert.equal(ask.dryRun, true)
  const out = await run('explore_worksheet', { ...ask, id })
  assert.equal(out.destination, 'board')
  assert.equal(out.panels.length, 4)
  assert.equal(records.size, 1)
  assert.ok(out.preview.startsWith('data:image/png;base64,'))
  const update = await run('edit_worksheet', {
    id,
    action: 'paste',
    sheet: original.sheets[0].id,
    values: [[10.5]],
    at: { row: 0, column: 2 },
  })
  const doc = records.get(update.id).doc
  assert.equal(update.updated.length, 4)
  assert.equal(doc.storyboard.length, 4)
  for (const [index, c] of doc.things.entries())
    if (c.chart) {
      assert.equal(c.chart.link.revision, 2)
      assert.notDeepEqual(c.chart.plot, original.things[index].chart.plot)
    }
  assert.deepEqual(doc.storyboard, original.storyboard)
})
