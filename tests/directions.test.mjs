import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E, ScienceData as S } from '../scripts/common.mjs'
import { scienceService } from '../scripts/science.mjs'
import { service } from '../server/api.mjs'

const A = E.author,
  G = A.ScientificDrawing
const angles = [1, 359, 357, 3, 7, 353, 358, 2]
const data = angles.map((x) => [x])
const projected = (c, style) => S.chart({ ...c, style })
const traced = (c) => {
  const a = []
  G.render(c, (v) => a.push(v))
  return a
}
const example = (values = angles) => {
  const mean = 0,
    period = 360,
    n = values.length
  const resultant = values.reduce((sum, v) => sum + Math.cos((v * Math.PI) / 180), 0) / n
  const points = Array.from({ length: 12 }, (_, i) => [-15 + i * 30, 15 + i * 30, i === 0 ? n : 0])
  return S.chart({
    plot: {
      title: 'Orientation',
      legend: false,
      x: '',
      y: '',
      series: [{ shape: 'directionSector', name: 'Sample', points }],
      direction: {
        n,
        mean,
        resultant,
        level: 0.95,
        period,
        compass: false,
        readings: values,
        offsets: [-3, 3],
      },
    },
  })
}
test('An interval crossing zero uses the short arc and follows the selected display orientation', () => {
  const c = example(),
    q = JSON.stringify(c)
  for (const clockwise of [true, false])
    for (const startAngle of [0, 45, 90, 120, 180, -90]) {
      const marks = traced(projected(c, { clockwise, startAngle }))
      const arc = marks.find((v) => v.stroke === '#c84d18' && v.d?.includes('A'))
      assert.ok(arc)
      assert.ok(arc.d.includes(' 0 0 ' + Number(clockwise) + ' '))
      assert.ok(marks.some((v) => v.kind === 'text' && v.text.includes('357° to 3°')))
      const tick = marks.find((v) => v.text === '0°')
      const opposite = marks.find((v) => v.text === '180°')
      if (startAngle === 90) assert.ok(tick.x > opposite.x)
      if (startAngle === 0) assert.ok(tick.y < opposite.y)
    }
  assert.equal(JSON.stringify(c), q)
  const simple = traced(
    projected(c, {
      directionSummary: false,
      directionMarks: false,
      directionMean: false,
      directionArc: false,
      directionBars: 'none',
      labels: false,
      showTitle: false,
    }),
  )
  assert.ok(simple.every((v) => v.kind !== 'text' && v.fill !== '#c84d18'))
  assert.throws(() => traced(projected(c, { yMax: 3 })), /outer count/)
})

test('Circular data validation rejects inconsistent summaries and unsafe glyph values', () => {
  const c = example()
  for (const edits of [
    { period: 1 },
    { n: 0 },
    { n: 19 },
    { readings: [1, 3] },
    { readings: Array(8).fill(47) },
    { resultant: 0.3 },
    { mean: 350 },
    { offsets: [2, -3] },
    { offsets: [-191, 11] },
    { compass: 'no' },
    { level: 1 },
    { readings: Array(8).fill(Infinity) },
  ])
    assert.throws(() => S.chart({ plot: { ...c.plot, direction: { ...c.plot.direction, ...edits } } }))
  const corrupt = structuredClone(c)
  corrupt.plot.series[0].points[0][2]--
  assert.throws(() => S.chart(corrupt), /frequency/)
  const clean = structuredClone(c)
  delete clean.plot.direction
  assert.throws(() => S.chart(clean), /angular/)
  assert.deepEqual(S.chart(JSON.parse(JSON.stringify(c))), c)
})

