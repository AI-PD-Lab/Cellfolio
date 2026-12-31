import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Resvg } from '@resvg/resvg-js'
import { ScienceData as S, Worksheets as W, ScientificDrawing as D, engine } from '../scripts/common.mjs'

const sheet = (id = 'original', value = 2) =>
  W.asSheet({ headers: ['Recorded'], rows: [[value], [value + 2]] }, 'Values', id)
const results = (v, method = 'plot') => ({
  method,
  title: 'Example',
  software: { Cellfolio: '3.0' },
  notes: ['Synthetic test'],
  plots: [
    {
      title: 'Record <angle>',
      x: 'Time',
      y: 'Value',
      series: [
        {
          name: 'Series',
          shape: 'linepoints',
          points: [
            [1, v],
            [3, v + 2],
          ],
        },
      ],
    },
  ],
  tables: [{ name: 'Summary', headers: ['Mean'], rows: [[v + 1]] }],
})
const diagram = (chart) => ({ id: 'graph', kind: 'chart', x: 10, y: 15, w: 440, h: 290, chart })
const scene = (things = [], sheets = []) => ({ name: 'Labeled data', w: 1000, h: 700, things, sheets })

test('Spreadsheet parsing preserves quotes, multiline cells, missing values and duplicate labels', () => {
  const text = '\uFEFFGroup,Score,Score,\r\n"ab,cd",2,"say ""hi""",\r\n"N\n2",4,,5'
  const rows = W.parse(text)
  assert.deepEqual(rows[1], ['ab,cd', '2', 'say "hi"', ''])
  assert.deepEqual(rows[2], ['N\n2', '4', '', '5'])
  assert.deepEqual(W.parse(W.delimited(rows, ',')), rows)
  assert.deepEqual(W.fromGrid(rows).headers, ['Group', 'Score', 'Score (2)', 'D'])
  assert.equal(W.column(0), 'A')
  assert.equal(W.column(25), 'Z')
  assert.equal(W.column(26), 'AA')
  assert.equal(W.column(255), 'IV')
  assert.equal(W.delimited([[' =TEST()', '-1.42', '@func()']], ',', true), "' =TEST(),-1.42,'@func()")
  assert.throws(() => W.parse('"test'), /closing/)
  assert.throws(() => W.parse('x'.repeat(4097)), /cell/)
  const method = { design: 'groups', min: 1, max: 4 }
  assert.deepEqual(
    W.selectColumns(['Name', 'A', 'B'], method, null, [
      ['T', 2, '1'],
      ['Q', 4, null],
    ]),
    [1, 2],
  )
  assert.deepEqual(W.selectColumns(['Name', 'A', 'B'], method, ['B', 'A']), [2, 1])
})

test('Saved plots and tables are real vector graphics with escaped labels', () => {
  const source = sheet()
  const r = results(5)
  r.tables[0].rows.push(['<script>alert(1)</script>'])
  const graph = S.linked(
    source,
    r,
    0,
    'plot',
    { columns: [0] },
    { theme: 'mono', xScale: 'log', ratio: 'wide' },
  )
  const doc = engine.validate(scene([diagram(graph)], [source]))
  const round = engine.validate(JSON.parse(JSON.stringify(doc)))
  assert.deepEqual(round, doc)
  const svg = D.svg(round.things[0].chart)
  assert.match(svg, /&lt;angle&gt;/)
  assert.doesNotMatch(svg, /NaN|Infinity|<image|<script/)
  assert.equal(new Resvg(svg).render().width, 800)
  const table = D.svg(S.linked(source, r, 0, 'table'))
  assert.doesNotMatch(table, /<script/)
  assert.match(table, /&lt;script/)
  assert.ok(new Resvg(table).render().height > 0)
})

