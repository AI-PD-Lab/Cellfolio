import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
import { scienceService } from '../scripts/science.mjs'
import { Resvg } from '@resvg/resvg-js'
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
const M = E.author.ScaleMarks
const src = new Resvg(
  '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="1"><rect fill="#111444" width="2" height="1"/></svg>',
)
  .render()
  .asPng()
  .toString('base64')
const obj = { kind: 'image', id: 'a', x: 10, y: 15, w: 240, h: 120, src: 'data:image/png;base64,' + src }
const image = { name: 'Scale', w: 440, h: 340, things: [obj] }
const cmd = (op, options, id = 'a') => ({ op, ids: [id], options })
const mark = (options) => cmd('scaleBar', options)
const field = { width: 60, height: 50, unit: 'µm' }
const initial = mark({ field, values: { length: 10, label: true, ticks: true } })
const edit = (...commands) => E.author.edit(image, commands).doc.things[0]
const crop = cmd('crop', { x: 0.1, y: 0.3, w: 0.5, h: 0.6 })
const span = (o) => M.plan(o).span
test('The physical field follows crops and transforms without changing the source', () => {
  const first = edit(initial)
  assert.equal(first.src, obj.src)
  assert.equal(span(first), 40)
  assert.equal(M.plan(first).text, '10 µm')
  const half = edit(initial, crop)
  assert.equal(span(half), 80)
  assert.deepEqual(M.visible(half), { width: 30, height: 30, source: 'manual', unit: 'µm' })
  const y = edit(initial, crop, mark({ values: { axis: 'y' } }))
  assert.equal(span(y), 40)
  const resized = edit(initial, crop, cmd('set', { values: { w: 360, rot: 90, flip: true } }))
  assert.equal(span(resized), 120)
  const clear = edit(initial, mark({ clear: true }))
  assert.ok(clear.metric && !clear.scaleBar)
  assert.ok(!edit(initial, mark({ clear: true, forget: true })).metric)
  const replace = edit(initial, cmd('set', { values: { src: obj.src + 'A' } }))
  assert.ok(!replace.metric && !replace.scaleBar)
  const auto = edit(
    cmd('set', { values: { w: 120 } }),
    cmd('crop', { w: 0.5 }),
    mark({ field: { width: 15, unit: 'nm' } }),
  )
  assert.equal(auto.metric.height, 7.5)
})
test('Keep markings in scale, suppress invalid labels and flag lengths that no longer fit', () => {
  assert.throws(() => edit(mark({ values: {} })), /physical size/)
  assert.throws(() => edit(mark({ field, values: { length: 80 } })), /exceeds/)
  assert.throws(() => edit(mark({ field: { ...field, unit: '"><script>' } })), /short measurement/)
  assert.throws(() => edit(mark({ field, values: { ticks: 3 } })), /ticks/)
  assert.throws(() => edit(mark({ field, values: { color: 'uurl()' } })), /color/)
  const tight = edit(initial, cmd('crop', { w: 0.1 }))
  assert.match(M.plan(tight).warning, /exceeds/)
  assert.equal(M.draw(tight), '')
  assert.equal(M.draw({ ...tight, crop: undefined, skew: 45 }), '')
  assert.throws(() => E.validate({ ...image, things: [{ ...obj, scaleBar: {} }] }), /Calibrate/)
  for (const width of [1e-14, 0.1, 1, 1e12, 1e20]) {
    const auto = edit(mark({ field: { width, unit: 'nm' } }))
    const p = M.plan(auto)
    assert.ok(p.span > 10 && p.span <= 240 * 0.24 + 1e-6)
    assert.match(M.draw(auto), /data-scale-unit="nm"/)
  }
})
test('Calibrate planar results from processed dimensions, excluding montages and warped views', () => {
  const data = {
    image: 1,
    images: [
      {},
      { shape: { x: 200, y: 40 }, calibration: { pixel_width: 0.5, pixel_height: 1, unit: 'pixel' } },
    ],
  }
  assert.deepEqual(M.fromLab(data), {
    metric: { width: 100, height: 40, unit: 'px', columns: 200, rows: 40, source: 'lab' },
  })
  for (const x of [{ hideBase: true }, { presentation: {} }, { layers: [{ kind: 'warp' }] }])
    assert.deepEqual(M.fromLab(data, x), {})
  for (const x of [{ volume: {} }, { sequence: {} }]) assert.deepEqual(M.fromLab({ ...data, ...x }), {})
})
test('Vector export and MCP inspection report the same physical measurement', async () => {
  const { execute } = service(E, memory(), 'https://studio.example')
  const guide = await execute('editor_guide', { command: 'scaleBar' })
  assert.equal(guide.defaults.axis, 'x')
  const r = await execute('edit_figure', {
    commands: [{ op: 'add', options: { objects: [obj] } }, initial, crop, mark({ values: { axis: 'y' } })],
  })
  const data = await execute('inspect_figure', { id: r.id })
  assert.equal(data.scales[0].bar.span, 40)
  const svg = (await execute('export_figure', { id: r.id, format: 'svg' })).resource.text
  assert.match(svg, /data-scale-unit="µm" transform="translate\(240 0\) rotate\(90\)"/)
  assert.match(svg, /10 µm<\/text>/)
  assert.ok(new Resvg(svg).render().asPng().length > 200)
})
const enabled = scienceService()
enabled?.close()
test(
  'Image Lab calibrates new layers and updates the linked measurement through MCP',
  { skip: !enabled },
  async (t) => {
    const science = scienceService()
    t.after(() => science.close())
    const { execute, read } = service(E, memory(), 'http://127.0.0.1:4173', science)
    const recipe = { steps: [], calibration: { pixel_width: 0.5, pixel_height: 0.25, unit: 'nm' } }
    const placed = await execute('edit_image', { sources: [{ sample: 'spots' }], recipe })
    const o = (await read(placed.id)).doc.things[0]
    assert.equal(o.metric.source, 'lab')
    assert.equal(o.metric.height, o.metric.rows * 0.25)
    assert.equal(o.metric.width, o.metric.columns * 0.5)
    const r = await execute('edit_figure', {
      id: placed.id,
      commands: [cmd('scaleBar', { values: { length: 10 } }, o.id)],
    })
    const u = await execute('edit_image', {
      id: r.id,
      object: o.id,
      recipe: { ...recipe, calibration: { ...recipe.calibration, pixel_width: 1 } },
    })
    const scaled = (await read(u.id)).doc.things[0]
    assert.equal(span(scaled), span({ ...o, scaleBar: M.settings({ length: 10 }) }) / 2)
    const newUnits = await execute('edit_image', { id: u.id, object: o.id, recipe: { steps: [] } })
    assert.equal((await read(newUnits.id)).doc.things[0].scaleBar, undefined)
  },
)
