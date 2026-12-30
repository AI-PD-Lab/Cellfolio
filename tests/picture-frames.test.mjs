import test from 'node:test'
import assert from 'node:assert/strict'
import { Resvg } from '@resvg/resvg-js'
import { engine as E, read, Worksheets } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
const A = E.author,
  P = A.PictureFrames,
  M = A.ScaleMarks,
  Q = A.Preflight
const src =
  'data:image/png;base64,' +
  new Resvg(
    '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400"><rect fill="#5866aa" width="800" height="400"/><rect fill="#11bb88" width="400" height="400"/></svg>',
  )
    .render()
    .asPng()
    .toString('base64')
const image = { id: 'a', kind: 'image', src, w: 200, h: 200, x: 100, y: 100, rot: 0 }
const doc = (...things) => E.validate({ name: 'Test', w: 1000, h: 700, printWidth: 254, things })
const op = (options, id = 'a') => ({ op: 'pictureFrame', ids: [id], options })
const edit = (o, ...commands) => A.edit(doc(o), commands).doc.things[0]
const framed = (values = {}) => edit(image, op({ values }))
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-5, x + ' ≈ ' + y)
test('Fill covers every corner, Fit contains all pixels at every angle and anchor', () => {
  for (const a of [-180, -104, 0, 20, 45, 90, 137, 360]) {
    for (const anchorX of [0, 0.5, 1])
      for (const anchorY of [0, 0.5, 1]) {
        for (const fit of ['cover', 'contain']) {
          const o = { ...image, w: 230, h: 111, picture: { fit, angle: a, anchorX, anchorY } }
          const t = P.placement(o)
          assert.equal(t.covers, fit === 'cover')
          assert.equal(t.visible, fit === 'contain')
          near(t.width / t.height, 2)
          if (fit === 'cover') {
            for (const x of [0, o.w])
              for (const y of [0, o.h]) {
                assert.ok(Math.abs((x - t.cx) * t.cos + (y - t.cy) * t.sin) <= t.width / 2 + 1e-5)
                assert.ok(Math.abs((x - t.cx) * t.sin - (y - t.cy) * t.cos) <= t.height / 2 + 1e-5)
              }
          }
        }
      }
  }
})
test('Zoom, fixed placement and release preserve art, pan and world orientation', () => {
  let o = framed({ shape: 'hex', fit: 'fixed', width: 200, zoom: 1.5, panX: 0.25, angle: 15 })
  o.rot = 90
  const bare = edit(o, op({ action: 'release' }))
  assert.ok(!bare.picture)
  assert.equal(bare.src, src)
  near(bare.w, 300)
  near(bare.h, 150)
  near(bare.rot, 105)
  near(bare.x + bare.w / 2, 200)
  near(bare.y + bare.h / 2, 250)
  const reset = edit(o, op({ action: 'reset' }))
  near(reset.picture.angle, 0)
  near(reset.picture.panX, 0)
})
test('Framed images retain original pixels. Print resolution uses the display scale and print checks flag stretch and empty frames', async () => {
  const o = framed({ shape: 'oval', zoom: 2 })
  assert.equal(o.src, src)
  const report = Q.analyze(doc(o))
  near(report.images[0].ppi, 100)
  assert.ok(!report.issues.some((v) => v.code === 'stretch'))
  assert.ok(Q.analyze(doc(framed({ fit: 'stretch' }))).issues.some((v) => v.code === 'stretch'))
  const svg = await E.graphics().svg(doc(o), true)
  assert.match(svg, /picframe-/)
  const pixels = new Resvg(svg).render().pixels
  const rgba = (x, y) => [...pixels.slice((y * 1000 + x) * 4, (y * 1000 + x) * 4 + 4)]
  assert.equal(rgba(111, 111)[3], 0)
  assert.deepEqual(rgba(151, 200), [17, 187, 136, 255])
  assert.deepEqual(rgba(240, 200), [88, 102, 170, 255])
  const empty = edit(o, op({ action: 'empty' }))
  assert.ok(P.empty(empty) && !empty.src)
  assert.ok(Q.analyze(doc(empty)).issues.some((v) => v.code === 'emptyFrame'))
  assert.doesNotMatch(await E.graphics().svg(doc(empty)), /#b3a5db|data:image\/png/)
})
test('Physical lengths use the displayed axes of calibrated pixels, including rotation, insets and existing crops', () => {
  const o = framed()
  M.apply(o, { field: { width: 80, unit: 'µm' }, values: { length: 10 } })
  near(o.metric.height, 40)
  near(M.plan(o).span, 50)
  o.picture.fit = 'contain'
  assert.match(M.plan(o).warning, /Fill the picture frame/)
  assert.equal(M.visible(o), null)
  o.picture.fit = 'cover'
  o.metric.height = 20
  o.picture.angle = 90
  near(M.visible(o).width, 20)
  near(M.visible(o).height, 40)
  near(M.visible(o, 90).width, 40)
  near(M.plan(o).span, 100)
  o.picture.angle = 0
  o.crop = { w: 0.5, h: 1, x: 0.25, y: 0, shape: 'rect' }
  near(M.visible(o).width, 40)
  near(M.visible(o).height, 20)
  o.crop.shape = 'diamond'
  assert.equal(M.visible(o), null)
})
test('Replacement protects live analysis. Explicit detachment leaves independent data and never changes the original figure', () => {
  const d = JSON.parse(read('examples/cell-pair.cellfolio'))
  const prev = structuredClone(d)
  const rows = Worksheets.dependents(d, 'stack')
  assert.ok(rows.length)
  const framed = A.edit(d, [op({ values: { angle: 12, shape: 'round' } }, 'stack')]).doc
  assert.deepEqual(Worksheets.dependents(framed, 'stack'), rows)
  for (const action of ['empty', 'replace']) {
    const opts = { action, ...(action === 'replace' ? { key: 'tc' } : {}) }
    assert.throws(() => A.edit(framed, [op(opts, 'stack')]), /Measurements depend/)
    const after = A.edit(framed, [op({ ...opts, detach: true }, 'stack')]).doc
    assert.deepEqual(Worksheets.dependents(after, 'stack'), [])
    assert.deepEqual(after.sheets[0].rows, framed.sheets[0].rows)
    const o = after.things.find((v) => v.id === 'stack')
    assert.ok(!o.imageLab && !o.src && !o.metric)
    assert.equal(o.picture.shape, 'round')
  }
  assert.deepEqual(d, prev)
})
test('MCP creates, inspects, copies, swaps and exports picture frames with a single editor operation', async () => {
  const { execute } = service(E, memory(), 'https://studio.example')
  const guide = await execute('editor_guide', { command: 'pictureFrame' })
  assert.ok(guide.fits.includes('fixed'))
  const r = await execute('edit_figure', {
    commands: [
      { op: 'add', options: { objects: [image] } },
      {
        op: 'pictureFrame',
        options: {
          action: 'new',
          source: 'a',
          id: 'frame1',
          x: 10,
          y: 15,
          w: 240,
          h: 120,
          values: { shape: 'round' },
        },
      },
      { op: 'pictureFrame', options: { action: 'new', id: 'empty', w: 65, h: 44 } },
      op({ action: 'replace', key: 'tc', values: { fit: 'contain' } }, 'empty'),
    ],
  })
  const data = await execute('inspect_figure', { id: r.id })
  const v = (id) => data.objects.find((o) => o.id === id).pictureFrame
  assert.equal(v('a'), undefined)
  assert.equal(v('frame1').shape, 'round')
  near(v('frame1').placement.width, 240)
  near(v('empty').placement.width, 44)
  const svg = (await execute('export_figure', { id: r.id, format: 'svg' })).resource.text
  assert.match(svg, /picframe-/)
  assert.ok(new Resvg(svg).render().asPng().length > 100)
})
test('Unsafe, inconsistent and unsupported input is rejected without partial edits', () => {
  for (const values of [
    { shape: 'wrong' },
    { fit: 'tile' },
    { angle: 361 },
    { zoom: 0 },
    { panX: Infinity },
    { background: 'url(a)' },
    { width: -5 },
    { anchorY: -0.1 },
    { bad: 0 },
  ]) {
    assert.throws(() => edit(image, op({ values })))
  }
  assert.throws(() => edit(image, op({ action: 'replace', key: 'unknown_id' })))
  assert.throws(() => edit({ ...image, locked: true }, op({})))
  assert.throws(() => edit(image, op({ action: 'replace', source: 'a' })))
  assert.throws(() => edit(image, op({ action: 'release' })))
})