test('Chart, workbook and image contracts reject unsafe settings while preserving valid snapshots', () => {
  const graph = results(1).plots[0]
  assert.throws(() => S.chart({ plot: graph, table: {} }), /one graph/)
  assert.throws(() => S.chart({ plot: { series: [{ shape: 'box', points: [[1, 2]] }] } }), /numeric/)
  assert.throws(
    () => S.chart({ plot: { series: [{ shape: 'points', points: [[1, Infinity]] }] } }),
    /numeric/,
  )
  assert.throws(() => D.svg(S.chart({ plot: results(-1).plots[0], style: { yScale: 'log' } })), /positive/)
  assert.throws(() => S.sheets([sheet(), sheet()]), /unique/)
  assert.throws(() => S.sheets([{ ...sheet(), headers: ['A', 'A'] }]), /unique/)
  assert.throws(() => S.sheets([{ ...sheet(), rows: [[1, 2]] }]), /number of cells/)
  const data = S.imageLab({
    sources: [{ name: '/data/run/frame.png', bytes: 'aGVsbG8=' }],
    recipe: { position: { z: 1 }, steps: [{ op: 'filters.gaussian', params: { sigma: 2 } }] },
  })
  assert.equal(data.sources[0].name, 'frame.png')
  assert.equal(data.recipe.steps[0].params.sigma, 2)
  assert.throws(() => S.imageLab({ sources: [{ bytes: 'file:///tmp/other' }] }), /stored image/)
  assert.throws(
    () => S.imageLab({ sources: [{ sample: 'stack' }], recipe: { steps: Array(81).fill({ op: 'foo' }) } }),
    /recipe/,
  )
  assert.throws(() =>
    S.binding({ sheet: 'd', method: 'meanbar', options: JSON.parse('{"__proto__":{"bad":1}}') }),
  )
})

test('Chained tables, plots and analyses update atomically and reuse identical calculations', async () => {
  const t = sheet()
  const derived = W.fromResult(results(2, 'prepare'), 0, t, {}, 'second')
  const result = results(3, 'graph')
  const graph = S.linked(derived, result, 0, 'plot', {}, { palette: 'orchard', subtitle: 'Recalculate' })
  const table = S.linked(derived, result, 0, 'table')
  const d = scene([diagram(graph), { ...diagram(table), id: 'table' }], [derived, t])
  const calls = []
  const calculate = async ({ method, table }) => {
    calls.push(method)
    return results(table.rows[0][0], method)
  }
  assert.deepEqual((await W.refresh(d, calculate)).logs, [])
  t.revision++
  t.rows[0][0] = 42
  const baseline = JSON.stringify(d)
  const { doc, logs } = await W.refresh(d, calculate)
  assert.deepEqual(calls, ['prepare', 'graph'])
  assert.equal(logs.length, 3)
  assert.equal(doc.sheets[0].rows[0][0], 43)
  assert.equal(doc.things[0].chart.plot.series[0].points[0][1], 43)
  assert.equal(doc.things[1].chart.table.rows[0][0], 44)
  assert.equal(doc.things[1].chart.link.revision, 2)
  assert.equal(doc.things[0].chart.style.subtitle, 'Recalculate')
  assert.deepEqual((await W.refresh(doc, calculate)).logs, [])
  assert.equal(JSON.stringify(d), baseline)
  await assert.rejects(
    W.refresh(d, async () => {
      throw Error('Insufficient data')
    }),
    /Insufficient data/,
  )
  assert.equal(JSON.stringify(d), baseline)
  assert.throws(
    () => S.sheets([derived, { ...t, source: { sheet: 'second', method: 'circular' } }]),
    /Circular/,
  )
})

test('Automatic panel placement respects earlier artwork, locks and portrait pages', () => {
  const left = { id: 'a', kind: 'rect', x: 10, y: 10, w: 360, h: 650 }
  const doc = scene([left])
  const [x, y, w, h] = S.placement(doc, 650, 430)
  assert.ok(x > left.x + left.w && x + w < doc.w && y > 0 && y + h < doc.h)
  const first = { id: 'image', kind: 'image', x: 12, y: 14, w: 400, h: 300 }
  const second = diagram(S.chart({ plot: results(2).plots[0] }))
  for (const [width, height] of [
    [1200, 650],
    [620, 900],
  ]) {
    const value = { ...scene([first, second]), w: width, h: height }
    const {
      things: [a, b],
    } = S.pairedPanels(value, 'image', 'graph')
    assert.ok(width > height ? a.x + a.w < b.x : a.y + a.h < b.y)
    assert.ok(Math.abs(a.w / a.h - first.w / first.h) < 1e-10)
    assert.ok(a.x >= 0 && a.y >= 0 && b.x + b.w <= width && b.y + b.h <= height)
  }
  const both = scene([{ ...first, locked: true }, second])
  assert.equal(S.pairedPanels(both, 'image', 'graph'), both)
  assert.equal(first.x, 12)
})

