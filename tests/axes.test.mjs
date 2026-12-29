import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Resvg } from '@resvg/resvg-js'
import { ScienceData as S, ScientificDrawing as D, engine as E } from '../scripts/common.mjs'

const plot = {
  title: 'Measurements',
  x: 'Time',
  y: 'Response',
  series: [
    {
      shape: 'linepoints',
      name: 'First',
      points: [
        [0, 2],
        [5, 5],
        [10, 8],
      ],
      paint: 0,
    },
    {
      shape: 'linepoints',
      name: 'Another',
      points: [
        [0, 20],
        [5, 50],
        [10, 80],
      ],
      paint: 1,
    },
    {
      shape: 'band',
      name: 'Another',
      points: [
        [0, 20, 15, 25],
        [5, 50, 45, 55],
        [10, 80, 75, 85],
      ],
      paint: 1,
      continueSeries: true,
    },
  ],
}
const dual = {
  secondAxis: 'series',
  rightMin: 0,
  rightMax: 100,
  yMin: 0,
  yMax: 10,
  xMin: 0,
  xMax: 10,
  legend: 'none',
  tones: [{ axis: 'left' }, { axis: 'right' }],
}
function render(style, p = plot) {
  const c = S.chart({ plot: p, style: S.styleChange({}, { values: style }) })
  const marks = []
  const svg = D.render(c, (o) => marks.push(o))
  assert.doesNotMatch(svg, /NaN|Infinity|<script/)
  const text = marks.filter((o) => o.kind === 'text')
  return { c, marks, svg, text, points: marks.filter((o) => o.kind === 'ellipse' && o.clip) }
}

test('Two Y axes map series and uncertainty to independent scales in both orientations', () => {
  for (const horizontal of [false, true]) {
    for (const invert of [true, false]) {
      const entry = render({
        ...dual,
        horizontal,
        invertY: invert,
        invertRight: invert,
        rightTitle: 'Right axis',
        references: [{ axis: 'right', value: 50, label: '<limit>' }],
      })
      assert.match(entry.svg, /Right axis/)
      assert.match(entry.svg, /&lt;limit&gt;/)
      assert.equal(entry.points.length, 6)
      const z = horizontal ? 'x' : 'y'
      for (let j = 0; j < 3; j++) assert.ok(Math.abs(entry.points[j][z] - entry.points[3 + j][z]) < 1e-5)
      const v = entry.points[1][z] + entry.points[1][horizontal ? 'w' : 'h'] / 2
      assert.ok(
        entry.marks.some((o) => o.clip && o.pattern === 'dash' && o.d.includes(String(+v.toFixed(3)))),
      )
      const d = E.validate({
        name: 'Trial',
        w: 900,
        h: 630,
        things: [E.item('chart', 0, 0, ...S.sizes(entry.c), { chart: entry.c })],
      })
      assert.ok(E.author.ChartLayers.preview(d.things[0]).compact > 15)
    }
  }
})

test('Paired labels for a unit conversion preserve the underlying values, including negative conversions', () => {
  for (const factor of [1.8, -1.8]) {
    const { c, text } = render({
      ...dual,
      secondAxis: 'units',
      rightFactor: factor,
      rightOffset: 32,
      yStep: 5,
      rightSuffix: ' °F',
      ySuffix: ' °C',
      tones: [{}, { hidden: true }],
    })
    const a = text.find((v) => v.full === '5 °C'),
      b = text.find((v) => v.full === (factor < 0 ? '23 °F' : '41 °F'))
    assert.ok(a && b && a.y === b.y)
    assert.deepEqual(c.plot.series[0].points, plot.series[0].points)
  }
})

test('Axis-specific labels and custom ticks, times, small probabilities and data-coordinate bands', () => {
  const cfg = {
    ...dual,
    xOnlyTicks: true,
    extraTicks: [
      { axis: 'x', value: 0, label: 'Begin' },
      { axis: 'x', value: 5, label: '<mid>' },
      { axis: 'x', value: 10, label: 'End' },
    ],
    references: [
      { axis: 'y', value: 2, end: 6, label: 'Range', strength: 0.75, border: true },
      { axis: 'x', value: 5, label: 'Sample', front: true },
    ],
    yFormat: 'duration',
  }
  const { svg, c } = render(cfg)
  assert.match(svg, /Begin/)
  assert.match(svg, /&lt;mid&gt;/)
  assert.match(svg, /0:00:02/)
  assert.match(svg, /Range/)
  assert.ok(new Resvg(D.svg(c)).render().width > 0)
  const dates = render({ ...dual, xFormat: 'date' })
  assert.ok(dates.text.some((v) => v.full === '1970-01-01'))
  for (const yScale of ['symlog', 'asinh', 'logit', 'sqrt', 'log2', 'log']) {
    const view = render(
      { yScale, yFormat: 'percent' },
      {
        series: [
          {
            shape: 'linepoints',
            points: [
              [0, 0.001],
              [1, 0.5],
              [2, 0.999],
            ],
          },
        ],
      },
    )
    assert.ok(view.points[0].y > view.points[1].y && view.points[1].y > view.points[2].y)
    if (yScale === 'logit') assert.ok(!view.text.some((v) => v.full === '100%' || v.full === '0%'))
  }
})

