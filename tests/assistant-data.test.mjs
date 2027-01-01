import assert from 'node:assert/strict'
import test from 'node:test'
import { engine as E, Artboards, Worksheets as W } from '../scripts/common.mjs'
import { scienceService } from '../scripts/science.mjs'
import { service } from '../server/api.mjs'

const A = E.author,
  Q = A.AssistantData
const input = {
  headers: ['Time', 'Change', 'Before', 'After', 'Area'],
  rows: [
    [0, 1.3, 1, 4, 0.2],
    [1, 1.6, 2, 4, 0.3],
    [2, 2.1, 3, 7, 0.4],
    [3, 1.9, 4, 6, 0.2],
    [4, 2.8, 5, 11, 0.3],
  ],
}
const trial = W.asSheet(input, 'Trial', 'trial')
const other = W.asSheet(input, 'Other', 'other')
const cases = [
  ['Plot Change vs Time', 'xy', [0, 1]],
  ['Make a histogram from column Area', 'hist', [4]],
  ['Plot a histogram of Area on sheet Trial', 'hist', [4]],
  ['Run a paired t test on After and Before', 'paired', [3, 2]],
  ['Compare Before and After with a paired t test', 'paired', [2, 3]],
  ['Graph a violin plot of Before and After', 'violin', [2, 3]],
  ['Make a scatterplot of Change against Time', 'xy', [0, 1]],
  ['Plot a line graph of Change vs Time', 'xy', [0, 1]],
  ['Run linear regression of After on Time', 'linear', [0, 3]],
  ['Run a Spearman correlation on Area and Time', 'correlation', [4, 0]],
  ['/plot data:hist using "Area"', 'hist', [4]],
  ['/stats data:paired using "Before" and "After"', 'paired', [2, 3]],
  ['Run a paired t-test using columns D and C', 'paired', [3, 2]],
  ['Plot a raincloud plot of Before, After and Area', 'raincloud', [2, 3, 4]],
]
test('Named variables keep explicit order and y against x maps to the correct axes', () => {
  for (const [text, method, columns] of cases) {
    const task = A.StudioAssistant.route({ question: text })
    assert.ok(task.catalog, text)
    assert.deepEqual(Q.requested(trial, Q.parse(task.raw)), columns, text)
  }
  const sheet = { headers: ['Time (s)', 'Dose and time', 'Mean, intensity', 'A', 'a'] }
  for (const [fields, expected] of [
    ['"Dose and time" and "Mean, intensity"', [1, 2]],
    ['Time (s)', [0]],
    ['time', []],
    ['columns C and A', [2, 0]],
    ['A', []],
    ['“Time (s)” and “Time (s)”', []],
    ['"No match"', []],
  ])
    assert.deepEqual(Q.requested(sheet, { fields }), expected, fields)
  assert.equal(Q.lookup([trial, other], Q.parse('Plot a histogram of Area on worksheet "Trial"')), trial)
  assert.equal(Q.lookup([trial, other], Q.parse('Plot a histogram of Area on worksheet missing')), null)
  assert.equal(Q.lookup([trial, trial], Q.parse('Plot a histogram of Area on sheet Trial')), null)
})

test('All 298 shipped data examples preserve valid bindings or require explicit design settings', async (t) => {
  const sc = scienceService()
  if (!sc) return t.skip('Requires the science worker')
  t.after(() => sc.close())
  const catalog = await sc.run('catalog')
  const seen = new Set()
  for (const book of A.ExampleShelf.search(E, { group: 'data' }).items) {
    const doc = await E.readExample(book.id)
    const pages = Artboards.records(doc)
    for (const record of A.ExampleShelf.search(E, { id: book.id }).items[0].entries) {
      const o = pages[record.page - 1].things.find((o) => o.id === record.object)
      const link = o.chart.link
      const sheet = doc.sheets.find((t) => t.id === link.sheet)
      const method = catalog.methods.find((row) => row.id === link.method)
      const plan = Q.plan(catalog, method.id, sheet, { fields: '' }, link.options, link.options.columns)
      if (method.settingsOnly) assert.match(plan.issue, /design/)
      else {
        assert.equal(plan.issue, '', method.id)
        assert.ok(plan.columns.length >= method.min && plan.columns.length <= method.max)
        if (link.options.columns) assert.deepEqual(plan.options.columns, link.options.columns)
      }
      seen.add(method.id)
    }
  }
  assert.equal(seen.size, catalog.methods.length)
})