test('Editable images feed dependent sheets and figures, with safe detach and rollback', async () => {
  const result = { image: 0, images: [{ calibration: { unit: 'µm' } }], ...results(3, 'measure') }
  const image = {
    id: 'img',
    kind: 'image',
    src: 'data:image/png;base64,QQ==',
    x: 20,
    y: 10,
    w: 400,
    h: 300,
    imageLab: { sources: [{ sample: 'spots' }], recipe: { steps: [] } },
  }
  const link = W.imageLink('img', result, 0)
  const measured = W.asSheet(result.tables[0], 'ROI means', 'data', { imageResult: link })
  const copy = W.asSheet(measured, 'Copy', 'independent')
  assert.equal(copy.imageResult, undefined)
  const profile = diagram(
    S.chart({ plot: result.plots[0], imageResult: W.imageLink('img', result, 0, true) }),
  )
  const chart = { ...diagram(S.linked(measured, result)), id: 'linked' }
  const doc = engine.validate(scene([image, profile, chart], [measured, copy]))
  const names = W.dependents(doc, 'img')
  assert.deepEqual(names, ['ROI means', 'Record <angle>'])
  const recalc = async ({ table }) => results(table.rows[0][0])
  const next = await W.imageUpdate(doc, 'img', results(9), recalc)
  assert.equal(next.doc.sheets[0].revision, 2)
  assert.equal(next.doc.sheets[0].rows[0][0], 10)
  assert.equal(next.doc.sheets[1].rows[0][0], 4)
  assert.equal(next.doc.things[1].chart.plot.series[0].points[0][1], 9)
  assert.equal(next.doc.things[2].chart.plot.series[0].points[0][1], 10)
  await assert.rejects(W.imageUpdate(doc, 'img', { tables: [], plots: [] }, recalc), /missing/)
  await assert.rejects(
    W.imageUpdate(doc, 'img', { tables: [{ name: 'Summary', headers: ['Count'] }] }, recalc),
    /columns/,
  )
  assert.equal(doc.sheets[0].rows[0][0], 4)
  const { doc: detached } = await W.imageUpdate(doc, 'img', {}, recalc, { detach: true })
  assert.equal(detached.sheets[0].imageResult, undefined)
  assert.equal(detached.things[1].chart.imageResult, undefined)
  assert.deepEqual(detached.things[1].chart.plot, doc.things[1].chart.plot)
  assert.deepEqual(detached.things[2].chart, doc.things[2].chart)
  const removed = engine.validate({ ...doc, things: doc.things.slice(1) })
  assert.deepEqual(W.dependents(removed, 'img'), [])
})

test('Linked statistical brackets use the current adjusted probability, including on horizontal plots', () => {
  const make = (p) =>
    S.plot({
      title: 'Example',
      x: 'Group',
      y: 'Value',
      categories: ['A', 'B', 'C'],
      series: [
        {
          name: 'values',
          shape: 'strip',
          points: [
            [0, 1],
            [1, 2],
            [2, 4],
          ],
        },
      ],
      tests: [
        { a: 0, b: 1, p, test: 'Holm', adjusted: true },
        { a: 1, b: 2, p: 0.8, test: 'Holm', adjusted: true },
        { a: 0, b: 2, p: 0.001, test: 'Holm', adjusted: true },
      ],
    })
  const style = S.style({ testMode: 'chosen', testFormat: 'both', testPairs: ['0-1'] })
  for (const horizontal of [false, true]) {
    const svg = (p) => D.svg({ plot: make(p), style: { ...style, horizontal } })
    assert.match(svg(0.012), /\*  adj\. p = 0.012/)
    assert.match(svg(0.81), /ns  adj\. p = 0.81/)
    assert.doesNotMatch(svg(0.81), /0\.012</)
    assert.ok(new Resvg(svg(0.00002)).render().width > 0)
  }
  assert.equal(S.testsFor(make(0.02), { testMode: 'control' }).shown.length, 2)
  assert.equal(S.testsFor(make(0.92), { testMode: 'significant' }).shown.length, 1)
  assert.equal(
    S.testsFor(make(0.02), { testMode: 'all', comparisons: [{ a: 1, b: 0, label: 'Custom' }] }).shown
      .length,
    2,
  )
  assert.throws(() => make(-2))
  assert.throws(() => S.style({ testPairs: ['<script>'] }))
})