test('Style copying preserves intended series assignment, and strict MCP settings reject invalid reference or scale data', () => {
  const target = { ...dual, rightMin: 15, tones: [{ axis: 'right', name: 'My series' }, { axis: 'left' }] }
  const changed = S.matchStyle(target, {
    ...dual,
    tones: [{ axis: 'left', color: '#3763CB' }, { axis: 'right' }],
  })
  assert.equal(changed.tones[0].axis, 'right')
  assert.equal(changed.tones[0].color, '#3763CB')
  assert.equal(changed.rightMin, 15)
  const copied = S.matchStyle(target, dual, { copyScales: true })
  assert.equal(copied.tones[0].axis, 'left')
  assert.equal(copied.tones[0].name, 'My series')
  assert.equal(copied.rightMin, 0)
  assert.throws(() => render({ ...dual, tones: [{ axis: 'right' }, { axis: 'right' }] }), /each Y/)
  assert.throws(() => render({ ...dual, rightScale: 'log' }), /limit/)
  assert.throws(() => render({ secondAxis: 'units', rightFactor: 0 }), /factor/)
  assert.throws(() => render({ xOnlyTicks: true }), /custom tick/)
  assert.throws(() => render({ yScale: 'logit' }), /proportion/)
  assert.throws(() => render({ references: [{ axis: 'x', value: 0, color: 'url(x)' }] }), /style/)
  assert.throws(() => render({ extraTicks: [{ axis: 'x', value: 4, onload: 'abc' }] }), /field/)
  assert.equal(S.styleGuide({ field: 'references' }).definition.maxItems, 80)
})

test('Breaks clip each visible segment and preserve true coordinates and a record of hidden samples', () => {
  for (const horizontal of [false, true])
    for (const inverted of [false, true]) {
      const sx = { axis: 'x', from: 2, to: 8, weight: 1, lastWeight: 2, step: 0.5, lastStep: 1 }
      const sy = { axis: 'y', from: 3, to: 7 }
      const p = { ...plot, series: plot.series.slice(0, 1) }
      const { c } = render(
        {
          axisBreaks: [sx, sy],
          horizontal,
          invertY: inverted,
          invertX: !inverted,
          breakSpace: 30,
          xMin: 0,
          xMax: 10,
          yMin: 0,
          yMax: 10,
          frame: 'box',
          values: true,
          grid: 'both',
          extraTicks: [{ axis: 'x', value: 5, label: 'Hidden' }],
          breakSymbol: 'zigzag',
          references: [{ axis: 'y', value: 5, label: 'Hidden' }],
          annotations: [{ x: 5, y: 5, label: 'Hidden' }],
        },
        p,
      )
      const audit = {}
      const svg = D.svg(c, audit)
      assert.equal((svg.match(/<clipPath/g) || []).length, 4)
      assert.doesNotMatch(svg, /Hidden|NaN|Infinity/)
      assert.equal(audit.axes.inBreaks, 1)
      assert.equal(audit.axes.panels.length, 4)
      assert.deepEqual(audit.axes.x.sections, [
        [0, 2],
        [8, 10],
      ])
      assert.deepEqual(audit.axes.y.sections, [
        [0, 3],
        [7, 10],
      ])
      assert.ok(audit.axes.x.tickLabels.every((t) => t.position <= 2 || t.position >= 8))
      const [a, b, d] = audit.axes.panels
      const side = horizontal ? 1 : 0
      assert.ok(Math.abs((d[side + 2] - d[side]) / (a[side + 2] - a[side]) - 2) < 0.00001)
      assert.ok(Math.abs(Math.max(a[side], d[side]) - Math.min(a[side + 2], d[side + 2]) - 30) < 0.00001)
      assert.equal(a[side], b[side])
      assert.deepEqual(c.plot.series[0].points, p.series[0].points)
      // Look in the vertical and horizontal gaps, away from the outer axes.
      const rendered = new Resvg(svg).render()
      const pixels = rendered.pixels
      const [L, T, R, B] = audit.axes.frame
      for (let y = Math.ceil(T) + 9; y < B - 9; y += 3)
        for (let x = Math.ceil(L) + 9; x < R - 9; x += 3) {
          if (audit.axes.panels.some(([l, t, r, b]) => x > l - 6 && x < r + 6 && y > t - 6 && y < b + 6))
            continue
          for (let i = 0; i < 3; i++) assert.equal(pixels[(y * rendered.width + x) * 4 + i], 255)
        }
    }
})
test('Two gaps and a log scale preserve segments, invalid axis combinations fail before saving', () => {
  const cuts = [
    { axis: 'y', from: 10, to: 15 },
    { axis: 'y', from: 40, to: 55 },
  ]
  const audit = {}
  const { c } = render({
    axisBreaks: cuts,
    yMin: 1,
    yMax: 100,
    yScale: 'log',
    breakLayout: 'proportional',
    secondAxis: 'units',
    rightFactor: 10,
  })
  D.svg(c, audit)
  assert.deepEqual(audit.axes.y.sections, [
    [1, 10],
    [15, 40],
    [55, 100],
  ])
  assert.equal(audit.axes.inBreaks, 2)
  assert.throws(() => render({ ...dual, axisBreaks: cuts }), /shared Y/)
  assert.throws(
    () =>
      render({
        axisBreaks: [
          { axis: 'x', from: 2, to: 3 },
          { axis: 'x', from: 2.5, to: 4 },
        ],
      }),
    /inside/,
  )
  assert.throws(() => render({ axisBreaks: [{ axis: 'x', from: 3, to: 2 }] }), /inside/)
  assert.throws(() => render({ axisBreaks: [{ axis: 'x', from: 2, to: 3 }], equal: true }), /equal/)
  assert.throws(() => render({ axisBreaks: [{ axis: 'x', from: 2, to: 3, weight: -1 }] }), /style/)
})
