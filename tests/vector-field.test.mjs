import { engine as E, ScienceData as S, PathStudio as P } from '../scripts/common.mjs'
import assert from 'node:assert/strict'
const A = E.author,
  G = A.ScientificDrawing,
  V = A.VectorField,
  R = A.PlotRevision
const components = [
  [3, 4],
  [-3, 0],
  [0, -4],
  [2, 0],
  [0, 0],
  [0, 3],
]
const raw = (k = 2) => ({
  shape: 'vectors',
  name: 'Flow',
  components,
  vectorScale: k,
  points: components.map(([u, v], i) => {
    const x = (i % 3) * 20,
      y = Math.floor(i / 3) * 18
    return [x, y, x + k * u, y + k * v]
  }),
})
const style0 = {
  vectorMark: 'spindle',
  vectorColor: 'direction',
  vectorAnchor: 'center',
  values: true,
  vectorSize: 0.9,
}
const chart = (style = style0, series = [raw()]) =>
  S.chart({ plot: { series, x: 'X', y: 'Y', legend: false, equal: true, title: 'Field' }, style })
function doc(c, over = {}) {
  const [w, h] = S.sizes(c)
  return E.validate({
    name: 'Chart',
    w: w + 90,
    h: h + 100,
    things: [{ kind: 'chart', id: 'graph', x: 30, y: 50, w, h, chart: c, ...over }],
  })
}
function trace(c) {
  const marks = []
  G.render(c, (v) => marks.push(v))
  return marks
}
const release = (d, options = { detail: 'separate' }) =>
  A.edit(d, [{ op: 'releaseChart', ids: ['graph'], options }])
import test from 'node:test'
import { readFileSync as read } from 'node:fs'
import { pressureGeometry } from '../scripts/affinity/vector.mjs'
import { service } from '../server/api.mjs'
const byMark = (c) => trace(c).filter((v) => v.vector && v.vector.index != null)
const length = ({ vector: { start, end } }) => Math.hypot(end[0] - start[0], end[1] - start[1])
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-6, [x, y].join(' ≠ '))

test('The raw displacement survives zero gain, legacy endpoints, display transforms and a save', () => {
  const data = raw()
  const c = chart(style0, [data])
  const before = JSON.stringify(c)
  const display = byMark(c)
  near(length(display[0]) / length(display[1]), 5 / 3)
  assert.equal(JSON.stringify(c), before)
  assert.deepEqual(chart(style0, [raw(0)]).plot.series[0].components, components)
  assert.equal(byMark(chart(style0, [raw(0)])).length, 0)
  const snapshot = doc(c)
  assert.deepEqual(E.validate(JSON.parse(JSON.stringify(snapshot))), snapshot)
  const p = V.prepare
  for (const [mode, f] of [
    ['unit', () => 1],
    ['raw', (x) => x],
    ['sqrt', Math.sqrt],
    ['log', Math.log1p],
  ]) {
    for (const [anchor, offset] of [
      ['tail', 0],
      ['center', 0.5],
      ['tip', 1],
    ]) {
      const groups = [{ ...data }]
      p(groups, { s: { vectorMode: mode, vectorAnchor: anchor, vectorSize: 0.75 } }, {})
      const [a, b, x, y] = groups[0].points[0]
      assert.deepEqual(groups[0].points.at(4), data.points.at(4))
      near(x - a, 0.75 * 2 * f(5) * 0.6)
      near(y - b, 0.75 * 2 * f(5) * 0.8)
      near(a + offset * (x - a), 0)
      near(b + offset * (y - b), 0)
      assert.equal(groups[0].vectorInfo[4].direction, null)
      assert.equal(groups[0].vectorInfo[2].direction, -90)
      assert.equal(V.value(groups[0].vectorInfo[0], {}, String), '5')
      assert.equal(V.value(groups[0].vectorInfo[4], { vectorTags: 'direction' }, String), '–')
      assert.equal(V.value(groups[0].vectorInfo[0], { vectorTags: 'dx' }, String), '3')
    }
  }
  const old = { shape: 'vectors', points: data.points }
  const a = [old]
  p(a, { s: {} }, {})
  assert.equal(a[0].vectorInfo[0].magnitude, 10)
  assert.deepEqual(old.points, data.points)
  assert.doesNotThrow(() => G.render(chart({}, [{ shape: 'vectors', points: data.points }])))
  assert.throws(() => chart({}, [{ ...data, vectorScale: 1 }]), /disagree/)
  assert.throws(() => chart({}, [{ ...data, components: components.slice(1) }]), /original/)
  assert.throws(() => chart({}, [{ ...data, components: [['3', 4], ...components.slice(1)] }]), /component/)
  assert.throws(() => chart({ vectorSize: -1 }), /vector|positive|number|between|value/i)
})

