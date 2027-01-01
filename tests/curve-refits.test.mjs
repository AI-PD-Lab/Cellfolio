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
