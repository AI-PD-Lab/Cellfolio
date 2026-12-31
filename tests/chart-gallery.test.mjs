import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Resvg } from '@resvg/resvg-js'
import { ScienceData as S, Worksheets as W, ScientificDrawing as D } from '../scripts/common.mjs'

const source = W.asSheet({ headers: ['Mass'], rows: [[1], [2]] }, 'Study', 'plot_source')
const panel = (p, s = {}) =>
  S.linked(
    source,
    {
      method: 'beeswarm',
      title: 'Chart',
      plots: [{ title: 'Assessment', x: 'Study', y: 'Response', ...p }],
    },
    0,
    'plot',
    { columns: [0] },
    s,
  )
const series = (shape, points) => ({ name: '<test image>', shape, points, paint: 0 })

test('Swarm packing preserves coordinates and avoids overlap in supported densities', () => {
  const vals = Array.from({ length: 35 }, (_, i) => (i * 31) % 12)
  for (const direction of [0, 1, -1]) {
    const { r, offsets } = D.packDots(vals, 5, 80, direction)
    assert.ok(r > 0.48 && r < 5)
    assert.deepEqual(D.packDots(vals, 5, 80, direction), { r, offsets })
    for (const [i, d] of offsets.entries()) {
      assert.ok(Math.abs(d) + r <= 80 && direction * d >= 0)
      for (let j = 0; j < i; j++) assert.ok(Math.hypot(d - offsets[j], vals[i] - vals[j]) >= 2 * r + 0.5999)
    }
  }
  const compact = D.packDots(Array(20000).fill(0), 12, 7, 1, 1)
  assert.equal(compact.r, 0.48)
  assert.ok(compact.offsets.every((x) => x >= 0 && x <= 7))
})
test('Bounded vector shapes, category labels and both orientations survive conversion', () => {
  const p = {
    categories: ['<study>'],
    series: [
      series('rainRight', [
        [0, 1],
        [0, 2],
        [0, 3],
      ]),
      series('cloudLeft', [
        [0, 1, 0.25],
        [0, 2, 1],
        [0, 3, 0.2],
      ]),
      series('box', [[0, 2, 1.5, 2.5, 1, 3]]),
    ],
  }
  for (const horizontal of [false, true]) {
    const chart = panel(p, {
      horizontal,
      swarmWidth: 0.65,
      swarmGap: 2.1,
      densityWidth: 0.85,
      whiskerWidth: 0.6,
    })
    const svg = D.svg(chart)
    assert.match(svg, /&lt;study&gt;/)
    assert.doesNotMatch(svg, /<image|<study>|NaN|Infinity|undefined/)
    assert.ok(new Resvg(svg).render().width > 0)
  }
  assert.throws(() => S.style({ swarmGap: 40 }), /swarmGap/)
  assert.throws(() => S.plot({ series: [series('rainLeft', [[1]])] }), /numeric/)
  assert.throws(() => S.plot({ series: [series('cloudLeft', [[0, 2, 1.1]])] }), /density/)
  assert.throws(() => S.plot({ series: [series('fan', [[0, 1, 2, 3, 4, NaN]])] }), /numeric/)
})
test('Vector-field angles, reversed axes and two-dimensional error bars stay editable', () => {
  const p = {
    equal: true,
    invertY: true,
    series: [
      series('vectors', [
        [0, 0, 1, 1],
        [1, 1, 2, 2],
      ]),
      series('xyerror', [[1, 1, 0, 2, 0, 2]]),
    ],
  }
  assert.equal(S.plot(p).equal, true)
  assert.equal(S.plot(p).invertY, true)
  const svg = D.svg(panel(p))
  assert.doesNotMatch(svg, /NaN|Infinity|undefined/)
  assert.notEqual(svg, D.svg(panel(p, { errors: 'none' })))
  assert.notEqual(svg, D.svg(panel(p, { invertY: false })))
  assert.throws(
    () => D.svg(panel({ ...p, series: [series('vectors', [[1, 1, 2, 2]])] }, { xScale: 'log' })),
    /linear/,
  )
})