test('All stroke shapes draw in every anchor and scale mode. Direction follows inverted and swapped axes', () => {
  for (const vectorMark of V.choices.vectorMark)
    for (const vectorAnchor of V.choices.vectorAnchor)
      for (const vectorMode of V.choices.vectorMode) {
        const c = chart({ ...style0, vectorMark, vectorAnchor, vectorMode })
        const svg = G.render(c)
        assert.doesNotMatch(svg, /undefined|NaN|Infinity|−…/)
      }
  for (const invertX of [true, false])
    for (const invertY of [true, false])
      for (const horizontal of [true, false]) {
        const marks = trace(chart({ ...style0, invertX, invertY, horizontal }))
        const tip = marks.find((v) => v.kind === 'text' && v.text === '0°')
        const opposite = marks.find((v) => v.kind === 'text' && v.text === '180°')
        const axis = horizontal ? 'y' : 'x'
        assert.equal(tip[axis] > opposite[axis], !invertX)
        const vertical = horizontal ? 'x' : 'y'
        assert.equal(
          marks.find((v) => v.text === '90°')[vertical] > marks.find((v) => v.text === '−90°')[vertical],
          horizontal !== invertY,
        )
        assert.equal(marks.find((v) => v.vector?.index === 3).fill, '#cb463e')
      }
  for (const vectorColor of V.choices.vectorColor) {
    const c = chart({ ...style0, vectorColor, vectorMax: 7, vectorKey: false })
    assert.equal(
      trace(c).some((v) => ['Direction', 'Length', 'ΔX', 'ΔY'].includes(v.text)),
      false,
    )
    const t = chart({ ...style0, vectorColor }, [{ shape: 'vectors', points: [[0, 0, 0, 0]] }])
    assert.doesNotMatch(G.render(t), /NaN|Infinity/)
  }
})

test('The reference is measured in raw data units and stays separate from editable vector rows', () => {
  const c = chart({ ...style0, vectorColor: 'magnitude', vectorReference: 3, vectorMax: 10 })
  const ref = trace(c).find((v) => v.vector && v.vector.index === null)
  near(length(ref), length(byMark(c)[1]))
  assert.ok(trace(c).some((v) => v.text === 'Length 3'))
  assert.ok(trace(c).some((v) => v.text === '10'))
  assert.equal(release(doc(c)).doc.things.filter((v) => v.construction).length, 5)
  assert.throws(() => G.render(chart({ ...style0, equal: false, vectorReference: 1 })), /equal axes/)
  assert.throws(() => G.render(chart({ ...style0, vectorReference: 1e6 })), /choose a vector reference/i)
  assert.equal(trace(chart({ ...style0, vectorZero: false })).length, trace(chart(style0)).length - 1)
})

