import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Resvg } from '@resvg/resvg-js'
import { engine as E, ScienceData as S, Worksheets as W, TypeLayout as T } from '../scripts/common.mjs'

const sheet = W.asSheet({ headers: ['Amount'], rows: [[1], [2], [1], [6], [5]] }, 'Measurements', 'sheet')
const graph = (opts = {}) => {
  const {
    points = [
      [0, 1],
      [1, 2],
      [2, 1],
      [3, 6],
      [4, 5],
    ],
    style = {},
    fields = {},
    type = 'plot',
    plot = {},
  } = opts
  const chart = S.linked(
    sheet,
    {
      method: 'plot',
      title: 'Series',
      notes: [],
      software: { Cellfolio: '3.0' },
      plots: [
        {
          title: 'Profiles',
          x: 'Time',
          y: 'Amount',
          series: [{ shape: 'linepoints', name: 'Curve', points }],
          ...plot,
        },
      ],
      tables: [
        {
          name: 'Analysis',
          headers: ['A', 'B'],
          rows: [
            [1, 2],
            [3, 4],
          ],
        },
      ],
    },
    0,
    type,
    { columns: [0] },
    style,
  )
  const [w, h] = S.sizes(chart)
  return E.validate({
    name: 'Trial',
    w: w + 360,
    h: h + 300,
    sheets: [sheet],
    things: [{ id: 'plot', kind: 'chart', x: 135, y: 112, w, h, chart, ...fields }],
  })
}
const release = (d, options = {}) => E.author.edit(d, [{ op: 'releaseChart', ids: ['plot'], options }])
async function compare(a, b, threshold = 0.2) {
  const render = async (d) => new Resvg(await E.graphics().svg(d)).render().pixels
  const p = await render(a),
    q = await render(b)
  assert.equal(p.length, q.length)
  let delta = 0
  for (let i = 0; i < p.length; i++) delta += Math.abs(p[i] - q[i])
  assert.ok(delta / p.length < threshold, 'Mean error ' + delta / p.length)
}

test('Release a live plot with independent points, text, boundary masks and a recoverable worksheet', async () => {
  const d = graph({ style: { xMin: 0.75, xMax: 3, yMax: 4 } })
  const { doc, selection } = release(d, { detail: 'separate' })
  assert.equal(d.things[0].hidden, undefined)
  assert.equal(doc.things[0].hidden, true)
  assert.deepEqual(doc.things[0].chart, d.things[0].chart)
  assert.deepEqual(doc.sheets, d.sheets)
  assert.equal(selection.length, doc.things.length - 1)
  assert.ok(doc.things.some((o) => o.appearance?.masks?.[0]?.name === 'Plot boundary'))
  assert.equal(doc.things.filter((o) => o.kind === 'ellipse').length, 2)
  const title = doc.things.find((o) => o.kind === 'text' && o.text === 'Profiles')
  assert.ok(title)
  const edited = E.author.edit(doc, [
    { op: 'set', ids: [title.id], options: { values: { text: 'New <label>' } } },
  ]).doc
  assert.match(await E.graphics().svg(edited), /New &lt;label&gt;/)
  assert.deepEqual(edited.things[0].chart, d.things[0].chart)
  await compare(d, doc)
})

test('Released graphs and tables keep their anchors after rotation and independent scaling', async () => {
  for (const data of [
    { fields: { rot: -16 } },
    {
      fields: { rot: 8, w: 670, h: 265 },
      plot: { categories: ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon'] },
      style: { angle: 'diagonal' },
    },
    { type: 'table' },
  ]) {
    const d = graph(data)
    const { doc } = release(d, { detail: 'compact', keepSource: false, grouped: true })
    assert.ok(
      doc.things.length > 6 &&
        doc.things.every((o) => o.kind !== 'chart' && o.group && o.group === doc.things[0].group),
    )
    if (data.plot) assert.ok(doc.things.some((o) => o.glyphWidth && o.slant))
    await compare(d, doc)
  }
})

test('Compact curves reduce layer count, automatic mode respects page limits and invalid edits are atomic', () => {
  const d = graph({ points: Array.from({ length: 1650 }, (_, i) => [i, i % 24]) })
  const before = JSON.stringify(d)
  const { objects, compact } = E.author.ChartLayers.preview(d.things[0])
  assert.ok(objects > 1500 && compact < 100)
  assert.throws(() => release(d, { detail: 'separate' }), /room/)
  assert.throws(() => release(d, { detail: 'unknown' }), /compact/)
  assert.throws(() => release(d, { background: 1 }), /options/)
  assert.throws(() => release(graph({ fields: { locked: true } })), /lock/i)
  assert.equal(JSON.stringify(d), before)
  const v = release(d, { background: false })
  assert.ok(v.selection.length < 100)
  assert.ok(!v.doc.things.some((o) => o.layerName === 'Graph background'))
  assert.deepEqual(E.validate(v.doc), v.doc)
})

test('Horizontal letter width and slant reach the drawing, line measurement and outlines', async () => {
  const { doc } = E.author.edit(graph(), [
    {
      op: 'text',
      options: {
        id: 'words',
        text: 'Value',
        x: 20,
        y: 10,
        w: 400,
        h: 80,
        fs: 36,
        glyphWidth: 65,
        slant: 12,
      },
    },
  ])
  const layer = doc.things.at(-1)
  assert.equal(layer.glyphWidth, 65)
  assert.equal(layer.slant, 12)
  assert.match(await E.graphics().svg(doc), /matrix\(0\.65 0 -0\.21/)
  const extended = E.author.edit(doc, [
    { op: 'typeset', ids: ['words'], options: { action: 'set', format: { glyphWidth: 130, slant: 16 } } },
  ]).doc
  const o = extended.things.at(-1)
  assert.ok(
    Math.abs(T.layout(o).glyphs[1].width / T.layout({ ...o, glyphWidth: 100 }).glyphs[1].width - 1.3) <
      1e-6,
  )
  assert.match(await E.graphics().svg(extended), /skewX\(-16\) scale\(1\.3 1\)/)
  const outlines = E.author.edit(extended, [
    { op: 'typeset', ids: ['words'], options: { action: 'outlines' } },
  ]).doc
  await compare(extended, outlines)
  assert.throws(() =>
    E.author.edit(doc, [{ op: 'set', ids: ['words'], options: { values: { slant: 91 } } }]),
  )
})