test('Circular and part charts reject mismatched data and extreme grid sizes', () => {
  const plot = (shape, points, categories) => ({ categories, series: [series(shape, points)] })
  assert.throws(() => S.plot(plot('waffle', [[0, 5, 999999999]])), /tile/)
  assert.throws(() => S.plot(plot('ternary', [[0.5, 0.5, 0.5]], ['A', 'B', 'C'])), /fractions/)
  assert.throws(() => S.plot(plot('polar', [[0, -2]])), /radii/)
  assert.throws(
    () =>
      S.plot(
        plot(
          'rings',
          [
            [0, 5],
            [1, 1],
          ],
          ['A'],
        ),
      ),
    /ring/,
  )
  assert.throws(
    () =>
      S.plot(
        plot(
          'roseArea',
          [
            [1, 2, -1, 3],
            [2, 3, 0, 1],
            [3, 4, 0, 2],
          ],
          ['One', 'Two', 'Three'],
        ),
      ),
    /limits/,
  )
  assert.throws(
    () => S.plot({ series: [series('line', [[1, 2]]), series('waffle', [[0, 1, 100]])] }),
    /matching/,
  )
  assert.throws(() => S.style({ gridLevels: 1.75 }), /gridLevels/)
  assert.throws(() => S.style({ startAngle: 720 }), /startAngle/)
  assert.throws(() => S.style({ innerRadius: 1 }), /innerRadius/)
  assert.throws(
    () =>
      D.svg(
        panel(
          plot('polar', [
            [0, 2],
            [90, 4],
          ]),
          { yMax: 3 },
        ),
      ),
    /maximum/,
  )
})
test('Specialty charts export to vectors with hidden series, rotated arc labels and typed clipping', () => {
  const p = {
    series: [
      {
        ...series('rings', [
          [0, 1],
          [1, 10],
        ]),
        name: 'Set A',
      },
      {
        ...series('rings', [
          [0, 2],
          [1, 5],
        ]),
        paint: 1,
      },
    ],
    categories: ['<test>', 'A & B'],
  }
  const svg = D.svg(panel(p, { values: true, startAngle: 45, clockwise: false, innerRadius: 0.3 }))
  assert.doesNotMatch(svg, /<test>|<image|NaN|undefined|Infinity/)
  assert.match(svg, /&lt;test&gt;/)
  assert.match(svg, /66\.7%/)
  const one = D.svg(panel(p, { values: true, tones: [{}, { hidden: true }] }))
  assert.match(one, /100\.0%/)
  assert.doesNotMatch(one, /66\.7%/)
  const waffle = { series: [series('waffle', [[0, 1, 4]]), { ...series('waffle', [[1, 1, 5]]), paint: 1 }] }
  const grid = D.svg(panel(waffle, { tileShape: 'circle', legend: 'none', tones: [{}, { hidden: true }] }))
  assert.equal(grid.match(/<circle /g).length, 9)
  assert.throws(() => D.svg(panel(waffle, { tones: [{ hidden: true }, { hidden: true }] })), /visible/)
})

test('Clustered matrix coordinates and branch ordering are validated before drawing', () => {
  const p = {
    categories: ['first', 'second'],
    rowLabels: ['A', 'B'],
    series: [
      series('treeGrid', [
        [0, 0, 1, 1, 0],
        [1, 0, 2, 1, 0],
        [0, 1, 3, 2, 0],
        [1, 1, 4, 2, 0],
      ]),
      series('rowTree', [[0, 1, 0, 0, 4, 0]]),
    ],
  }
  const svg = D.svg(panel(p, { treeWeight: 2, heat: 'magma', heatValues: true }))
  assert.doesNotMatch(svg, /NaN|undefined|Infinity/)
  assert.match(svg, /first/)
  assert.match(svg, /stroke-width="2"/)
  assert.throws(
    () => S.plot({ ...p, series: [p.series[0], series('rowTree', [[1, 8, 2, 0, 7, 0]])] }),
    /dendrogram/,
  )
  assert.throws(
    () =>
      S.plot({
        ...p,
        series: [
          series('treeGrid', [
            [0, 0, 1, 0, 0],
            [0, 0, 1, 0, 0],
          ]),
          p.series[1],
        ],
      }),
    /position/,
  )
  assert.throws(() => S.plot({ ...p, series: [series('dotGrid', [[0, 0, 1, -1]])] }), /areas/)
  assert.throws(() => S.plot({ ...p, series: [series('leafColor', [[0, 0]])] }), /cells/)
})
test('Dot keys and plotted areas use identical radii', () => {
  const p = {
    categories: ['Time'],
    rowLabels: ['A', 'B'],
    series: [
      series('dotGrid', [
        [0, 0, 1, 4],
        [0, 1, 2, 1],
      ]),
    ],
  }
  const svg = D.svg(panel(p))
  const radii = Array.from(svg.matchAll(/<circle [^>]+? r="([^"]+)"/g), (v) => +v[1])
  assert.equal(radii.length, 5)
  assert.equal(radii[0], radii.at(-1))
  assert.ok(Math.abs(radii[0] - 2 * radii[1]) < 0.0011)
})

