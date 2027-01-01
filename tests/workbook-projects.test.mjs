import test from 'node:test'
import { workbookArtwork, workbookCurves, workbookEvents } from './workbook-artwork.mjs'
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
test('Saved drawings bind by graph identity, preserve labels and positions and remain editable in MCP', async (t) => {
  const env = api(t)
  if (!env) return
  const { run, importBook, read } = env
  const source = { format: 'prism', bytes: workbookArtwork().toString('base64') }
  const inv = await run('read_worksheet', { ...source, includeResults: true, listOnly: true })
  const { graphs: links, layouts } = inv.project
  assert.equal(links[0].drawing.labels.x.text, 'Time (h)')
  assert.equal(links[1].drawing.labels.x, undefined)
  assert.equal(links[2].drawing.labels.y.text, 'Rate (µm/h)')
  assert.equal(links[0].drawing.labels.title.points, 15)
  assert.deepEqual(links[0].drawing.axes.y, { min: 0, max: 12, step: 3 })
  assert.deepEqual(
    layouts[0].drawing.panels.map((b) => b.graph),
    [2, 0, 1],
  )
  for (const opt of [
    { layout: 0, sourceRanges: 'all' },
    { layout: 0, sourceLabels: 1 },
    { layout: 0, graphs: [4], sourceLayout: true },
    { graphs: [0], sourceLayout: true },
  ]) {
    assert.throws(() => P.plan(inv, opt))
  }
  const project = {
    layout: 0,
    sourceType: true,
    sourceLegend: true,
    sourceRanges: 'safe',
    arrange: { destination: 'fit', frames: true, slices: true },
  }
  const live = await importBook(project, { file: source, dryRun: false })
  const d = E.validate(JSON.parse(JSON.stringify(read(live.id)))),
    charts = graphs(d)
  assert.equal(d.panelLayout.settings.manual, true)
  assert.equal(d.slices.length, 3)
  assert.deepEqual([d.w, d.h], [1440, 1800])
  assert.deepEqual(
    charts.map((c) => c.title),
    ['Relative signal', 'Final intensity', 'Change in signal'],
  )
  assert.equal(charts[0].style.y, 'Response (a.u.)')
  assert.equal(charts[0].style.titleSize, 20)
  assert.equal(charts[0].style.xMax, 6)
  assert.equal(charts[2].style.yStep, 3)
  assert.equal(charts[2].style.tones[0].name, 'Rate')
  assert.equal(charts[1].style.x, undefined)
  assert.ok(charts.every((c) => c.link || c.composition))
  const [a, b, c] = live.positions
  assert.ok(a.y < b.y && b.y === c.y && b.x < c.x && a.w > 2 * b.w)
  const saved = d.panelLayout.panels.map((p) => ({ id: p.id, slot: { ...p.slot } }))
  const moved = structuredClone(saved)
  moved[2].slot.x -= 0.01
  const reflow = await run('assemble_panels', {
    id: live.id,
    panels: moved,
    manual: true,
    labels: 'upper',
    slices: true,
  })
  assert.notEqual(live.id, reflow.id)
  assert.equal(read(live.id).slices[2].x, c.x)
  const movedDoc = read(reflow.id)
  assert.ok(Math.abs(reflow.panels[2].box.x - (c.x - 14.4)) < 1e-8)
  assert.equal(movedDoc.slices[2].x, reflow.panels[2].box.x)
  assert.equal(graphs(movedDoc)[2].style.y, 'Rate (µm/h)')
  await assert.rejects(
    run('assemble_panels', {
      id: live.id,
      manual: true,
      panels: saved.map((v) => ({ ...v, slot: { x: 0.5, y: 0, w: 0.9, h: 0.8 } })),
    }),
    /inside the page/,
  )
  const grid = await run('assemble_panels', { id: reflow.id, manual: false, columns: 3 })
  assert.equal(read(grid.id).panelLayout.settings.manual, undefined)
  assert.equal(read(reflow.id).panelLayout.settings.manual, true)
  const reset = await importBook(
    { layout: 0, sourceLabels: false, sourceLayout: false },
    { file: source, dryRun: false },
  )
  const original = graphs(read(reset.id))
  assert.equal(reset.positions, undefined)
  assert.equal(original[0].title, 'Signal trajectory')
  assert.equal(original[0].style.xMax, undefined)
})
test('Unsafe clipping is opt-in. Unsupported or incomplete drawings keep the worksheet links.', async (t) => {
  const env = api(t)
  if (!env) return
  const { run, importBook, read } = env
  const source = { format: 'prism', bytes: workbookArtwork({ limit: 3 }).toString('base64') }
  for (const mode of ['safe', 'saved']) {
    const live = await importBook({ graphs: [0], sourceRanges: mode }, { file: source, dryRun: false })
    assert.equal(graphs(read(live.id))[0].style.yMax, mode === 'saved' ? 3 : undefined)
    assert.ok(live.project[0].drawing.outside.includes('y'))
    assert.match(live.notes.join(' '), mode === 'saved' ? /can hide values/ : /Automatic limits/)
  }
  const broken = workbookArtwork({
    change(files) {
      files['graphs/first/data.bin'] = files['graphs/first/data.bin'].subarray(0, 125)
      files['graphs/third/data.bin'].writeUInt32LE(0xffffffff, 10)
      files['layouts/page/data.bin'] = Buffer.from('PCFFGRA4invalid')
    },
  })
  const file = { format: 'prism', bytes: broken.toString('base64') }
  const list = await run('read_worksheet', { ...file, includeResults: true, listOnly: true })
  assert.equal(list.project.graphs[0].drawing, undefined)
  assert.equal(list.project.graphs[2].drawing, undefined)
  assert.equal(list.project.layouts[0].drawing, undefined)
  assert.match(list.notes.join(' '), /Skipped 2/)
  const fallback = await importBook({ layout: 0 }, { file, dryRun: false })
  assert.equal(graphs(read(fallback.id)).length, 3)
  assert.equal(read(fallback.id).panelLayout.settings.manual, undefined)
})

