import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Resvg } from '@resvg/resvg-js'
import { ScienceData as S, ScientificDrawing as D, engine as E } from '../scripts/common.mjs'

const studies = [
  [0.35, 0.2, 0.7, 30, 0, 1],
  [1.5, 0.46, 2, 70, 0, 1],
  [0.88, 0.5, 1.3, 0, 1, 1],
  [0.88, 0.1, 3.8, 0, 2, 1],
]
const make = (points = studies, style = {}, labels = points.map((_, i) => '<Cohort & ' + i + '>')) =>
  S.chart({
    plot: {
      title: 'Risk',
      x: 'Risk ratio',
      y: 'Group',
      series: [{ shape: 'forestRows', name: 'Ratio', points, labels }],
    },
    style,
  })
test('Keep summary diamonds, separate columns, clipping arrows and editable chart components', () => {
  const c = make(studies, {
    accent: '#8345eb',
    high: '#dd4567',
    forestHeading: 'RR (95% CI)',
    forestReference: 1,
    xMin: 0.25,
    xMax: 1.55,
  })
  assert.deepEqual(S.chart(c), c)
  const svg = D.svg(c)
  assert.match(svg, /RR \(95% CI\)/)
  assert.match(svg, /&lt;Cohort &amp; 0&gt;/)
  assert.match(svg, /#8345eb/i)
  assert.match(svg, /#dd4567/i)
  assert.match(svg, /Weight/)
  assert.doesNotMatch(svg, /NaN|Infinity|<image|<Cohort/)
  assert.ok(new Resvg(svg).render().width > 0)
  const o = E.item('chart', 0, 0, ...S.sizes(c), { chart: c })
  assert.ok(E.author.ChartLayers.preview(o).objects > 12)
  const no = D.svg(
    make(studies, {
      forestValues: false,
      forestNull: false,
      forestWeights: false,
      invertX: true,
      forestCaps: false,
    }),
  )
  assert.doesNotMatch(no, /interval|Weight|NaN|Infinity/)
})
test('Resize longer pages and fail explicitly on invalid scientific values', () => {
  const page = make([...Array.from({ length: 40 }, () => studies[0]), ...studies.slice(2)])
  assert.ok(S.sizes(page)[1] > S.sizes(make())[1] * 2)
  assert.match(D.svg(page), /Cohort &amp; 41/)
  for (const row of [
    [0, 0, 1, 10, 0, 1],
    [1, 2, 3, 10, 0, 1],
    [1, 0.5, 2, -1, 0, 1],
    [1, 0.5, 2, 2, 3, 1],
    [1, 0.3, 2, 0, 0, 0],
  ]) {
    assert.throws(() => D.svg(make([studies[0], row])), /estimates|weights|scale/)
  }
  assert.throws(() => D.svg(make(studies, { forestReference: 0 })), /positive reference/)
  assert.throws(() => D.svg(make(studies, { xMin: -1 })), /positive limits/)
  assert.throws(() => D.svg(make(studies, {}, ['one'])))
})