test('Flow geometry validates endpoints, stages, weights, set masks and plain text labels', () => {
  const graph = {
    series: [
      {
        ...series('riverNode', [
          [0, 0, 4, 0],
          [1, 0, 4, 0],
        ]),
        labels: ['<A>', 'B'],
      },
      series('riverLink', [[0, 1, 4, 0, 1]]),
    ],
  }
  const svg = D.svg(panel(graph, { values: true }))
  assert.match(svg, /&lt;A&gt;/)
  assert.doesNotMatch(svg, /<A>|NaN|undefined/)
  assert.throws(
    () => S.plot({ ...graph, series: [graph.series[0], series('riverLink', [[0, 1, 40, 0, 1]])] }),
    /balance/,
  )
  assert.throws(
    () => S.plot({ ...graph, series: [graph.series[0], series('riverLink', [[1, 8, 2, 0, 5]])] }),
    /links/,
  )
  assert.throws(
    () =>
      S.plot({
        categories: ['A', 'B'],
        series: [
          series('setVenn', [[4, 2]]),
          series('setTotals', [
            [0, 1],
            [1, 1],
          ]),
        ],
      }),
    /counts/,
  )
  const set = {
    categories: ['A', 'B'],
    series: [
      series('setVenn', [
        [1, 12],
        [2, 34],
        [3, 56],
      ]),
      series('setTotals', [
        [0, 68],
        [1, 90],
      ]),
    ],
  }
  const overlap = D.svg(panel(set))
  for (const n of [12, 34, 56]) assert.ok(overlap.includes('>' + n + '</text>'))
  assert.throws(
    () =>
      S.plot({
        series: [
          {
            ...series('nodeMap', [
              [0, 1, 2, 0],
              [0, 2, 2, 0],
            ]),
            labels: ['A', 'B'],
          },
          series('nodeLink', [[0, 2, 1, 1]]),
        ],
      }),
    /connections/,
  )
})

test('Clustered categories retain their hit labels and value positions for both orientations', () => {
  const plot = {
    categories: ['First', 'Second'],
    slotWidth: 0.42,
    series: [
      series('barerror', [
        [-0.21, 7, 5, 8],
        [0.79, 10, 7, 13],
      ]),
      {
        ...series('barerror', [
          [0.21, 6, 5, 9],
          [1.21, 8, 7, 9],
        ]),
        name: 'Pair 2',
        paint: 1,
      },
      series('strip', [
        [-0.21, 9],
        [0.79, 12],
      ]),
    ],
  }
  for (const horizontal of [false, true]) {
    const chart = panel(plot, { horizontal, fill: 'solid' })
    const audit = { collect: true }
    const svg = D.render(chart, null, audit)
    assert.equal(chart.plot.slotWidth, 0.42)
    assert.doesNotMatch(svg, /NaN|Infinity|undefined/)
    const samples = [...audit.samples.values()]
    assert.equal(samples.length, 6)
    assert.deepEqual(
      samples.map((v) => v.xLabel),
      Array.from({ length: 3 }, () => plot.categories).flat(),
    )
    const coord = horizontal ? 'cy' : 'cx'
    const step = samples[1][coord] - samples[0][coord]
    assert.ok(Math.abs((samples[2][coord] - samples[0][coord]) / step - 0.42) < 1e-6)
    assert.ok(Math.abs((samples[4][coord] - samples[0][coord]) / step) < 0.1)
  }
  assert.throws(() => S.plot({ ...plot, slotWidth: 8 }), /within the category/)
})

