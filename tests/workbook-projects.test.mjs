import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
import { scienceService } from '../scripts/science.mjs'
import { readFileSync } from 'node:fs'
import { zipSync, strToU8 } from 'fflate'
const parts = JSON.parse(readFileSync(new URL('./fixtures/workbook.json', import.meta.url)))
const zipped = (obj = parts) =>
  Buffer.from(
    zipSync(
      Object.fromEntries(
        Object.entries(obj).map(([k, v]) => [k, strToU8(typeof v === 'string' ? v : JSON.stringify(v))]),
      ),
    ),
  )

const P = E.author.WorkbookProjects
const file = (src) => ({ format: 'prism', bytes: zipped(src).toString('base64') })
const api = (t) => {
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
  const read = (id) => records.get(id).doc
  const importBook = (project, rest = {}) =>
    run('edit_worksheet', { action: 'import', file: file(), project, ...rest })
  return { run, importBook, read, records }
}
const graphs = (d) => d.things.filter((o) => o.chart).map((o) => o.chart)
test('Check values compares raw numbers, skips missing or ambiguous fields and flags differences', () => {
  const path = 'welchTTestModel / welchTTest / '
  const values = [
    [path + 'pValue / value', 1e-21],
    [path + 'df', 9],
    [path + 't', 7],
    [path + 't', 7],
  ]
  const got = P.compare(
    { record: { results: values } },
    { method: 'welch', tables: [{}, { headers: ['df', 't', 'p'], rows: [[9, 7, 1e-22]] }] },
  )
  assert.deepEqual(
    got.map((o) => [o.field, o.agrees]),
    [
      ['df', true],
      ['p', false],
    ],
  )
})
test('Compressed project imports are reversible, bounded and never infer missing links', async (t) => {
  const app = api(t)
  if (!app) return
  const { run, importBook, records } = app
  const inv = await run('read_worksheet', { ...file(), listOnly: true, includeResults: true })
  assert.deepEqual(inv.project.layouts[0].graphs, [0, 1, 2])
  assert.deepEqual(P.plan(inv, { layout: 0, graphs: [2, 4] }).request.indices, [0, 5, 1, 2, 3])
  assert.equal(inv.project.analyses[1].model, 'User curve')
  for (const choice of [
    { graphs: [3] },
    { layout: 2 },
    { analyses: [1] },
    { sheets: [-1] },
    { graphs: [1, 1] },
    { graphs: [0, 1, 2, 4, 5], analyses: [0, 2, 3, 4] },
    { analyses: [0], custom: 'code' },
    { layout: 0, arrange: { columns: 5 } },
  ]) {
    assert.throws(() => P.plan(inv, choice))
  }
  await assert.rejects(importBook({ analyses: [1] }, { dryRun: false }), /cannot be repeated/)
  await assert.rejects(importBook({ graphs: [3] }, { dryRun: false }), /No recorded/)
  await assert.rejects(
    importBook({ graphs: [0] }, { file: { ...file(), indices: [0] } }),
    /project to select/,
  )
  const draft = await importBook(
    {
      layout: 0,
      analyses: [0, 2],
      records: [0, 1],
      arrange: { destination: 'fit', arrangement: 'feature' },
    },
    { preview: true },
  )
  assert.equal(draft.dryRun, true)
  assert.match(draft.preview, /^data:image\/png/)
  assert.equal(draft.outputs.length, 7)
  assert.deepEqual(draft.project.find((v) => v.analysis === 0).options.columns, [2, 0])
  assert.equal(draft.project.flatMap((v) => v.checks || []).filter((v) => v.agrees).length, 5)
  assert.equal(records.size, 0)
  const changed = structuredClone(parts)
  changed['analyses/test/results.json'].content.welchTTestModel.welchTTest.pValue.value = 0.56
  const mismatch = await importBook({ analyses: [0] }, { file: file(changed) })
  assert.ok(mismatch.notes.some((n) => n.includes('differences')))
  assert.equal(mismatch.project[0].checks.find((c) => c.field === 'p').agrees, false)
})
test('Round-trip mixed layouts, refresh observations and preserve archived values and curves', async (t) => {
  const app = api(t)
  if (!app) return
  const { run, importBook, read } = app
  const out = await importBook(
    {
      layout: 0,
      analyses: [0, 2],
      records: [0, 1],
      arrange: { destination: 'fit', arrangement: 'feature', slices: true, animate: true },
    },
    { dryRun: false },
  )
  const original = read(out.id)
  const dict = graphs(original)
  assert.equal(dict.length, 7)
  assert.equal(original.slices.length, 7)
  assert.equal(original.storyboard.length, 7)
  assert.equal(original.sheets.length, 7)
  assert.deepEqual(graphs(E.validate(JSON.parse(JSON.stringify(original)))), dict)
  const graph = dict.find((v) => v.composition)
  assert.equal(graph.composition.series.at(-1).name, 'Saved · Fit')
  assert.equal(graph.style.tones[0].color, graph.style.tones[1].color)
  assert.equal(graph.style.tones.at(-1).pattern, 'dash')
  assert.equal(graph.plot.series[0].points[3][1], 2.55)
  const changed = await run('edit_worksheet', {
    id: out.id,
    sheet: out.sheet,
    action: 'paste',
    at: { row: 1, column: 1 },
    values: [[61]],
  })
  const next = read(changed.id)
  const plot = graphs(next).find((v) => v.composition).plot
  assert.notDeepEqual(plot.series[0], graph.plot.series[0])
  assert.deepEqual(plot.series.at(-1), graph.plot.series.at(-1))
  const stats = out.project.find((v) => v.analysis === 0)
  const update = await run('edit_worksheet', {
    id: changed.id,
    sheet: stats.sheet,
    action: 'paste',
    at: { row: 0, column: 0 },
    values: [[7]],
  })
  const again = read(update.id)
  assert.notDeepEqual(
    graphs(again).find((c) => c.link?.method === 'welch' && c.table).table,
    dict.find((c) => c.link?.method === 'welch' && c.table).table,
  )
  assert.deepEqual(
    again.sheets.filter((s) => s.origin.startsWith('Saved')),
    original.sheets.filter((s) => s.origin.startsWith('Saved')),
  )
  const result = await run('export_figure', { id: update.id, format: 'pdf' })
  assert.equal(result.rasterLayers, 0)
  const cells = await importBook({ records: [0, 1] }, { dryRun: false, id: update.id })
  assert.equal(graphs(read(cells.id)).length, 7)
  const all = read(cells.id).sheets
  assert.equal(new Set(all.map((s) => s.name)).size, all.length)
})
test('Group and survival calculations share linked long sheets and preserve prior boards', async (t) => {
  const app = api(t)
  if (!app) return
  const { run, importBook, read } = app
  const old = await importBook({ graphs: [2] }, { dryRun: false })
  const choices = { graphs: [4, 5], analyses: [3, 4] }
  await assert.rejects(
    importBook({ ...choices, arrange: { destination: 'fit' } }, { id: old.id }),
    /preserve existing/,
  )
  const result = await importBook(choices, { id: old.id, dryRun: false })
  const doc = read(result.id)
  assert.equal(E.author.Artboards.records(doc).length, 2)
  assert.equal(doc.sheets.filter((t) => t.source?.method === 'reshape').length, 2)
  assert.deepEqual(
    result.project.map((o) => o.method),
    ['grouped_values', 'survival', 'factorial', 'survival'],
  )
  assert.equal(result.project[0].sheet, result.project[2].sheet)
  assert.equal(result.project[1].sheet, result.project[3].sheet)
  const updated = await run('edit_worksheet', {
    action: 'paste',
    sheet: result.sheet,
    id: result.id,
    at: { row: 0, column: 3 },
    values: [[9]],
  })
  assert.ok(updated.updated.length >= 4)
  assert.equal(read(updated.id).sheets.find((v) => v.id === result.project[0].sheet).rows[2][2], 9)
  assert.equal(graphs(read(old.id)).length, 1)
})
