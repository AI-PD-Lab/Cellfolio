import test from 'node:test'
import assert from 'node:assert/strict'
import { service } from '../server/api.mjs'
import { engine as E, ScientificDrawing as D } from '../scripts/common.mjs'
const A = E.author,
  M = A.SeriesGraph,
  W = A.Worksheets
const d = {
  name: 'Assay',
  w: 840,
  h: 600,
  things: [],
  sheets: [
    W.asSheet(
      {
        headers: ['Visit', 'Group', 'N', 'Weight'],
        rows: [
          [1, 'Ctrl', 2, 1.5],
          [1, 'Intervention', 5, 4],
          [2, 'Ctrl', 3, 2],
          [2, 'Intervention', 8, 3],
        ],
      },
      'A',
      'a',
    ),
    W.asSheet(
      {
        headers: ['X', 'Y', 'SE'],
        rows: [
          [1, 4, 0.5],
          [2, 5, 0.75],
        ],
      },
      'B',
      'b',
    ),
  ],
}
const values = {
  x: 'Visit',
  y: 'Count',
  title: 'Values',
  series: [
    {
      shape: 'linepoints',
      x: 'Visit',
      y: 'N',
      sheet: 'a',
      where: [{ column: 'Group', test: 'is', value: 'Ctrl' }],
    },
    { shape: 'error', x: 'X', y: 'Y', spread: 'SE', sheet: 'b' },
  ],
}
const draw = (v = values, style = {}) =>
  A.edit(d, [{ op: 'seriesGraph', options: { id: 'g', values: v, style } }]).doc
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
const change = (action, body = {}) => ({ op: 'seriesGraph', ids: ['g'], options: { action, ...body } })
const edit = (doc, ...commands) => A.edit(doc, commands).doc
const chart = (doc) => doc.things[0].chart
const one = (body, global = {}) =>
  chart(draw({ series: [{ sheet: 'a', shape: 'linepoints', x: 0, y: 2, ...body }], ...global })).plot
    .series[0]

test('Every composer shape renders in a figure and in an independent chart export', async () => {
  for (const shape of Object.keys(M.shapes)) {
    const a = { sheet: 'a', shape, x: 0, y: 2, low: 0, high: 2, size: 3, xLow: 0, xHigh: 2, toX: 0, toY: 2 }
    const q = draw({ series: [a], xMode: M.isPart(shape) ? 'category' : 'number' })
    assert.ok(D.svg(chart(q)).length > 500, shape)
    assert.ok((await E.graphics().svg(q)).length > 500)
  }
})

test('Filters and intervals draw from independent sources and replacing worksheet values refreshes both', async () => {
  const q = draw()
  assert.deepEqual(
    chart(q).plot.series.map((v) => v.points),
    [
      [
        [1, 2],
        [2, 3],
      ],
      [
        [1, 4, 3.5, 4.5],
        [2, 5, 4.25, 5.75],
      ],
    ],
  )
  assert.deepEqual(
    W.lineage(q).map((n) => n.displays[0].method),
    ['seriesGraph', 'seriesGraph'],
  )
  const revised = structuredClone(q)
  revised.sheets[0].revision++
  revised.sheets[1].revision++
  revised.sheets[0].rows[2][2] = 7
  revised.sheets[1].rows[1][1] = 11
  const { doc } = await W.refresh(revised, async () => assert.fail('no Python model needed'))
  assert.deepEqual(chart(doc).plot.series[1].points[1], [2, 11, 10.25, 11.75])
  assert.deepEqual(chart(doc).plot.series[0].points[1], [2, 7])
  assert.equal(chart(q).plot.series[0].points[1][1], 3)
  assert.equal(chart(revised).plot.series[0].points[1][1], 3)
})

