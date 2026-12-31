import assert from 'node:assert/strict'
import test from 'node:test'
import { engine as E, Worksheets as W } from '../scripts/common.mjs'
import { scienceService } from '../scripts/science.mjs'
import { service } from '../server/api.mjs'

const A = E.author,
  S = A.ScienceData,
  P = A.PlotRevision
const sheet = W.asSheet(
  {
    headers: ['Time', 'Change', 'Area'],
    rows: [
      [0, 2, 7],
      [1, 8, 7],
      [2, 4, 8],
      [3, 7, 5],
      [4, 2, 6],
    ],
  },
  'Stars',
  'stars',
)
const ex = S.chart({
  type: 'scientific',
  plot: {
    title: 'Trial',
    x: 'Time',
    y: 'Change',
    series: [
      {
        name: 'Fit',
        shape: 'line',
        points: [
          [0, 2],
          [1, 8],
        ],
        paint: 3,
      },
      {
        name: 'Fit',
        shape: 'points',
        points: [
          [0, 2],
          [1, 8],
        ],
        paint: 3,
      },
      {
        name: 'Unfitted',
        shape: 'points',
        points: [
          [2, 4],
          [4, 2],
        ],
        paint: 6,
      },
    ],
  },
  style: { tones: [{}, {}, {}, { pattern: 'dash', color: '#cc4488' }] },
})
const steps = (q) => {
  const v = P.intent(q)
  assert.ok(v, q)
  return v
}
test('Only complete graph requests, without questions or negation, become actions', () => {
  for (const q of [
    'How can I hide the grid?',
    'never show the legend',
    'Do not change the chart',
    'Should the chart be blue?',
    'change the graph to fake',
    'make the first series teal and delete the rest',
    'make the first series teal and change the results',
    'swap axes and swap everything else',
    'Set the font weight to 11',
    'Plot a histogram of Area with 20 bins',
    'Use saturated colors only',
    'Use 12 bins on sample X',
    'Make the first series blue or red',
    'make the first series dark elephant',
    'Do not swap the axes',
    'make my image square',
    'Use 12 bins and do not touch anything',
  ])
    assert.equal(P.intent(q), null, q)
  assert.equal(
    steps('Set the title to “Translation and change direction”')[0].values.title,
    'Translation and change direction',
  )
  assert.deepEqual(
    steps('Please use 8 bins, hide the legend then switch to percent').map((x) => x.settings || x.values),
    [{ bins: 8 }, { legend: 'none' }, { binMode: 'percent' }],
  )
  assert.deepEqual(
    steps('Make it a line graph, hide the legend and set the X axis from 0 to 10').map(
      (x) => x.settings || x.values,
    ),
    [{ mark: 'line' }, { legend: 'none' }, { xMin: 0, xMax: 10 }],
  )
  assert.equal(steps('show 90% confidence intervals')[0].settings.confidence, 0.9)
  assert.equal(steps('use SD error bars')[0].settings.error, 'sd')
  assert.equal(steps('Use lines and points. Make the first series teal').length, 2)
  assert.equal(steps('make it a donut chart')[0].settings.donut, true)
  assert.equal(steps('switch to a scatterplot')[0].settings.mark, 'points')
  assert.equal(steps('Use solid bars')[0].values.fill, 'solid')
  assert.equal(steps('use a log Y axis')[0].values.yScale, 'log')
})
test('Styling edits a copy, follows palette indices and never recalculates a series', async () => {
  const plan = (q) => P.plan(ex, steps(q))
  const change = plan('make the first series teal and use #08c for series 2')
  assert.equal(change.changing, false)
  const updated = await P.apply(ex, change, null, () => assert.fail('recalculated'))
  assert.deepEqual(updated.plot, ex.plot)
  assert.deepEqual(updated.style.tones[3], { color: '#16847c', pattern: 'dash' })
  assert.deepEqual(updated.style.tones[6], { color: '#0088cc' })
  assert.equal(ex.style.tones.length, 4)
  assert.deepEqual(plan('Rename series 2 to Observations').style.tones[6], { name: 'Observations' })
  assert.equal(plan('Put the legend at the top').style.legend, 'top')
  assert.equal(plan('use a dotted grid').style.grid, 'dotted')
  assert.equal(plan('make it square').style.ratio, 'square')
  assert.equal(plan('Set title size to 22').style.titleSize, 22)
  assert.equal(plan('Set the title to “Changes in time”').style.title, 'Changes in time')
  assert.equal(plan('Label the X axis “Time (s)”').style.x, 'Time (s)')
  assert.equal(plan('Invert the Y-axis').style.invertY, true)
  assert.throws(() => plan('swap axes'), /linked/)
  assert.throws(() => plan('make series 3 pink'), /series number/)
  assert.throws(() => plan('set title size to 80'))
  assert.throws(() => plan('set x range from 4 to 2'))
  const layer = { w: 525, h: 103, rot: 3, chart: ex }
  assert.equal(P.replace(layer, updated).h, 103)
  assert.equal(P.replace(layer, S.chart({ ...ex, style: { ratio: 'square' } })).h, 525)
})
test('Assistant graph revisions use the same commands and results in chat and MCP', async (t) => {
  const sc = scienceService()
  if (!sc) return t.skip('Requires the science worker')
  t.after(() => sc.close())
  const catalog = await sc.run('catalog')
  const store = new Map()
  const run = service(
    E,
    { write: (r) => store.set(r.id, structuredClone(r)), read: (key) => structuredClone(store.get(key)) },
    'cellfolio://studio',
    sc,
  ).execute
  const { id } = await run('import_figure', {
    project: { name: 'Example', w: 900, h: 640, things: [], sheets: [sheet] },
  })
  const ask = (question, more = {}) =>
    run('assist_figure', { id, question, preview: true, useModel: false, ...more })
  for (const prompt of [
    'Plot a histogram of Area with 12 bins',
    'Plot a histogram of "Area" on sheet Stars using 12 bins',
    'Plot Area as a histogram in 12 bins',
  ]) {
    const r = await ask(prompt)
    assert.equal(r.tools?.[0].analyze?.arguments.options.bins, 12, prompt)
    assert.deepEqual(r.analysis.columns, ['Area'])
  }
  assert.equal(A.AssistantData.parse('Plot a histogram of "Area with 12 bins"').bins, undefined)
  const trial = async (method, options, qs, style = {}) => {
    const saved = await run('analyze_figure', {
      id,
      sheet: sheet.id,
      method,
      options,
      outputs: [{ kind: 'plot', style }],
    })
    let key = saved.id
    const old = store.get(key).doc.things[0]
    const test = (q) => ask(q, { id: key, ids: [old.id] })
    for (const q of qs) {
      const current = store.get(key).doc.things[0]
      const n = store.size
      const response = await test(q)
      assert.ok(response.edit, q + ' ' + response.text)
      assert.equal(response.saved, false)
      assert.equal(response.edit.arguments.dryRun, true)
      const { name, arguments: a } = response.edit
      const copy = await run(name, { ...a, preview: true })
      assert.equal(copy.preview === response.preview, true, q)
      assert.equal(store.size, n, 'no write for preview')
      const plan = P.plan(current.chart, steps(q), sheet, catalog)
      const chart = await P.apply(current.chart, plan, sheet, (a) => sc.run('analyze', a))
      const next = await run(name, { ...a, dryRun: false })
      key = next.id
      const doc = store.get(key).doc
      assert.equal(doc.things.length, 1)
      assert.equal(doc.sheets.length, 1)
      assert.deepEqual(doc.sheets[0].rows, sheet.rows)
      assert.equal(doc.things[0].id, old.id)
      assert.deepEqual(doc.things[0].chart, chart)
      if (!plan.changing) assert.deepEqual(chart.plot, current.chart.plot)
      if (q.includes('swap')) {
        assert.deepEqual(chart.link.options.columns, [1, 0])
        assert.equal(chart.plot.x, 'Change')
        assert.equal(chart.plot.y, 'Time')
        assert.equal(chart.style.y, 'Time (s)')
        assert.equal(chart.style.yMin, -1)
        assert.equal(chart.style.xMin, undefined)
        assert.equal(chart.style.references[0].axis, 'y')
      }
    }
    return { test, chart: store.get(key).doc.things[0].chart }
  }
  const xy = await trial(
    'xy',
    { columns: [0, 1] },
    [
      'swap axes',
      'Set the chart title to “Trajectory”',
      'Use lines and points and make the first series teal',
      'Make it square and hide the grid',
      'Set the X-axis from 0 to 12',
    ],
    { x: 'Time (s)', xMin: -1, references: [{ axis: 'x', value: 1, label: 'one' }] },
  )
  assert.equal(xy.chart.style.tones[0].color, '#16847c')
  assert.equal(xy.chart.style.title, 'Trajectory')
  await assert.rejects(xy.test('Use 9 bins'), /histogram/)
  const multiple = await trial('xy', { columns: [0, 1, 2] }, ['make the second series orange'])
  await assert.rejects(multiple.test('Swap X and Y'), /one Y/)
  const h = await trial('hist', { columns: [2] }, [
    'use 12 bins and show density',
    'Switch to percent',
    'Use automatic bins',
  ])
  assert.equal(h.chart.link.options.binMode, 'percent')
  assert.equal(h.chart.link.options.bins, 0)
  await assert.rejects(h.test('Use 501 bins'), /500/)
  const b = await trial('meanbar', { columns: [1, 2] }, [
    'Use SEM error bars',
    'hide individual observations',
    'Show 90% confidence intervals',
  ])
  assert.deepEqual(b.chart.link.options, { columns: [1, 2], error: 'ci', showData: false, confidence: 0.9 })
  const bar = await trial('bars', { columns: [0, 1, 2] }, ['Use 100% stacked bars', 'use solid bars'])
  assert.equal(bar.chart.link.options.barMode, 'percent')
})
