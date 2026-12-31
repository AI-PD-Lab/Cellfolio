import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
import { scienceService } from '../scripts/science.mjs'
const { ResultPages: P, FigurePanels: F, Artboards: B, Worksheets: W } = E.author
const basic = () =>
  E.validate({
    name: 'Trial',
    w: 1280,
    h: 840,
    things: [],
    sheets: [
      W.asSheet(
        {
          headers: ['X', 'Y'],
          rows: [
            [1, 2],
            [2, 5],
            [3, 4],
          ],
        },
        'Variables',
        'input',
      ),
    ],
  })
const result = {
  method: 'xy',
  title: 'Test',
  plots: ['Observed', 'Fitted', 'Residuals'].map((title) => ({
    title,
    x: 'X',
    y: 'Y',
    series: [
      {
        name: 'values',
        shape: 'line',
        points: [
          [1, 2],
          [2, 5],
          [3, 4],
        ],
      },
    ],
  })),
  tables: [
    {
      name: 'Details',
      headers: ['A', 'B'],
      rows: [
        [1, 2],
        [3, 4],
      ],
    },
  ],
}
const choices = [
  { kind: 'plot', index: 0 },
  { kind: 'plot', index: 1 },
  { kind: 'plot', index: 2 },
  { kind: 'table', index: 0 },
]
const graphs = (doc) => doc.things.filter((v) => v.chart)
function page(input = basic(), outputs = choices, layout = {}, preview = false) {
  return P.build(E, input, input.sheets[0], result, { columns: [0, 1] }, outputs, layout, preview)
}
test('Page geometry, panel labels and named outputs survive a project round trip', () => {
  const base = basic(),
    saved = structuredClone(base)
  for (const arrangement of ['grid', 'row', 'feature', 'banner', 'stack']) {
    const layout = {
      arrangement,
      labels: 'upper',
      start: 2,
      destination: 'board',
      animate: true,
      slices: true,
      frames: true,
    }
    const p = page(base, choices, layout, true)
    const built = page(base, choices, layout)
    const doc = E.validate(JSON.parse(JSON.stringify(built.doc)))
    assert.equal(B.records(doc).length, 2)
    assert.equal(doc.sheets.length, 1)
    assert.equal(doc.storyboard.at(-1).layers.length, doc.things.length)
    assert.equal(doc.slices.length, 4)
    assert.deepEqual(
      built.panels.map((v) => v.letter),
      ['B', 'C', 'D', 'E'],
    )
    assert.deepEqual(
      built.panels.map((v) => v.box),
      p.panels.map((v) => v.box),
    )
    assert.deepEqual(
      graphs(p.doc).map((v) => [v.w, v.h, v.x, v.y]),
      graphs(doc).map((v) => [v.w, v.h, v.x, v.y]),
    )
    assert.deepEqual(
      graphs(doc).map((v) => v.chart.link.outputName),
      ['Observed', 'Fitted', 'Residuals', 'Details'],
    )
    assert.deepEqual(
      built.outputs.map((v) => v.object),
      graphs(doc).map((v) => v.id),
    )
    assert.ok(graphs(doc).every((o) => o.chart.link.sheet === 'input' && o.chart.style.fill === 'solid'))
    const later = F.build(E, { labels: 'lower', gap: 12 }, undefined, doc)
    assert.deepEqual(
      later.panels.map((v) => v.id),
      built.panels.map((v) => v.id),
    )
    assert.deepEqual(base, saved)
  }
})
test('Named conditional outputs follow reordering and fail closed on missing or ambiguous results', async () => {
  const { doc } = page()
  const prior = structuredClone(doc)
  doc.sheets[0].revision = 2
  let calls = 0
  const swap = { ...result, plots: [...result.plots].reverse() }
  const out = await W.refresh(doc, async () => {
    calls++
    return swap
  })
  assert.equal(calls, 1)
  assert.deepEqual(
    graphs(out.doc).map((v) => v.chart.link.index),
    [2, 1, 0, 0],
  )
  assert.deepEqual(
    graphs(out.doc).map((v) => v.chart.link.outputName),
    ['Observed', 'Fitted', 'Residuals', 'Details'],
  )
  for (const plots of [result.plots.slice(1), [...result.plots, result.plots[0]]]) {
    await assert.rejects(
      W.refresh(doc, async () => ({ ...result, plots })),
      /Observed.*missing or ambiguous/,
    )
  }
  assert.deepEqual(doc.things, prior.things)
})
test('Page validation keeps manual placements separate and reports visible table subsets', () => {
  const d = page().doc
  assert.throws(() => page(d, choices, { destination: 'page' }), /preserve/)
  assert.equal(page(d).destination, 'board')
  for (const layout of [
    { arrangement: 'unknown' },
    { columns: 0 },
    { columns: 5 },
    { columns: 2, arrangement: 'row' },
    { labels: 'Roman' },
    { gap: 1500 },
    { preset: 'invalid' },
    { danger: true },
  ])
    assert.throws(() => page(basic(), choices, layout))
  for (const detail of [
    { kind: 'worksheet' },
    { kind: 'plot', target: 'a' },
    { kind: 'plot', box: {} },
    { kind: 'plot', link: false },
    { kind: 'plot', index: 5 },
    { kind: 'plot', style: { unrecognized: 1 } },
  ])
    assert.throws(() => page(basic(), [detail]))
  assert.throws(() => page(basic(), []))
  assert.throws(() => page(basic(), Array(13).fill(choices[0])))
  assert.throws(() => page(basic(), Array(9).fill(choices[0]), { arrangement: 'row' }))
  const t = page(basic(), [{ kind: 'table', style: { title: 'Selected', startRow: 1, rowCount: 1 } }])
  assert.match(t.warnings[0], /Selected shows a subset/)
  assert.equal(graphs(t.doc)[0].chart.table.rows.length, 2)
  assert.equal(graphs(t.doc)[0].chart.link.outputName, 'Details')
  assert.equal(graphs(t.doc)[0].chart.title, 'Selected')
})
test('Desktop MCP can preview, assemble, revise and export a page from a single candidate analysis', async (t) => {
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
  const args = {
    method: 'curve_set',
    example: true,
    options: { fitChecks: 'all', curvePairs: 'all', reviewCurve: 3 },
    layout: { collection: 'curves', slices: true, animate: true },
    preview: true,
  }
  const draft = await run('analyze_figure', { ...args, dryRun: true })
  assert.match(draft.preview, /^data:image\/png/)
  assert.equal(records.size, 0)
  assert.ok(draft.analysis.collections.some((o) => o.id === 'diagnostics'))
  assert.deepEqual(
    draft.outputs.map((v) => v.kind),
    ['plot', 'plot', 'plot', 'table'],
  )
  for (const extra of [
    { pair: true },
    { layout: { collection: 'none' } },
    { outputs: choices },
    { layout: {}, outputs: [{ kind: 'worksheet' }] },
  ])
    await assert.rejects(run('analyze_figure', { ...args, ...extra }))
  assert.equal(records.size, 0)
  const first = await run('analyze_figure', args)
  const saved = records.get(first.id).doc
  const second = await run('analyze_figure', {
    id: first.id,
    method: args.method,
    sheet: first.sheet,
    options: args.options,
    layout: { collection: 'diagnostics', preset: 'journal' },
  })
  const d = records.get(second.id).doc
  assert.deepEqual(B.records(d)[0].things, saved.things)
  assert.equal(d.sheets.length, 1)
  assert.equal(graphs(d).length, 4)
  const edit = await run('edit_worksheet', {
    id: second.id,
    action: 'paste',
    sheet: first.sheet,
    values: [[5.3]],
    at: { row: 1, column: 1 },
  })
  assert.equal(edit.updated.length, 8)
  const updated = records.get(edit.id).doc
  assert.ok(
    B.items(updated)
      .filter((o) => o.chart)
      .every((v) => v.chart.link.revision === 2),
  )
  assert.notDeepEqual(graphs(updated)[0].chart.plot, graphs(d)[0].chart.plot)
  assert.deepEqual(records.get(first.id).doc, saved)
  const svg = await run('export_figure', { id: edit.id, format: 'svg' })
  assert.ok(JSON.stringify(svg).length > 500)
  const { id } = await run('open_example', { example: 'fit-results', dryRun: false })
  const example = records.get(id).doc
  assert.equal(B.records(example).length, 3)
  assert.equal(example.sheets.length, 1)
  const changed = await run('edit_worksheet', {
    id,
    action: 'paste',
    sheet: example.sheets[0].id,
    at: { row: 1, column: 1 },
    values: [[6.45]],
  })
  assert.equal(changed.updated.length, 12)
  const redrawn = records.get(changed.id).doc
  assert.ok(
    B.items(redrawn)
      .filter((o) => o.chart)
      .every((v) => v.chart.link.revision === 2),
  )
  const pdf = await run('export_figure', {
    id: changed.id,
    format: 'pdf',
    boards: B.records(example).map((v) => v.id),
  })
  assert.equal(pdf.pages, 3)
  assert.equal(pdf.rasterLayers, 0)
})