test('The survival risk table tracks ties and time axis settings without clipping counts', () => {
  const row = {
    name: 'Trial group',
    points: [
      [1, 4, 1, 0],
      [2, 3, 1, 1],
      [4, 1, 1, 0],
    ],
  }
  const plot = S.plot({
    title: 'Survival',
    x: 'Time',
    y: 'Probability',
    series: [
      {
        name: 'Trial',
        shape: 'step',
        points: [
          [0, 1],
          [1, 0.75],
          [2, 0.5],
          [4, 0],
        ],
      },
    ],
    bounds: [0, 4, 0, 1],
    risk: [row],
  })
  const counts = S.riskCounts(row, [0, 1, 1.5, 2, 2.1, 4, 5])
  assert.deepEqual(
    counts.map((v) => v.risk),
    [4, 4, 3, 3, 1, 1, 0],
  )
  assert.deepEqual(
    counts.map((v) => v.events),
    [0, 1, 1, 2, 2, 3, 3],
  )
  assert.deepEqual(
    counts.map((v) => v.censored),
    [0, 0, 0, 1, 1, 1, 1],
  )
  for (const invertX of [true, false]) {
    const c = S.chart({ plot, style: { riskMode: 'full', xStep: 2, invertX } })
    const svg = D.svg(c)
    assert.match(svg, /3 \/ 2 \/ 1/)
    assert.match(svg, /Trial group/)
    assert.ok(S.sizes(c)[1] > 400)
    assert.ok(new Resvg(svg).render().width > 0)
  }
  assert.doesNotMatch(D.svg({ plot, style: { riskMode: 'none' } }), /Number at risk/)
  assert.deepEqual(
    counts.map((v) => v.survival),
    [1, 0.75, 0.75, 0.5, 0.5, 0, null],
  )
  const selected = S.plot({ ...plot, riskTimes: [0, 1.5, 2.4, 4], medians: [2] })
  const styled = {
    plot: selected,
    style: { medianGuides: 'both', riskMode: 'riskPercent', riskSchedule: 'readings', xStep: 2 },
  }
  const svg = D.svg(S.chart(styled))
  assert.match(svg, /At risk  \/  survival probability/)
  assert.match(svg, /3 \/ 75.0%/)
  assert.match(svg, /1 \/ 50.0%/)
  assert.match(svg, /1 \/ 0.0%/)
  assert.match(svg, /1\.5/)
  assert.match(svg, /stroke-dasharray/)
  assert.doesNotMatch(svg, /NaN|undefined/)
  assert.throws(() => S.plot({ ...selected, riskTimes: [0, 2, 1] }), /distinct risk/)
  assert.throws(() => S.plot({ ...selected, medians: [1, 2] }), /median times/)
  assert.throws(
    () => D.svg(S.chart({ ...styled, plot: { ...selected, riskTimes: [1, 1.01] } })),
    /too close/,
  )
  assert.ok(new Resvg(svg).render().width > 0)
  assert.throws(() =>
    S.plot({
      ...plot,
      risk: [
        {
          name: 'Bad',
          points: [
            [1, 4, 1, 0],
            [2, 4, 2, 1],
          ],
        },
      ],
    }),
  )
})

test('The workbook records source paths and updates only the requested branch during preview', async () => {
  const root = sheet()
  const a = W.fromResult(results(3, 'step'), 0, root, {}, 'A')
  const b = W.fromResult(results(4, 'step'), 0, a, {}, 'B')
  const c = W.fromResult(results(5, 'step'), 0, root, {}, 'C')
  root.revision = 2
  const chart = S.linked(b, results(3, 'graph'), 0, 'plot')
  const model = scene([diagram(chart)], [a, b, c, root])
  const chain = W.lineage(model)
  assert.deepEqual(
    chain.map((s) => s.id),
    ['original', 'A', 'B', 'C'],
  )
  assert.deepEqual(chain[0].descendants, ['A', 'B', 'C'])
  assert.ok(chain[2].displays[0].stale)
  const step = async ({ method, table }) => results(table.rows[0][0] * 2, method)
  const next = await W.refresh(model, step, { only: ['B'] })
  assert.deepEqual(
    next.logs.map((s) => s.id),
    ['A', 'B'],
  )
  assert.equal(next.doc.sheets[1].rows[0][0], 11)
  assert.equal(b.rows[0][0], 5)
  assert.deepEqual(
    W.lineage(next.doc).map((s) => s.stale),
    [false, false, false, true],
  )
  assert.deepEqual(
    (await W.refresh(next.doc, step)).logs.map((s) => s.id),
    ['C', 'graph'],
  )
  await assert.rejects(W.revise(model, 'A', { sheet: 'B' }, step), /Circular/)
  assert.throws(() => W.lineage(scene([], [{ ...a, source: { sheet: 'B' } }, b])), /Circular/)
})