const curvesFile = (change) => ({ format: 'prism', bytes: workbookCurves(change).toString('base64') })
test('Refit in a saved layout uses linked individual observations and validates checks by original series ID', async (t) => {
  const env = api(t)
  if (!env) return
  const { run, importBook, read, records } = env
  const file = curvesFile()
  const b = await run('read_worksheet', { ...file, includeResults: true, listOnly: true })
  const p = b.project
  assert.equal(p.graphs[0].refitAnalysis, 1)
  assert.equal(P.linkedFit(b, p.graphs[0]), 1)
  assert.equal(P.linkedFit(b, p.graphs[1]), undefined)
  assert.equal(p.analyses[1].proposal.method, 'fit_series')
  assert.equal(p.analyses[1].record, undefined)
  const project = {
    layout: 0,
    refit: [0],
    sourceLegend: true,
    records: [1],
    sourceRanges: 'safe',
    arrange: { destination: 'fit', slices: true, frames: true },
  }
  const trial = await importBook(project, { file, preview: true })
  assert.equal(records.size, 0)
  assert.equal(trial.dryRun, true)
  const item = trial.project.find((o) => o.refit)
  assert.equal(item.analysis, 1)
  assert.ok(item.drawing.applied.includes('legend'))
  assert.equal(item.snapshot, false)
  assert.equal(item.options.curveWidth, 3)
  assert.equal(item.options.equation, 'hill4')
  assert.equal(item.checks.length, 16)
  assert.ok(item.checks.every((c) => c.agrees))
  assert.equal(item.checks.find((v) => v.field === 'Reference · df').calculated, 25)
  assert.equal(item.checks.find((v) => v.field === 'Sample · df').calculated, 24)
  assert.equal(item.checks.find((v) => v.field === 'Sample · h (converted)').saved, 1.7)
  const v = await importBook(project, { file, dryRun: false })
  const d = E.validate(JSON.parse(JSON.stringify(read(v.id))))
  const trace = (o) =>
    graphs(o)[0]
      .plot.series.filter((p) => p.shape === 'line')
      .map((p) => p.points)
  const chart = graphs(d)[0]
  assert.deepEqual(
    chart.style.tones.map((o) => o.name),
    ['Reference', 'Sample'],
  )
  assert.equal(chart.title, 'Relative signal')
  assert.equal(chart.link.method, 'fit_series')
  assert.equal(d.panelLayout.settings.manual, true)
  assert.equal(d.slices.length, 3)
  const orig = trace(d)
  const revised = await run('edit_worksheet', {
    id: v.id,
    action: 'paste',
    sheet: chart.link.sheet,
    at: { row: 0, column: 1 },
    values: [[1.6]],
  })
  const now = read(revised.id)
  assert.notDeepEqual(trace(now)[0], orig[0])
  assert.deepEqual(trace(now)[1], orig[1])
  assert.deepEqual(trace(read(v.id)), orig)
  const snapshots = (doc) => doc.sheets.filter((s) => s.name.startsWith('Saved'))
  assert.equal(snapshots(d).length, 2)
  assert.deepEqual(snapshots(d), snapshots(now))
  const pair = await importBook({ analyses: [1], output: 'both' }, { file, dryRun: false })
  const linked = graphs(read(pair.id))
  assert.equal(linked[1].table.rows.length, 8)
  assert.deepEqual(
    linked.map((x) => x.link.method),
    ['fit_series', 'fit_series'],
  )
  assert.deepEqual(linked[0].plot.series, chart.plot.series)
})
test('Stored lines stay fixed by default, with no silent model guessing or partial graph replacement', async (t) => {
  const env = api(t)
  if (!env) return
  const { run, importBook, read } = env
  const file = curvesFile()
  const original = await importBook({ graphs: [0] }, { file, dryRun: false })
  assert.ok(graphs(read(original.id))[0].composition)
  assert.equal(original.project[0].snapshot, true)
  for (const param of [
    { graphs: [0], refit: [1] },
    { graphs: [1], refit: [0] },
    { graphs: [0], refit: [0, 0] },
  ]) {
    await assert.rejects(importBook(param, { file }))
  }
  for (const [mutate, proposal] of [
    [(_, p) => (p.method.weighting.type = 'OTHER'), false],
    [(_, p) => (p.model.equation.definition = 'Y=custom(X)'), false],
    [(_, p) => (p.model.constraints = { Top: 20 }), false],
    [(parts) => (parts['graphs/first/sheet.json'].inputDataSets = ['b', 'a', 'yfit', 'y2']), true],
    [(parts) => (parts['graphs/first/sheet.json'].inputDataSets = ['a', 'b', 'yfit']), true],
    [(parts) => (parts['analyses/fit/results.json'].content.status.error = 'ERROR'), true],
  ]) {
    const changed = curvesFile(mutate)
    const b = await run('read_worksheet', { ...changed, includeResults: true, listOnly: true })
    assert.equal(b.project.graphs[0].refitAnalysis, undefined)
    assert.equal(!!b.project.analyses[1].proposal, proposal)
    await assert.rejects(importBook({ graphs: [0], refit: [0] }, { file: changed }), /compatible/)
  }
  const different = curvesFile(
    (_, p, models) => (models.first.value.parameters.Bottom.entry.value.estimate = 42),
  )
  const diff = await importBook({ graphs: [0], refit: [0] }, { file: different })
  const flagged = diff.project[0].checks.filter((o) => !o.agrees)
  assert.equal(flagged.length, 1)
  assert.equal(flagged[0].field, 'Reference · Bottom')
  assert.match(diff.notes.join(' '), /Check differences/)
})
const survivalFile = (change, opts) => ({
  format: 'prism',
  bytes: workbookEvents(change, opts).toString('base64'),
})
const survivalLayout = {
  layout: 0,
  refit: [0],
  sourceRanges: 'safe',
  sourceLegend: true,
  arrange: { destination: 'fit', frames: true, slices: true },
}
test('Recalculate an archived survival graph with the original risk groups, censor marks, percentages and both tests', async (t) => {
  const env = api(t)
  if (!env) return
  const { run, importBook, read, records } = env
  const file = survivalFile()
  const inv = await run('read_worksheet', { ...file, includeResults: true, listOnly: true })
  const { graphs: links, analyses } = inv.project
  assert.equal(links[0].refitAnalysis, 4)
  assert.equal(analyses[4].survivalScale, 100)
  assert.equal(analyses[4].proposal.options.scoreWeights, 'standard')
  assert.equal(P.linkedFit(inv, links[0]), 4)
  const trial = await importBook(survivalLayout, { file, preview: true })
  assert.equal(records.size, 0)
  const panel = trial.project[0]
  assert.equal(panel.checks.length, 26)
  assert.ok(panel.checks.every((v) => v.agrees))
  assert.equal(panel.checks.find((v) => v.field === 'Group A · Median').saved, 5)
  assert.equal(panel.checks.find((v) => v.field === 'Group B · Median').saved, 7)
  assert.ok(panel.checks.some((v) => v.field === 'Gehan–Breslow χ²' && v.saved === 0.675))
  const live = await importBook(survivalLayout, { file, dryRun: false })
  const d = E.validate(JSON.parse(JSON.stringify(read(live.id)))),
    c = graphs(d)[0]
  assert.equal(c.link.method, 'survival')
  assert.equal(c.style.yFormat, 'percent')
  assert.deepEqual([c.style.yMax, c.style.yMin, c.style.yStep], [1, 0, 0.25])
  assert.deepEqual(
    c.plot.series.map((o) => o.shape),
    ['step', 'censor', 'step', 'censor'],
  )
  assert.deepEqual(
    c.style.tones.map((o) => o.name),
    ['Arm I', 'Arm II'],
  )
  assert.deepEqual(
    c.plot.risk.map((o) => o.name),
    ['Group A', 'Group B'],
  )
  const svg = await run('export_figure', { id: live.id, format: 'svg' })
  assert.equal((svg.resource.text.match(/>Arm I</g) || []).length, 2)
  assert.equal((svg.resource.text.match(/>Arm II</g) || []).length, 2)
  assert.match(svg.resource.text, />100%<\//)
  const event = d.sheets.find((o) => o.id === c.link.sheet)
  assert.equal(event.source.method, 'reshape')
  assert.equal(event.rows.length, 12)
  const edited = await run('edit_worksheet', {
    id: live.id,
    sheet: event.source.sheet,
    action: 'paste',
    at: { row: 0, column: 2 },
    values: [[0]],
  })
  const next = read(edited.id),
    after = graphs(next)[0]
  assert.equal(after.style.yFormat, 'percent')
  assert.deepEqual(after.plot.risk[0], c.plot.risk[0])
  assert.notDeepEqual(after.plot.risk[1], c.plot.risk[1])
  const saved = (d) => d.sheets.filter((s) => s.name.startsWith('Saved'))
  assert.equal(saved(d).length, 1)
  assert.deepEqual(saved(d), saved(next))
  assert.deepEqual(read(live.id).things, d.things)
  const plain = await importBook({ graphs: [0] }, { file, dryRun: false })
  assert.ok(plain.project[0].snapshot)
  assert.ok(!read(plain.id).sheets.some((s) => s.source))
  const both = await importBook({ analyses: [4] }, { file, dryRun: false })
  assert.deepEqual(both.project[0].outputNames.at(-1), 'Weight sensitivity')
})
test('Coded event sheets keep the original numbers through refresh and only accept declared values', async (t) => {
  const env = api(t)
  if (!env) return
  const { run, importBook, read } = env
  for (const [event, censor] of [
    [0, 1],
    [5, -2],
  ]) {
    const file = survivalFile(null, { event, censor, scale: 1 })
    const rebuilt = await importBook(survivalLayout, { file, dryRun: false })
    const d = read(rebuilt.id),
      c = graphs(d)[0]
    assert.equal(c.style.yFormat, undefined)
    assert.equal(c.style.yMax, 1)
    assert.ok(rebuilt.project[0].checks.every((o) => o.agrees))
    const e = d.sheets.find((o) => o.source?.method === 'reshape')
    const s = d.sheets.find((o) => o.id === e.source.sheet)
    assert.equal(s.rows[0][2], event)
    assert.equal(e.rows[0][1], 1)
    assert.equal(e.rows.find((o) => o[3] === 4)[1], 0)
    const revised = await run('edit_worksheet', {
      id: rebuilt.id,
      sheet: s.id,
      action: 'paste',
      at: { row: 0, column: 2 },
      values: [[censor]],
    })
    assert.equal(read(revised.id).sheets.find((o) => o.id === e.id).rows[0][1], 0)
    await assert.rejects(
      run('edit_worksheet', {
        id: rebuilt.id,
        sheet: s.id,
        action: 'paste',
        at: { row: 0, column: 2 },
        values: [[42]],
      }),
      /Status/,
    )
  }
})
test('Reject partial survival sources, duplicate links and ambiguous scales, and report differences at each time', async (t) => {
  const env = api(t)
  if (!env) return
  const { run, importBook, records } = env
  for (const change of [
    (p) => (p['analyses/survive/sheet.json'].isAllDataAnalyzed = false),
    (p) => (p['analyses/survive/parameters.json'].content.graph.errorBars = 'SD'),
    (p) => (p['analyses/survive/parameters.json'].content.calc.probabilityAs = 'UNKNOWN'),
    (p) => (p['analyses/survive/parameters.json'].content.data.eventCode = true),
    (p) => (p['analyses/survive/parameters.json'].content.data.eventCode = 0),
    (p) => (p['analyses/survive/parameters.json'].content.data.eventCode = null),
    (p) => (p['analyses/survive/results.json'].content.status.error = 'ERROR'),
    (p) => (p['analyses/survive/results.json'].content.dataSummary.first.id.col.uid = 'j'),
    (p) => (p['analyses/survive/results.json'].content.dataSummary.second.value.impossibleDataRowCount = 2),
    (p) =>
      (p['analyses/survive/results.json'].content.dataSummary.second.value.impossibleDataRowCount = false),
    (p) => (p['analyses/survive/result_sheets/surv.json'].isInternal = true),
    (p) => (p['analyses/fit/result_sheets/v.json'].dataSheet = 'km'),
    (p) => (p['graphs/survivors/sheet.json'].inputDataSets = ['kb', 'ka']),
    (p) => (p['graphs/survivors/sheet.json'].inputDataSets = ['ka']),
  ]) {
    const file = survivalFile(change)
    const inv = await run('read_worksheet', { ...file, includeResults: true, listOnly: true })
    assert.equal(inv.project.graphs[0].refitAnalysis, undefined, String(change))
    await assert.rejects(importBook(survivalLayout, { file }), /compatible/)
  }
  for (const change of [
    (p) => (p['data/sets/ka.json'].title = 'Other'),
    (p) => (p['data/tables/K/data.csv'] = '0,100,100\n1,120,85\n'),
    (p) => (p['data/tables/K/data.csv'] = '0,100,100\n1,80,85\n1,78,79\n'),
  ])
    await assert.rejects(importBook(survivalLayout, { file: survivalFile(change) }), /Check the/)
  const changed = survivalFile((p) => {
    p['data/tables/K/data.csv'] = p['data/tables/K/data.csv'].replace('62.5', '65.5')
  })
  const v = await importBook(survivalLayout, { file: changed })
  assert.deepEqual(
    v.project[0].checks.filter((o) => !o.agrees).map((o) => o.field),
    ['Group B · Survival (%) at 6'],
  )
  assert.ok(v.notes.some((s) => s.includes('differences')))
  assert.equal(records.size, 0)
})
test('Review score weights for a recovered graph and change the visible panels before placement', async (t) => {
  const env = api(t)
  if (!env) return
  const { run, importBook, read, records } = env
  const { id } = await importBook(survivalLayout, { file: survivalFile(), dryRun: false })
  const project = read(id)
  const ids = [project.things.find((o) => o.chart).id]
  const first = await run('assist_figure', {
    id,
    ids,
    question: 'Compare survival test weights for this graph',
    preview: true,
  })
  assert.ok(first.preview.startsWith('data:image/png;base64,'))
  assert.deepEqual(
    first.resultPlan.items.map((r) => r.name),
    ['Kaplan–Meier', 'Cumulative score · Log-rank', 'Survival summary', 'Weight sensitivity'],
  )
  assert.ok(!JSON.stringify(first.resultPlan).includes('rows":['))
  assert.equal(first.resultPlan.events.scoreWeights, 'standard')
  const ask = (prior, question) => run('assist_figure', { question, previousResults: prior.resultPlan })
  let revised = first
  for (const q of [
    'Use all five weights',
    'Use Gehan–Breslow as primary',
    'Use Fleming–Harrington weights 1 and 2',
    'Show cumulative hazard',
    'Show confidence bands',
    'Hide censor marks',
    'Keep the curves and the score plot',
    'Add the risk table',
    'Use two columns',
  ])
    revised = await ask(revised, q)
  assert.deepEqual(
    revised.resultPlan.items.map((r) => r.name),
    ['Nelson–Aalen', 'Cumulative score · Fleming–Harrington', 'Number at risk'],
  )
  assert.deepEqual(revised.resultPlan.events, {
    eventView: 'nelson',
    weighting: 'fh',
    fhEarly: 1,
    fhLate: 2,
    censorTicks: false,
    curveCI: true,
    scorePath: true,
    scoreWeights: 'all',
  })
  for (const patch of [
    { foo: 'invalid' },
    { fhEarly: 11 },
    { fhLate: null },
    { curveCI: 0 },
    { eventView: 'competing' },
    { scorePath: false },
    { scoreWeights: 'guess' },
  ]) {
    const previousResults = structuredClone(revised.resultPlan)
    Object.assign(previousResults.events, patch)
    await assert.rejects(
      run('assist_figure', { question: 'Add the tests', previousResults }),
      /previousResults\.events|reviewed survival|powers/i,
    )
  }
  const graph = await run('analyze_figure', {
    method: 'survival',
    example: true,
    options: { scorePath: true, scoreWeights: 'all' },
    layout: { collection: 'survival', frames: true, slices: true },
    dryRun: true,
    preview: true,
  })
  assert.equal(graph.analysis.collections.find((c) => c.id === 'survival').name, 'Survival comparisons')
  assert.ok(graph.preview)
  assert.deepEqual(read(id), project)
  assert.equal(records.size, 1)
})