test('A missing source preserves every original point, marks the whole graph and can be relinked or detached', () => {
  const q = draw(),
    broken = E.validate({ ...q, sheets: q.sheets.slice(0, 1) })
  assert.match(broken.things[0].seriesError, /missing worksheet/)
  assert.equal(W.lineage(broken)[0].displays[0].stale, true)
  assert.deepEqual(chart(q).plot, chart(broken).plot)
  const fixed = E.validate({ ...broken, sheets: q.sheets })
  assert.equal(fixed.things[0].seriesError, undefined)
  const detached = edit(broken, { op: 'detach', ids: ['g'] })
  assert.equal(chart(detached).composition, undefined)
  assert.deepEqual(chart(detached).plot, chart(q).plot)
})
test('SD, SEM, quartiles and range use the original row groups after filtering', () => {
  const group = (summary) => one({ shape: 'lineerror', summary }).points
  assert.deepEqual(group('sem'), [
    [1, 3.5, 2, 5],
    [2, 5.5, 3, 8],
  ])
  assert.ok(Math.abs(group('sd')[0][3] - 3.5 - Math.sqrt(4.5)) < 1e-10)
  assert.deepEqual(group('iqr')[0], [1, 3.5, 2.75, 4.25])
  assert.deepEqual(group('range')[1], [2, 5.5, 3, 8])
  assert.deepEqual(one({ summary: 'mean', offset: 1, scale: -1 }).points, [
    [1, -2.5],
    [2, -4.5],
  ])
  assert.throws(() => one({ summary: 'sem', shape: 'error', start: 2 }), /two observations/)
  assert.throws(() => one({ summary: 'sd', shape: 'bar' }), /intervals/)
  const filtered = one({
    start: 2,
    end: 4,
    where: [
      { column: 'N', test: 'above', value: 2 },
      { column: 1, test: 'includes', value: 'tR' },
    ],
  })
  assert.deepEqual(filtered.points, [[2, 3]])
})
test('Category order and legends survive independent series and summaries', () => {
  const v = [
    { shape: 'barerror', sheet: 'a', x: 'Group', y: 'N', summary: 'sem' },
    { shape: 'barerror', sheet: 'a', x: 'Group', y: 'Weight', summary: 'sd' },
  ]
  const c = chart(draw({ xMode: 'category', series: v, sortCategories: true }))
  assert.deepEqual(c.plot.categories, ['Ctrl', 'Intervention'])
  assert.equal(c.plot.series[1].points.length, 2)
  const audit = {}
  D.svg(c, audit)
  assert.equal(c.plot.series[0].points[1][1], 6.5)
  assert.throws(
    () => draw({ xMode: 'category', series: [{ ...values.series[0], shape: 'segments', toX: 0, toY: 2 }] }),
    /numeric X/,
  )
})
test('Missing points can produce separate line segments, be skipped or halt assembly', () => {
  const q = structuredClone(d)
  q.sheets[0].rows[1][2] = ''
  const v = { series: [{ sheet: 'a', x: 0, y: 2, shape: 'line', missing: 'gap' }] }
  const { chart: c, reports } = M.compile(q, v)
  assert.equal(c.plot.series[1].continueSeries, true)
  assert.deepEqual(reports[0].firstMissing, [2])
  assert.equal(reports[0].points, 3)
  v.series[0].missing = 'skip'
  assert.equal(M.compile(q, v).chart.plot.series.length, 1)
  v.series[0].missing = 'error'
  assert.throws(() => M.compile(q, v), /Row 2/)
})
test('Style changes, series order, independently assigned Y scales and explicit chart extraction', () => {
  const q = draw(values, {
    secondAxis: 'series',
    tones: [
      { axis: 'left', color: '#123456' },
      { axis: 'right', color: '#bfac23' },
    ],
  })
  const z = edit(q, change('move', { at: 0, to: 1 }))
  assert.equal(chart(z).composition.series[1].sheet, 'a')
  assert.equal(chart(z).style.tones[1].color, '#123456')
  const next = edit(
    q,
    change('axes', { values: { title: 'Estimated outcome' } }),
    change('update', { at: 0, values: { name: 'Baseline' } }),
  )
  assert.equal(chart(next).title, 'Estimated outcome')
  assert.equal(chart(next).plot.series[0].name, 'Baseline')
  const captured = edit(q, change('extract'))
  assert.equal(captured.sheets.length, 3)
  assert.deepEqual(
    chart(captured).plot.series.map((s) => s.points),
    chart(q).plot.series.map((s) => s.points),
  )
  assert.equal(M.sources(chart(captured)).length, 1)
  assert.equal(
    chart(edit(q, { op: 'chartStyle', ids: ['g'], options: { values: { grid: 'major' } } })).composition
      .series.length,
    2,
  )
})
test('Bad input cannot silently produce a plausible series', () => {
  assert.throws(() => one({ y: 'Missing' }), /Missing/)
  assert.throws(() => one({ shape: 'lineerror', spread: 1 }), /complete rows/)
  assert.throws(() => one({ shape: 'bubble', size: 3, start: 3, end: 1 }), /row or column/)
  assert.throws(() => one({ sheet: '__proto__' }), /worksheet/)
  assert.throws(() => one({ shape: 'error', low: 2, high: 0 }), /interval/)
  assert.throws(() => one({ shape: 'constructor' }), /Choose one/)
  assert.throws(() => one({ scale: 'bad' }), /finite/)
  assert.throws(() => one({ where: [{ column: 'N', test: 'script' }] }), /Choose one/)
  assert.throws(() => one({ lineMode: 'unknown' }), /supported graph/)
})
test('MCP can add data from a second sheet, read filters and actual point counts and remove one series', async () => {
  const api = service(E, memory(), 'http://127.0.0.1:4173')
  const spec = await api.execute('series_guide', {})
  assert.ok(spec.shapes.xyerror)
  const p = await api.execute('import_figure', { project: d })
  const result = await api.execute('edit_figure', {
    id: p.id,
    commands: [
      { op: 'seriesGraph', options: { values: { series: [values.series[0]] }, id: 'g' } },
      change('add', { values: values.series[1] }),
    ],
  })
  const view = await api.execute('inspect_chart', { id: result.id, object: 'g' })
  assert.equal(view.pointCount, 4)
  assert.equal(view.current, true)
  assert.equal(view.inputs[0].excluded, 2)
  assert.equal(view.composition.series.length, 2)
  const next = await api.execute('edit_figure', { id: result.id, commands: [change('remove', { at: 0 })] })
  const end = await api.execute('inspect_chart', { id: next.id, object: 'g' })
  assert.equal(end.composition.series[0].sheet, 'b')
})