test('Saved numeric column choices move with the measurements across structural edits', () => {
  const table = { headers: ['x', 'y', 'value'] }
  const link = { inputHeaders: table.headers, options: { columns: [0, 2] } }
  assert.deepEqual(W.linkedOptions({ headers: ['x', 'y', 'id', 'value'] }, link).columns, [0, 3])
  assert.deepEqual(W.linkedOptions({ headers: ['x', 'y', 'value2'] }, link).columns, [0, 2])
  assert.throws(() => W.linkedOptions({ headers: ['x', 'y'] }, link), /value/)
  assert.throws(
    () => S.sheets([{ ...sheet(), formulas: { text: 'A', count: 1, revision: 1, tokens: [] } }]),
    /calculated/,
  )
})

test('Compact letters preserve every pair decision, including overlapping groups', () => {
  let seed = 437
  const uniform = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const make = (n, probs) =>
    S.plot({
      title: 'Groups',
      categories: Array.from({ length: n }, (_, i) => 'Group ' + (i + 1)),
      series: Array.from({ length: n }, (_, i) => ({ shape: 'strip', points: [[i, i + 2]], paint: i })),
      tests: Array.from({ length: n }, (_, i) =>
        Array.from({ length: i }, (_, j) => ({ a: j, b: i, p: probs(j, i), adjusted: true, test: 'Holm' })),
      ).flat(),
    })
  const simple = make(3, (i, j) => (i === 0 && j === 2 ? 0.05 : 0.1))
  const plain = S.lettersFor(simple)
  assert.deepEqual(
    plain.letters.map((v) => v.label),
    ['a', 'ab', 'b'],
  )
  const alt = S.lettersFor(simple, { testAlphabet: 'upper', testOrder: 'reverse' })
  assert.deepEqual(
    alt.letters.map((v) => v.label),
    ['B', 'AB', 'A'],
  )
  assert.deepEqual(
    S.lettersFor(simple, { tones: [{}, { hidden: true }, {}] }).letters.map((v) => v.label),
    ['a', 'b'],
  )
  assert.deepEqual(
    S.lettersFor(simple, { testAlpha: 0.04 }).letters.map((v) => v.label),
    ['a', 'a', 'a'],
  )
  const incomplete = { ...simple, tests: simple.tests.slice(1) }
  assert.match(S.lettersFor(incomplete).message, /every pair/)
  assert.match(
    S.lettersFor({ ...simple, tests: [simple.tests[0], ...simple.tests.slice(0, 2)] }).message,
    /every pair/,
  )
  assert.throws(() => D.svg({ plot: incomplete, style: { testMode: 'letters' } }), /every pair/)
  for (const n of [2, 3, 7, 9, 16, 30, 40]) {
    for (const threshold of [0, 0.2, 0.5, 0.8, 1]) {
      const raw = make(n, () => (uniform() < threshold ? 0.04 : 0.7))
      const { letters } = S.lettersFor(raw)
      assert.equal(letters.length, n)
      assert.ok(letters.every((v) => v.codes.length > 0))
      assert.deepEqual(S.lettersFor({ ...raw, tests: raw.tests.slice().reverse() }).letters, letters)
      for (const { a, b, p } of raw.tests) {
        assert.equal(
          letters[a].codes.some((c) => letters[b].codes.includes(c)),
          p > 0.05,
        )
      }
    }
  }
  for (const horizontal of [false, true]) {
    const style = S.style({ testMode: 'letters', horizontal, testColor: '#7D1453', testSize: 17 })
    const audit = {}
    D.render({ plot: simple, style }, null, audit)
    assert.deepEqual(audit.compactLetters, plain)
    const svg = D.svg({ plot: simple, style })
    assert.match(svg, />ab<\/text>/)
    assert.match(svg, /#7D1453/)
    assert.ok(new Resvg(svg).render().width > 0)
  }
})