test('MCP chat uses the selected worksheet, produces the same plot or table and never writes an intermediate revision', async (t) => {
  const sc = scienceService()
  if (!sc) return t.skip('Requires the science worker')
  t.after(() => sc.close())
  const store = new Map()
  const run = service(
    E,
    { write: (r) => store.set(r.id, structuredClone(r)), read: (key) => structuredClone(store.get(key)) },
    'cellfolio://studio',
    sc,
  ).execute
  const { id } = await run('import_figure', {
    project: { name: 'Paired measurements', w: 1150, h: 700, things: [], sheets: [trial, other] },
  })
  const ask = (question, more = {}) =>
    run('assist_figure', { question, id, useModel: false, preview: true, ...more })
  for (const [q, method, columns] of cases) {
    const reply = await ask(q, { sheet: trial.id })
    assert.equal(reply.analysis?.method, method, q)
    assert.deepEqual(
      reply.analysis.columns,
      columns.map((i) => input.headers[i]),
      q,
    )
    const call = reply.tools[0].analyze
    assert.deepEqual(call.arguments.options.columns, columns)
    assert.equal(call.arguments.dryRun, true)
    assert.equal(reply.saved, false)
    assert.match(reply.preview, /^data:image\/png;base64,/)
    const dry = await run(call.name, { ...call.arguments, preview: true })
    assert.equal(reply.preview, dry.preview, q)
    assert.equal(store.size, 1)
  }
  const q = 'Run a paired t test'
  const a = await ask(q, { sheet: trial.id, inputColumns: ['After', 'Before'] })
  assert.equal(a.analysis.table.name, 'Paired t test')
  assert.equal(a.analysis.table.values[0][0], 3.4)
  assert.equal(a.analysis.shown.kind, 'table')
  const otherOrder = await ask(q + ' on Before and After', { sheet: trial.id })
  assert.equal(otherOrder.analysis.table.values[0][0], -3.4)
  const missing = await ask('Plot a histogram of Missing', { sheet: trial.id })
  assert.equal(missing.analysis, undefined)
  assert.ok(missing.tools[0].inputs.issue)
  assert.equal(missing.tools[0].analyze, undefined)
  for (const [request, more] of [
    [q, {}],
    [q, { sheet: trial.id }],
    [q + ' on After and Before', { sheet: trial.id, inputColumns: ['Before', 'After'] }],
    [q + ' on After and Before from sheet Other', { sheet: trial.id }],
    ['Run an ANOVA', { sheet: trial.id }],
  ]) {
    const denied = await ask(request, more)
    assert.ok(!denied.analysis && !denied.preview)
  }
  await assert.rejects(ask(q, { sheet: trial.id, inputColumns: ['Area', 'Area'] }), /distinct/)
  await assert.rejects(ask(q, { sheet: trial.id, inputColumns: ['No match', 'After'] }), /headings/)
  await assert.rejects(ask('Build DNA → RNA', { sheet: trial.id }), /graph/)
  assert.equal(store.size, 1)
  const call = a.tools[0].analyze
  const saved = await run(call.name, { ...call.arguments, dryRun: false })
  const layer = store.get(saved.id).doc.things.at(-1)
  assert.equal(layer.chart.link.sheet, trial.id)
  assert.equal(layer.chart.link.method, 'paired')
  assert.equal(layer.chart.table.rows[0][0], 3.4)
  assert.deepEqual(layer.chart.link.options.columns, [3, 2])
  const another = await ask('Plot a histogram of Area', { id: saved.id, ids: [layer.id] })
  assert.equal(another.tools[0].inputs.sheet, trial.id)
  assert.equal(store.size, 2)
})