test('Expand Y columns and filtered groups without dropping a second source or its point labels', () => {
  const v = structuredClone(values)
  delete v.series[0].where
  const project = draw(v, {
    tones: [{ color: '#6543d5' }, { color: '#188399' }],
    annotations: [{ x: 2, y: 5, series: 1, point: 1, paint: 1, label: 'B' }],
  })
  const split = chart(A.edit(project, [change('split', { at: 0, values: { by: 'Group' } })]).doc)
  assert.deepEqual(
    split.plot.series.map((o) => o.points.map((p) => p[1])),
    [
      [2, 3],
      [5, 8],
      [4, 5],
    ],
  )
  assert.equal(split.composition.series[1].where[0].value, 'Intervention')
  assert.equal(split.style.tones[2].color, '#188399')
  assert.equal(split.style.annotations[0].series, 2)
  assert.equal(split.style.annotations[0].paint, 2)
  const columns = chart(A.edit(draw(), [change('split', { values: { columns: ['N', 'Weight'] } })]).doc)
  assert.deepEqual(
    columns.plot.series.map((o) => o.name),
    ['N', 'Weight', 'Y'],
  )
  assert.deepEqual(columns.plot.series[1].points, [
    [1, 1.5],
    [2, 2],
  ])
  assert.throws(() => M.expand(d, values.series[1], { columns: ['Y', 'SE'] }), /interval/)
  assert.throws(() => M.expand(d, values.series[0], { columns: ['N', 2] }), /once/)
  assert.throws(() => M.expand(d, values.series[0], { by: 'N', columns: ['N'] }), /either/)
})
test('Data labels stay with the same observations when moving, removing or adding series', () => {
  const project = draw(values, {
    annotations: [
      { x: 2, y: 5, series: 1, point: 1, paint: 1, label: 'B' },
      { x: 1, y: 2, label: 'free' },
    ],
  })
  const shifted = A.edit(project, [
    change('add', { at: 0, values: { sheet: 'a', x: 'Visit', y: 'N' } }),
    change('move', { at: 2, to: 0 }),
  ]).doc
  assert.equal(chart(shifted).style.annotations[0].series, 0)
  const r = chart(A.edit(shifted, [change('remove', { at: 0 })]).doc)
  assert.equal(r.style.annotations.length, 1)
  assert.equal(r.style.annotations[0].label, 'free')
})
