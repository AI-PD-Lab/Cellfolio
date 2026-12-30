import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E, ScienceData as S } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
import { Resvg } from '@resvg/resvg-js'
const P = E.author.Preflight
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
const doc = (...things) => E.validate({ name: 'Quality', w: 1000, h: 700, printWidth: 254, things })
const label = { id: 'a', kind: 'text', x: 10, y: 15, w: 180, h: 70, text: 'Label', color: '#bbbbbb', fs: 8 }
const rect = { id: 'b', kind: 'rect', x: 0, y: 0, w: 240, h: 120, color: '#ffffff' }
const image = (w, h) =>
  'data:image/png;base64,' +
  new Resvg(
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
      w +
      '" height="' +
      h +
      '"><rect fill="#7755aa" width="100%" height="100%"/></svg>',
  )
    .render()
    .asPng()
    .toString('base64')
const im = { id: 'i', kind: 'image', src: image(800, 400), x: 50, y: 70, w: 400, h: 200 }
const cmd = (op, options, ...ids) => ({ op, options, ...(ids.length ? { ids } : {}) })
const codes = (d, s) => P.analyze(d, s).issues.map((i) => i.code)
test('Output size is physical. Resolution uses actual pixels and crop even with calibration and magnification', () => {
  const d = doc(im)
  assert.deepEqual(P.header(im.src), [800, 400])
  const p = P.analyze(d)
  assert.equal(p.images[0].ppi, 200)
  assert.equal(p.format.width, 3000)
  assert.equal(p.format.height, 2100)
  assert.equal(p.format.pt, 0.72)
  const crop = doc({
    ...im,
    crop: { shape: 'oval', x: 0, y: 0.25, w: 0.5, h: 0.25 },
    metric: { width: 270, height: 130, unit: 'nm', columns: 12000, rows: 10000 },
  })
  assert.equal(P.analyze(crop).images[0].ppi, 50)
  assert.ok(codes(crop).includes('stretch'))
  assert.equal(P.analyze(crop, { widthMM: 127 }).images[0].ppi, 100)
  const inset = E.author.edit(d, [
    cmd(
      'inset',
      { id: 'iz', x: 530, y: 20, w: 400, h: 200, values: { region: [0.1, 0.1, 0.25, 0.25] } },
      'i',
    ),
  ]).doc
  assert.equal(P.analyze(inset).images[1].ppi, 50)
  assert.equal(P.analyze(inset, { dpi: 1200 }).images[1].ppi, 50)
  assert.equal(codes(d, { minPpi: 180 }).length, 0)
})
test('Black, white, opacity, proof mode and reversible ink changes on known backgrounds', () => {
  assert.equal(P.contrast('#000000', '#ffffff'), 21)
  assert.equal(P.contrast('#123456', '#123456'), 1)
  assert.equal(P.pair('#123456', '#ffffff').length, 5)
  assert.throws(() => P.pair('blue', '#123456'))
  assert.throws(() => P.simulate('#123456', '__proto__'))
  assert.throws(() => P.settings({ dpi: -5 }))
  assert.throws(() => P.settings({ minColor: true }))
  const d = doc(rect, label)
  const report = P.analyze(d)
  assert.deepEqual(codes(d), ['small', 'contrast'])
  const command = report.issues.at(-1).suggestion
  const fixed = E.author.edit(d, [command]).doc
  assert.equal(d.things[1].color, '#bbbbbb')
  assert.deepEqual(codes(fixed), ['small'])
  assert.equal(P.analyze(doc(rect, { ...label, opacity: 0.08 })).issues.at(-1).suggestion, undefined)
  assert.equal(P.analyze(doc({ ...rect, rot: 3 }, label)).complexText, 1)
  assert.equal(P.analyze(doc({ ...rect, color: '#000000' }, label)).issues.length, 1)
  const overlapping = doc(label, { ...label, id: 'q', x: 100, color: '#000000' })
  assert.ok(codes(overlapping, { overlap: true }).includes('overlap'))
  assert.equal(P.analyze(overlapping).complexText, 1)
})
test('Proof previews match linear-light endpoint matrices within renderer precision without touching the document', async () => {
  const color = '#d60017'
  const d = doc({ ...rect, color })
  const source = structuredClone(d)
  for (const view of Object.keys(P.modes)) {
    const c = P.simulate(color, view)
    const expected = c
      .slice(1)
      .match(/../g)
      .map((s) => parseInt(s, 16))
    const svg = P.proofSvg(await E.graphics().svg(d), view)
    const v = new Resvg(svg).render().pixels
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(v[4 * (1000 * 20 + 100) + i] - expected[i]) <= 7)
  }
  assert.deepEqual(d, source)
  const black = P.simulate('#000000', 'gray')
  assert.equal(black, '#000000')
  assert.equal(P.simulate('#ffffff', 'gray'), '#ffffff')
})
test('Flag missing type, clipping, retouching and suppressed scale bars, excluding hidden art', () => {
  const line = { id: 'l', kind: 'line', x: 910, y: 180, w: 180, h: 160, weight: 0.1, color: '#222222' }
  const d = doc(
    { ...label, x: 2000, typeset: { mode: 'frame' }, text: 'Very long title '.repeat(30), fs: 18 },
    line,
    { ...im, hidden: true },
  )
  const r = P.analyze(d)
  assert.ok(codes(d).includes('overflow'))
  assert.ok(codes(d).includes('outside'))
  assert.ok(codes(d).includes('clipped'))
  assert.equal(r.images.length, 0)
  const suggestion = r.issues.find((i) => i.code === 'thin').suggestion
  assert.equal(codes(E.author.edit(d, [suggestion]).doc).includes('thin'), false)
  const photo = doc({ ...im, metric: { width: 5, height: 7, unit: 'nm' }, scaleBar: { length: 20 } })
  photo.things[0].imageLab = { sources: [{ sample: 'spots' }], recipe: { layers: [{ kind: 'repair' }] } }
  const rows = codes(photo)
  for (const expected of ['scale', 'retouch', 'sampleImage']) assert.ok(rows.includes(expected))
})
test('Scientific art checks include sample data, linked revisions and chart nominal label size', () => {
  const d = doc()
  d.things.push({
    kind: 'chart',
    id: 'graph',
    x: 20,
    y: 10,
    w: 360,
    h: 120,
    chart: {
      type: 'scientific',
      link: { sheet: 'x', revision: 1 },
      style: { size: 10, tones: [{ color: '#113355' }, { color: '#113355' }] },
      plot: { series: [{ name: 'One' }, { name: 'Two' }] },
    },
  })
  d.sheets = [{ id: 'x', revision: 2, example: true, name: 'Example' }]
  const r = codes(d)
  for (const expected of ['series', 'sampleData', 'stale', 'small']) assert.ok(r.includes(expected))
})
test('MCP supplies paginated publication checks and a visual proof; recommendations use normal revision semantics', async () => {
  const { execute, rpc } = service(E, memory(), 'http://127.0.0.1:4173')
  const g = await execute('preflight_figure', { colors: ['#ffffff', '#333333'] })
  assert.equal(g.defaults.minPpi, 300)
  assert.equal(g.colors[0].ratio, 12.63)
  const { id } = await execute('edit_figure', {
    commands: [
      cmd('add', { objects: [rect, label] }),
      cmd('artboard', { action: 'duplicate', id: 'other' }),
    ],
  })
  const q = await execute('preflight_figure', { id, profile: 'narrow', allBoards: true, limit: 1 })
  const pixel = await execute('preflight_figure', {
    id,
    samples: [
      [995, 540],
      [2, 8],
    ],
  })
  assert.equal(pixel.view.spots[1].color, '#ffffff')
  assert.ok(pixel.view.renderedColors.includes('#ffffff'))
  assert.ok(!pixel.preview)
  await assert.rejects(execute('preflight_figure', { id, samples: [[-1, 80]] }), /artboard/)
  assert.equal(q.pages.length, 2)
  assert.equal(q.nextOffset, 1)
  const proof = await rpc({
    method: 'tools/call',
    id: 1,
    params: { name: 'preflight_figure', arguments: { id, preview: 'gray', width: 320 } },
  })
  assert.ok(proof.result.content.some((c) => c.type === 'image' && c.mimeType === 'image/png'))
  const r = await execute('preflight_figure', { id, group: 'color' })
  const fixed = await execute('edit_figure', { id, commands: [r.issues[0].suggestion] })
  assert.equal((await execute('preflight_figure', { id: fixed.id, group: 'color' })).total, 0)
  assert.equal((await execute('preflight_figure', { id, group: 'color' })).total, 1)
})
