import test from 'node:test'
import assert from 'node:assert/strict'
import { unzipSync, strFromU8 } from 'fflate'
import { DOMParser } from '@xmldom/xmldom'
import { service } from '../server/api.mjs'
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
import { engine as E, ScienceData as S, ScientificDrawing as D } from '../scripts/common.mjs'
const A = E.author,
  G = A.PlotGroups
const graph = (id, m, title = '', style = {}, x = 0) => ({
  kind: 'chart',
  id,
  x,
  y: 35,
  w: 400,
  h: 250,
  chart: S.chart({
    plot: {
      title,
      x: 'Time',
      y: 'Readout',
      series: [
        {
          name: 'Series',
          shape: 'linepoints',
          points: [
            [1, 2 * m],
            [2, 3 * m],
            [4, 4 * m],
          ],
        },
      ],
    },
    style,
  }),
})
const doc = E.validate({
  name: 'Plots',
  w: 1220,
  h: 650,
  things: [graph('g1', 20, 'Plot 1', { legend: 'right' }), graph('g2', 20000, '', {}, 680)],
})
const read = (d) =>
  d.things.map((o) => {
    const a = {}
    D.render(o.chart, null, a)
    return [o.id, o.x, o.y, o.w, o.h, a.axes.frame, a.axes.y.limits]
  })
const matched = A.edit(doc, [
  { op: 'matchGraphs', ids: ['g2', 'g1'], options: { x: 'union', y: 'union', align: true, layout: 'row' } },
]).doc