test('Error strokes respect the displayed directions without changing either limit', () => {
  const data = [
    [4, 5, 1, 7, 2, 8],
    [5, 4, 1, 7, 3, 6],
  ]
  const plot = { series: [series('xyerror', data)] }
  for (const horizontal of [false, true])
    for (const invertY of [true, false]) {
      const style = {
        horizontal,
        invertY,
        xErrorSide: 'minus',
        errorWeight: 2.4,
        errorColor: '#991233',
        tones: [{ errorPattern: 'dash', errorColor: '#541938', errorSide: 'plus' }],
      }
      const chart = panel(plot, style)
      const trace = []
      D.render(chart, (e) => trace.push(e))
      const drawn = trace.filter((v) => v.stroke === '#541938')
      assert.equal(drawn.length, 8)
      assert.equal(drawn.filter((e) => e.pattern === 'dash').length, 4)
      assert.ok(drawn.every((e) => e.sw === 2.4))
      const full = D.svg(panel(plot, { ...style, xErrorSide: 'both', tones: [{ errorSide: 'both' }] }))
      assert.equal((full.match(/stroke="#991233"/g) || []).length, 12)
      assert.deepEqual(chart.plot.series[0].points, data)
    }
  const transfer = S.matchStyle(
    { errorSide: 'plus', tones: [{ errorSide: 'minus' }] },
    { errorSide: 'minus', tones: [{ errorColor: '#01452f', errorSide: 'plus' }] },
  )
  assert.equal(transfer.tones[0].errorColor, '#01452f')
  assert.equal(transfer.tones[0].errorSide, 'minus')
  assert.equal(transfer.errorSide, 'plus')
  const beyond = {
    series: [
      series('error', [
        [1, 1, -1, 3],
        [2, 2, 0, 4],
      ]),
    ],
  }
  assert.throws(() => D.svg(panel(beyond, { yScale: 'log' })), /positive|log/i)
  assert.doesNotMatch(D.svg(panel(beyond, { yScale: 'log', errorSide: 'plus' })), /NaN|Infinity|undefined/)
})

test('Ribbons, limit lines and sampled bars retain both worksheet bounds', () => {
  const values = [
    [0, 1, 1, 1],
    [1, 1, 1, 1],
    [1, 0.8, 0.5, 0.9],
    [3, 0.8, 0.5, 0.9],
    [3, 0.6, 0.3, 0.85],
    [4, 0.3, 0.05, 0.65],
  ]
  const plot = { series: [series('band', values)] }
  const ink = '#da5303'
  for (const horizontal of [false, true])
    for (const invertY of [true, false]) {
      const style = {
        horizontal,
        invertY,
        bandMode: 'lines',
        errorPattern: 'dash',
        errorColor: ink,
        errorWeight: 1.55,
      }
      function strokes(s) {
        const trace = []
        const chart = panel(plot, { ...style, ...s })
        D.render(chart, (e) => trace.push(e))
        assert.deepEqual(chart.plot.series[0].points, values)
        return trace.filter((v) => v.stroke === ink)
      }
      const limits = strokes({})
      assert.equal(limits.length, 2)
      assert.ok(limits.every((v) => v.sw === 1.55 && v.pattern === 'dash' && !v.d.endsWith('Z')))
      for (const mode of ['none', 'fill']) assert.equal(strokes({ bandMode: mode }).length, 0)
      assert.equal(strokes({ tones: [{ bandMode: 'lines', errorSide: 'plus' }] }).length, 1)
      // Four unique X values, first with zero width. The stride selects X=0,3.
      const bars = strokes({ tones: [{ bandMode: 'bars', bandEvery: 2 }] })
      assert.equal(bars.length, 3)
      assert.equal(bars.filter((v) => v.pattern === 'dash').length, 1)
      assert.equal(strokes({ bandMode: 'bars', caps: 0 }).length, 3)
      assert.equal(strokes({ bandMode: 'bars', errorSide: 'minus' }).length, 6)
      assert.equal(strokes({ bandMode: 'ribbon', errorSide: 'plus' }).length, 1)
      const tagged = { ...style, tones: [{ bandMode: 'fill', band: 0.6, errorColor: ink }] }
      const next = S.matchStyle({ tones: [{ errorSide: 'minus' }] }, tagged)
      assert.equal(next.tones[0].errorSide, 'minus')
      assert.equal(next.tones[0].band, 0.6)
      assert.equal(next.tones[0].bandMode, 'fill')
      assert.equal(next.bandMode, 'lines')
    }
  assert.throws(() => S.style({ bandEvery: 0.5 }), /bandEvery/)
  const f = {
    series: [
      series('fan', [
        [1, 4, 0, 9, 2, 6],
        [2, 4, 1, 7, 2, 6],
      ]),
    ],
  }
  for (const bandMode of ['lines', 'ribbon', 'fill', 'bars', 'none']) {
    const chart = panel(f, { bandMode, errorColor: ink, errorSide: 'plus', yScale: 'log' })
    const svg = D.svg(chart)
    assert.doesNotMatch(svg, /undefined|NaN|Infinity/)
    assert.ok(new Resvg(svg).render().height > 0)
    if (bandMode === 'lines') assert.equal(svg.split('stroke="' + ink + '"').length - 1, 2)
  }
  const spec = S.styleSchema().properties
  assert.ok(spec.tones.items.properties.bandMode.enum.includes('bars'))
  assert.equal(spec.bandEvery.type, 'integer')
})