test('Statistics, live graph revisions, width settings and chat share the worksheet through MCP', async (t) => {
  if (!process.env.CELLFOLIO_PYTHON) return t.skip('Requires the local science runtime')
  const sc = scienceService()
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
  const { id } = await run('analyze_figure', {
    method: 'direction_stats',
    table: { headers: ['Bearing'], rows: data },
  })
  const source = records.get(id).doc
  const layer = source.things.find((o) => o.chart)
  const c = layer.chart
  assert.equal(c.plot.direction.mean, 0)
  assert.ok(c.plot.direction.offsets[0] < 0)
  assert.ok(c.plot.direction.offsets[1] > 0)
  const ask = (question) =>
    run('assist_figure', { id, ids: [layer.id], question, preview: true, useModel: false })
  for (const [text, settings] of [
    ['Calculate the circular mean of Bearing', {}],
    ['Compute the axial mean of Bearing', { angleKind: 'axis' }],
    ['Calculate circular statistics in radians for Bearing', { angleUnit: 'rad' }],
    ['Analyze Bearing with a Kuiper test', { angleTest: 'kuiper' }],
  ]) {
    const proposal = await ask(text)
    assert.equal(proposal.analysis.method, 'direction_stats', text)
    assert.deepEqual(proposal.tools[0].analyze.arguments.options, { ...settings, columns: [0] })
  }
  const revise = async (q) => {
    const before = records.size
    const proposed = await ask(q)
    assert.ok(proposed.edit, proposed.text)
    assert.equal(proposed.saved, false)
    assert.equal(records.size, before)
    const { name, arguments: a } = proposed.edit
    const trial = await run(name, { ...a, dryRun: false, preview: true })
    const d = records.get(trial.id).doc
    assert.deepEqual(source.sheets[0].rows, d.sheets[0].rows)
    assert.equal(d.things[0].id, layer.id)
    assert.equal(trial.preview === proposed.preview, true)
    return d.things[0].chart
  }
  const next = await revise('Use axial data and set 24 sectors')
  assert.equal(next.plot.direction.period, 180)
  assert.equal(next.plot.series[0].points.length, 24)
  const kuiper = await revise('Switch to a Kuiper test')
  assert.equal(kuiper.link.options.angleTest, 'kuiper')
  const v = await revise('Use a V test toward 0.6 radians')
  assert.ok(Math.abs(v.link.options.angleTarget - (0.6 * 180) / Math.PI) < 1e-8)
  const style = await revise('Hide the mean arrow and show individual angles')
  assert.equal(style.style.directionMean, false)
  assert.equal(style.style.directionMarks, true)
  const { id: edited } = await run('edit_worksheet', {
    id,
    sheet: source.sheets[0].id,
    action: 'paste',
    at: { row: 0, column: 0 },
    values: [[25]],
  })
  const result = records.get(edited).doc
  assert.notEqual(result.things[0].chart.plot.direction.mean, 0)
  const { id: free } = await run('edit_figure', {
    id,
    commands: [{ op: 'releaseChart', ids: [layer.id], options: { detail: 'separate' } }],
  })
  const released = records.get(free).doc
  assert.ok(released.things.some((o) => o.kind === 'text' && o.text.includes('interval')))
  assert.ok(released.things.some((o) => o.kind === 'chart' && o.hidden))
  const pkg = await run('export_figure', { id: free, format: 'package', includeSources: true })
  assert.deepEqual(E.validate(A.ProjectPackage.read(Buffer.from(pkg.resource.blob, 'base64'))), released)
  assert.deepEqual(records.get(id).doc, source)
})
test('Angular measurements support axes, components, endpoints, small samples and large samples', async (t) => {
  if (!process.env.CELLFOLIO_PYTHON) return t.skip('Requires the local science runtime')
  const sc = scienceService()
  t.after(() => sc.close())
  const apply = async (rows, options = {}) => {
    const result = await sc.run('analyze', {
      method: 'direction_stats',
      table: { headers: ['A', 'B', 'C', 'D'].slice(0, rows[0].length), rows },
      options,
    })
    const c = S.chart({
      plot: result.plots[0],
      style: { values: true, directionFraction: true, directionBars: 'radius' },
    })
    assert.doesNotMatch(G.render(c), /NaN|Infinity|undefined"/)
    return c
  }
  const flat = await apply([[0], [90], [180], [270]])
  assert.equal(flat.plot.direction.mean, null)
  assert.throws(
    () => A.PlotRevision.plan(flat, A.PlotRevision.intent('Show the mean arrow')),
    /zero resultant/,
  )
  const axis = await apply([[0], [180], [1], [179], [178], [2]], { angleKind: 'axis' })
  assert.equal(axis.plot.direction.mean, 0)
  assert.equal(axis.plot.direction.period, 180)
  assert.equal(traced(axis).filter((v) => v.stroke === '#c84d18' && v.d?.includes('A')).length, 2)
  const ends = await apply(
    [
      [1, 2, 2, 2],
      [0, 0, 1, 0],
    ],
    { angleInput: 'positions', angleFrame: 'compass' },
  )
  assert.equal(ends.plot.direction.mean, 90)
  const vectors = await apply(
    [
      [1, 0],
      [1, 0],
      [0, 0],
    ],
    { angleInput: 'components' },
  )
  assert.equal(vectors.plot.direction.n, 2)
  assert.equal(vectors.plot.direction.mean, 0)
  const large = await apply(
    Array.from({ length: 2001 }, (_, i) => [i % 360]),
    { angleBoot: 0, angleTest: 'none' },
  )
  assert.equal(large.plot.direction.readings, undefined)
  assert.throws(() => A.PlotRevision.plan(large, A.PlotRevision.intent('Show individual angles')), /2,000/)
})