const plain = (v) => JSON.parse(JSON.stringify(v))
const match = (d, options = {}, ids = ['g1', 'g2']) => A.edit(d, [{ op: 'matchGraphs', ids, options }]).doc
const issues = (d) => A.Preflight.analyze(d).issues.map((i) => i.code)
const frame = (o) => o.chart.groupView.frame
test('Plot edges align in layout order without changing z order, original axes or worksheet values', () => {
  const [a, b] = matched.things
  assert.ok(a.x > b.x)
  assert.equal(a.x - b.x, b.w + 18)
  assert.equal(a.y, b.y)
  assert.equal(a.id, 'g1')
  assert.equal(G.inspect(matched, a).reference, 'g2')
  assert.deepEqual(frame(a), frame(b))
  assert.deepEqual(plain(a.chart.plot), plain(doc.things[0].chart.plot))
  assert.equal(a.chart.style.yMin, undefined)
  const [p, q] = read(matched)
  assert.deepEqual(p[6], q[6])
  assert.ok(p[6][0] < 40 && q[6][1] > 80000)
  const imported = plain(matched)
  imported.things[0].chart.groupView = { frame: [5, 5, 5, 5], limits: { yMin: 123 } }
  assert.deepEqual(read(E.validate(imported)), read(matched))
  const again = match(matched, { action: 'detach' }, ['g1'])
  assert.ok(again.things.every((o) => !o.plotGroup && !o.chart.groupView))
  assert.equal(again.things[0].x, a.x)
  assert.deepEqual(
    read(again).map((r) => r.slice(5)),
    read(doc).map((r) => r.slice(5)),
  )
})
test('Bottom legends and risk tables never shift an aligned X title or its baseline', () => {
  const d = plain(doc)
  d.things[0].chart.style.legend = 'bottom'
  d.things[0].chart.plot.risk = [
    {
      name: 'Series',
      points: [
        [1, 10, 2, 2],
        [4, 6, 6, 0],
      ],
    },
  ]
  const pair = match(d, { layout: 'row', ratio: 'square', margin: 28, gap: 12 })
  const [a, b] = pair.things
  assert.ok(a.h > b.h)
  assert.equal(a.w, b.w)
  assert.deepEqual(frame(a), frame(b))
  const yTitle = (o) => {
    const marks = []
    D.render(o.chart, (m) => marks.push(m))
    return marks.find((m) => m.text === 'Time').y
  }
  assert.equal(yTitle(a), yTitle(b))
})
test('The reference graph narrows limits explicitly and its removal switches the survivors to full range', () => {
  const d = E.validate({ ...doc, things: [...doc.things, graph('g3', 8)] })
  const three = match(d, { y: 'reference', reference: 'g1', copy: 'chart', layout: 'grid', columns: 2 }, [
    'g3',
    'g2',
    'g1',
  ])
  assert.ok(issues(three).includes('plot-narrowed'))
  assert.deepEqual(plain(three.things[1].chart.groupView.narrowed), ['Y'])
  assert.equal(three.things[2].chart.style.legend, 'right')
  assert.ok(three.things[0].y > three.things[2].y)
  const pair = match(three, { action: 'detach' }, ['g1'])
  assert.equal(pair.things[1].plotGroup.y, 'union')
  assert.equal(pair.things[1].plotGroup.reference, true)
  assert.ok(!issues(pair).includes('plot-narrowed'))
  assert.equal(pair.things[1].chart.style.legend, 'right')
})
test('Changing scale or order can never silently coerce incompatible axes', () => {
  const d = plain(matched)
  d.things[1].chart.style.yScale = 'log'
  assert.throws(() => match(d, { y: 'union' }), /scale/)
  assert.match(G.refresh(d)[0], /Y scale/)
  assert.ok(issues(d).includes('plot-unmatched'))
  d.things[1].chart.style.yScale = 'linear'
  assert.equal(G.refresh(d).length, 0)
  assert.ok(!d.things[0].chart.groupView.warning)
  d.things[0].chart.style.yMax = 120000
  G.refresh(d)
  assert.equal(d.things[1].chart.groupView.limits.yMax, 120000)
  d.things[1].chart.plot.categories = ['Dog', 'Cat', 'Eagle', 'Carp']
  assert.throws(() => match(d, { x: 'union' }), /category/)
  assert.doesNotThrow(() => match(d, { x: 'none' }))
  assert.throws(() => match(d, { layout: 'row', gap: 1900 }), /room/)
  d.things[1].locked = true
  assert.throws(() => match(d, {}), /unlock/i)
})
test('Copies preserve matches within their own set and release individual copies', () => {
  const [a, b] = A.Artboards.copy(matched.things)
  assert.ok(a.plotGroup.id !== matched.things[0].plotGroup.id)
  assert.equal(a.plotGroup.id, b.plotGroup.id)
  const [one] = A.Artboards.copy([matched.things[0]])
  assert.ok(!one.plotGroup && !one.chart.groupView)
  const loose = match(doc, { align: false, layout: 'column', area: 'selection', margin: 1 })
  assert.ok(loose.things.every((o) => !o.plotGroup && !o.chart.groupView))
  assert.ok(loose.things[1].y + loose.things[1].h <= 285)
})
test('A worksheet refresh remeasures the unchanged neighbor and keeps the undo snapshot independent', async () => {
  const W = A.Worksheets
  const sheet = W.asSheet(
    {
      headers: ['X', 'Y'],
      rows: [
        [1, 40],
        [2, 60],
        [4, 80],
      ],
    },
    'Readings',
    's1',
  )
  const result = (table) => ({
    method: 'xy',
    plots: [
      {
        title: 'Plot 1',
        x: 'Time',
        y: 'Readout',
        series: [{ shape: 'linepoints', name: 'Series', points: table.rows }],
      },
    ],
  })
  const d = plain(doc)
  d.sheets = [sheet]
  d.things[0].chart = S.linked(sheet, result(sheet), 0, 'plot', { columns: [0, 1] }, { legend: 'right' })
  const pair = match(d, { x: 'union', y: 'union' })
  const prev = pair.things[1].chart.groupView.limits.yMax
  const updated = {
    ...sheet,
    rows: [
      [1, 4],
      [2, 8],
      [6, 140000],
    ],
    revision: 2,
  }
  const out = await W.refresh({ ...pair, sheets: [updated] }, async ({ table }) => result(table))
  assert.equal(out.logs.length, 1)
  assert.equal(pair.things[1].chart.groupView.limits.yMax, prev)
  const [a, b] = out.doc.things
  assert.ok(b.chart.groupView.limits.yMax >= 140000 && b.chart.groupView.limits.xMax >= 6)
  assert.deepEqual(frame(a), frame(b))
  assert.deepEqual(read(out.doc), read(E.validate(out.doc)))
})
test('Editable slide charts specify the measured inner plot layout and both axis ranges', async () => {
  const { report, data } = await E.press().publish(matched, { format: 'pptx', editableCharts: true })
  assert.equal(report.charts, 2)
  const files = unzipSync(data)
  for (const [i, o] of matched.things.entries()) {
    const xml = new DOMParser().parseFromString(
      strFromU8(files['ppt/charts/chart' + (i + 1) + '.xml']),
      'application/xml',
    )
    const area = xml.getElementsByTagName('c:manualLayout')[0]
    const val = (q, k) => q.getElementsByTagName('c:' + k)[0].getAttribute('val')
    assert.equal(val(area, 'layoutTarget'), 'inner')
    const [l, t, r, b] = frame(o),
      [width, height] = S.sizes(o.chart)
    assert.deepEqual(
      ['x', 'y', 'w', 'h'].map((k) => Number(val(area, k))),
      [l / width, t / height, (r - l) / width, (b - t) / height],
    )
    const axes = Array.from(xml.getElementsByTagName('c:scaling'))
    assert.equal(axes.length, 2)
    assert.equal(Number(val(axes[1], 'max')), o.chart.groupView.limits.yMax)
    assert.equal(Number(val(axes[0], 'min')), o.chart.groupView.limits.xMin)
  }
})
test('MCP can match, inspect, change the original style and detach a graph', async () => {
  const api = service(E, memory(), 'http://127.0.0.1:4173')
  let { id } = await api.execute('import_figure', { project: doc })
  const run = async (command) => {
    id = (await api.execute('edit_figure', { id, commands: [command] })).id
  }
  await run({ op: 'matchGraphs', ids: ['g1', 'g2'], options: { x: 'union', y: 'union' } })
  const inspect = (object) => api.execute('inspect_chart', { id, object })
  const info = await inspect('g1')
  assert.equal(info.plotGroup.reference, 'g1')
  assert.deepEqual(plain(info.plotGroup.members), ['g1', 'g2'])
  assert.deepEqual(info.axes.frame, (await inspect('g2')).axes.frame)
  await run({ op: 'chartStyle', ids: ['g2'], options: { values: { yMax: 180000 } } })
  assert.equal((await inspect('g1')).plotGroup.limits.yMax, 180000)
  await run({ op: 'matchGraphs', ids: ['g2'], options: { action: 'detach' } })
  assert.equal((await inspect('g1')).plotGroup, undefined)
  assert.equal((await inspect('g2')).style.yMax, 180000)
})