test('Twenty width shapes release as editable paths and preserve both sides, centering and order', () => {
  const ink = V.choices.vectorMark.slice(3)
  assert.equal(ink.length, 20)
  for (const vectorMark of ink) {
    const c = chart({ ...style0, vectorMark, vectorWeight: 1.75 })
    const original = doc(c, { rot: 11 })
    const { doc: result } = release(original)
    const curves = result.things.filter((v) => v.construction)
    assert.equal(curves.length, 5)
    assert.ok(result.things.find((v) => v.id === 'graph').hidden)
    for (const [j, o] of curves.entries()) {
      const settings = o.construction.settings
      assert.deepEqual(settings.profile, P.profiles[vectorMark])
      assert.equal(settings.smooth, !P.linearProfile(vectorMark))
      assert.equal(o.rot, 11)
      assert.equal(o.color, byMark(c)[j].fill)
      const native = pressureGeometry(o, P)
      assert.equal(!!native, !settings.profile.some((v) => v[2]), vectorMark)
      const revised = P.create([o], { action: 'revise', widthEdits: [{ index: 1, pixels: 19 }] })[0]
      const handle = P.inspect(revised, { pressure: true }).pressure.handles[1]
      near(handle.left + handle.right, 19)
    }
    assert.deepEqual(E.validate(JSON.parse(JSON.stringify(result))), result)
  }
  const compact = release(doc(chart({ ...style0, values: false, vectorColor: 'series' })), {
    detail: 'compact',
  }).doc
  assert.ok(compact.things.every((o) => !o.layerName?.endsWith(' marks') || !o.construction))
})

test('A straight stroke keeps exact cubic sides after a save and the prior sampled outline still exports', () => {
  const a = { kind: 'line', id: 's', x: 42, y: 12, w: 548, h: 52, color: '#226645', weight: 8 }
  for (const samples of [undefined, 346]) {
    const [q] = P.create([a], { action: 'profile', profile: 'spindle', width: 30, samples, live: true })
    if (!samples) assert.match(q.d, /c/i)
    const profile = pressureGeometry(q, P)
    assert.ok(profile)
    const stale = structuredClone(q)
    stale.construction.settings.width *= 3
    assert.equal(pressureGeometry(stale, P), undefined)
  }
})

test('MCP can preview a chat revision, apply it without changing data and release the selected plot', async () => {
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
  ).execute
  const source = JSON.parse(read(new URL('../examples/motion-fields.cellfolio', import.meta.url)))
  const { id } = await run('import_figure', { project: source })
  const fields = await run('chart_guide', { search: 'vector' })
  assert.ok(fields.fields.includes('vectorMark'))
  const chartAt = (key, obj = 'flow0') => records.get(key).doc.things.find((o) => o.id === obj).chart
  const original = chartAt(id)
  const question = 'Color the arrows by length and normalize the arrows and use a spindle for each vector'
  const result = await run('assist_figure', {
    id,
    ids: ['flow0'],
    question,
    preview: true,
    useModel: false,
  })
  assert.ok(result.preview.startsWith('data:image/png;base64,'))
  assert.equal(result.edit.arguments.dryRun, true)
  assert.equal(records.size, 1)
  const { id: edited } = await run(result.edit.name, { ...result.edit.arguments, dryRun: false })
  const now = chartAt(edited)
  assert.equal(now.style.vectorMode, 'unit')
  assert.equal(now.style.vectorColor, 'magnitude')
  assert.equal(now.style.vectorMark, 'spindle')
  assert.deepEqual(now.plot, original.plot)
  assert.deepEqual(chartAt(edited, 'flow1'), chartAt(id, 'flow1'))
  assert.deepEqual(records.get(id).doc.sheets, records.get(edited).doc.sheets)
  const changes = R.intent('Center the arrows and label each vector with its angle and hide the vector key')
  const plan = R.plan(now, changes)
  assert.equal(plan.style.vectorTags, 'direction')
  assert.equal(plan.style.vectorKey, false)
  assert.throws(
    () =>
      R.plan(
        chart({}, [
          {
            shape: 'points',
            points: [
              [0, 1],
              [1, 1],
            ],
          },
        ]),
        changes,
      ),
    /vector field/,
  )
  assert.equal(R.intent('Do not center the arrows'), null)
  const { id: released } = await run('edit_figure', {
    id: edited,
    commands: [{ op: 'releaseChart', ids: ['flow0'], options: { detail: 'separate' } }],
  })
  assert.equal(records.get(released).doc.things.filter((o) => o.construction).length, 120)
})