test('The paired tasks example updates the shared Y range and linked sample sizes and intervals', async (t) => {
  const { readFile } = await import('node:fs/promises')
  const project = JSON.parse(
    await readFile(new URL('../examples/paired-tasks.cellfolio', import.meta.url), 'utf8'),
  )
  const check = (doc, i) => {
    const sheet = doc.sheets.find((o) => o.id === 'task' + i)
    const changes = sheet.rows.map(([, x, y]) => y - x)
    const n = changes.length
    const mean = changes.reduce((a, b) => a + b) / n
    const se = Math.sqrt(changes.reduce((a, b) => a + (b - mean) ** 2, 0) / (n * (n - 1)))
    const critical = { 12: 2.20098516, 13: 2.17881283 }[n]
    const [difference, , low, high] = doc.sheets.find((o) => o.id === 'stats' + i).rows[0]
    assert.ok(Math.abs(mean - difference) < 1e-8)
    assert.ok(Math.abs(low - mean + critical * se) < 1e-6 && Math.abs(high - mean - critical * se) < 1e-6)
    assert.equal(doc.things.find((o) => o.id === 'count' + i).text, n + ' sites')
    assert.ok(doc.things.find((o) => o.id === 'summary' + i).text.startsWith(mean.toFixed(1) + ' pp'))
    assert.ok(!issues(doc).includes('series'))
  }
  for (let i = 0; i < 3; i++) check(E.validate(project), i)
  const { scienceService } = await import('../scripts/science.mjs')
  const science = scienceService()
  if (!science) return
  t.after(() => science.close())
  const api = service(E, memory(), 'http://127.0.0.1:4173', science)
  const { id } = await api.execute('import_figure', { project })
  const copy = await api.execute('edit_worksheet', {
    id,
    sheet: 'task0',
    action: 'paste',
    at: { row: 12, column: 0 },
    values: [['S13', 73, 100]],
  })
  const updated = (await api.read(copy.id)).doc
  for (let i = 0; i < 3; i++) check(updated, i)
  const all = updated.things.filter((o) => o.chart)
  assert.ok(all.every((o) => o.chart.groupView.limits.yMax >= 100))
  assert.equal(new Set(all.map((o) => frame(o).join(','))).size, 1)
  assert.equal((await E.press().publish(updated, { format: 'pdf' })).report.rasterLayers, 0)
})
