import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E, Artboards } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
import { Resvg } from '@resvg/resvg-js'
const { Insets: I, ScaleMarks: M } = E.author
const cmd = (op, options, ...ids) => ({ op, options, ...(ids.length ? { ids } : {}) })
const edit = (d, ...commands) => E.author.edit(d, commands).doc
const one = (d, id = 'detail') => d.things.find((o) => o.id === id)
const inspect = (d, id) => I.report(one(d, id), d.things)
const revise = (action, options = {}) => cmd('inset', { action, ...options }, 'detail')
const region = [0.1, 0.2, 0.4, 0.5]
const build = (values = {}, ids = ['a']) =>
  cmd('inset', { id: 'detail', values: { region, ...values }, x: 580, y: 100, w: 320, h: 300 }, ...ids)
const first = { kind: 'rect', x: 10, y: 30, w: 400, h: 300, id: 'a', color: '#227755' }
const second = { kind: 'icon', key: 'tc', x: 175, y: 140, w: 256, h: 256, id: 'b' }
const base = E.validate({ name: 'Detail', w: 1000, h: 700, things: [first, second] })
const near = (x, v) => assert.ok(Math.abs(x - v) < 1e-6, x + ' != ' + v)
const src =
  'data:image/png;base64,' +
  new Resvg(
    '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="3"><rect fill="#550055" width="4" height="3"/></svg>',
  )
    .render()
    .asPng()
    .toString('base64')
const photo = {
  ...first,
  kind: 'image',
  src,
  metric: M.metric({ width: 200, height: 45, unit: 'µm' }),
  scaleBar: M.settings({ length: 10 }),
}
const im = E.validate({ ...base, things: [photo, second] })
test('Relative focus follows the source and recomputes when the detail changes aspect', () => {
  const d = edit(base, build())
  const a = inspect(d)
  assert.deepEqual(a.focus, { x: 50, y: 90, w: 160, h: 150 })
  assert.deepEqual(a.magnification, [2, 2])
  const move = edit(d, cmd('set', { values: { x: 55, y: 16 } }, 'a'))
  assert.deepEqual(inspect(move).focus, { x: 95, y: 76, w: 160, h: 150 })
  const crop = edit(d, revise('update', { w: 160 }))
  assert.deepEqual(inspect(crop).focus, { x: 90, y: 90, w: 80, h: 150 })
  const stretch = edit(crop, revise('update', { values: { fit: 'stretch', ratio: true } }))
  assert.deepEqual(inspect(stretch).magnification, [1, 2])
  assert.equal(inspect(stretch).display, '1× / 2×')
  const fit = edit(crop, revise('fit'))
  near(one(fit).h, 150)
  assert.equal(JSON.stringify(move).includes('insetDrawing'), false)
  assert.deepEqual(E.author.edit(d, [revise('source')]).selection, ['a'])
})
test('Anisotropic calibration uses the visible image axes, even under rotation', () => {
  const d = edit(im, build({ bar: { length: 10 } }))
  const p = inspect(d)
  near(p.calibration.width, 80)
  near(p.calibration.height, 22.5)
  near(p.mark.span, 40)
  const q = inspect(edit(d, cmd('crop', { w: 0.5 }, 'a')))
  near(q.mark.span, 80)
  const r = inspect(
    edit(d, cmd('set', { values: { rot: 90 } }, 'a'), revise('update', { values: { fit: 'stretch' } })),
  )
  near(r.calibration.width, 18)
  near(r.calibration.height, 100)
  const altered = edit(
    d,
    cmd('scaleBar', { field: { width: 10, height: 20, unit: 'nm' }, display: false }, 'a'),
  )
  assert.match(inspect(altered).warning, /units changed/)
  assert.throws(() => edit(base, build({ bar: {} })), /Calibrate/)
})
test('Duplication remaps links, cross-page partial moves preserve visible appearance, complete copies stay live', () => {
  const d = edit(base, build({}, ['a', 'b']))
  const c = edit(d, cmd('duplicate', { dx: 10 }, 'a', 'b', 'detail'))
  assert.deepEqual(
    c.things.at(-1).inset.ids,
    c.things.slice(-3, -1).map((o) => o.id),
  )
  const copy = edit(d, cmd('artboard', { action: 'duplicate', id: 'second' }))
  assert.deepEqual(
    one(copy, copy.things[2].id).inset.ids,
    copy.things.slice(0, 2).map((o) => o.id),
  )
  const other = edit(
    d,
    cmd('artboard', { action: 'new', id: 'other' }),
    cmd('artboard', { action: 'switch', board: 'board-1' }),
  )
  const moved = edit(other, cmd('artboard', { action: 'moveSelection', board: 'other' }, 'b'))
  const origin = Artboards.page(moved, 'board-1')
  assert.ok(one(origin).inset.frozen)
  assert.deepEqual(inspect(origin).focus, inspect(d).focus)
  const partial = edit(other, cmd('artboard', { action: 'copySelection', board: 'other' }, 'detail'))
  assert.equal(partial.things[0].inset.frozen.length, 2)
  const complete = edit(
    other,
    cmd('artboard', { action: 'copySelection', board: 'other' }, 'a', 'b', 'detail'),
  )
  assert.deepEqual(
    complete.things[2].inset.ids,
    complete.things.slice(0, 2).map((o) => o.id),
  )
})
test('Detach stores visible art only and can relink without the old source', async () => {
  const d = edit(im, build({}, ['a', 'b']), cmd('hide', { value: true }, 'b'))
  const hidden = structuredClone(d)
  one(hidden, 'a').imageLab = { sources: [{ bytes: 'sensitive' }] }
  I.detach(one(hidden), hidden.things)
  assert.doesNotMatch(JSON.stringify(one(hidden)), /sensitive|imageLab|scaleBar|tc"/)
  const snap = edit(d, revise('detach'))
  assert.equal(one(snap).inset.frozen.length, 1)
  const deleted = edit(d, cmd('delete', {}, 'a'))
  assert.deepEqual(one(deleted), one(snap))
  const relink = edit(deleted, cmd('hide', { value: false }, 'b'), revise('link', { sources: ['b'] }))
  assert.deepEqual(one(relink).inset.ids, ['b'])
  assert.ok(!one(relink).inset.frozen)
  const frozen = edit(base, build({}, ['b']), cmd('delete', {}, 'b'))
  const svg = await E.graphics().svg(frozen)
  assert.match(svg, /Cellfolio original artwork/)
  assert.ok(svg.length > 4000)
})
test('Live callouts and nested art remain vector, caption text is escaped and clipped, slice coordinates are stable', async () => {
  for (const shape of I.shapes) {
    const d = edit(
      base,
      build({ shape, caption: 'A & B <test>', ratio: true }, ['b']),
      revise('update', { rot: 36 }),
    )
    const svg = await E.graphics().svg(d)
    assert.match(svg, /A &amp; B &lt;test&gt;/)
    assert.equal(svg.match(/<polyline points=/g).length, 2)
    assert.match(svg, /rotate\(-36 160 150\)/)
    const slice = Artboards.cropped(
      { ...d, slices: [{ id: 'p', name: 'p', x: 560, y: 70, w: 380, h: 380 }] },
      'p',
    )
    assert.equal(slice.things.length, 1)
    const b = one(slice)
    assert.equal(b.x, 20)
    assert.deepEqual(I.plan(b).f, inspect(d).focus)
    assert.match(await E.graphics().svg(slice), /Cellfolio original artwork/)
    assert.ok((await E.graphics().png(slice)).bytes.length > 1000)
  }
  const detail = edit(im, build({ bar: { length: 10 }, shape: 'oval' }))
  const svg = await E.graphics().svg(detail)
  assert.equal(svg.match(/data-scale-unit=/g).length, 2)
  const pdf = await E.press().publish(edit(base, build()), { format: 'pdf' })
  assert.equal(pdf.report.rasterPages, 0)
  assert.equal(pdf.report.rasterLayers, 0)
})
test('No hidden or recursive insets, invalid fields or non-finite sizes', async () => {
  const d = edit(base, build())
  for (const values of [
    { region: [0, 0, 1.2, 0.3] },
    { connector: 'x' },
    { stroke: 'url(#x)' },
    { ratio: 'false' },
    { caption: 'line\nbreak' },
    { fit: 'x' },
    { weight: -1 },
    { bar: { color: '"><' } },
  ])
    assert.throws(() => edit(base, build(values)))
  assert.throws(() => edit(d, revise('link', { sources: ['detail'] })), /inset/)
  assert.throws(() => edit(d, revise('update', { w: 0 })), /positive/)
  const corrupt = structuredClone(d)
  one(corrupt).inset = { origin: [0, 0, 1, 1], frozen: [one(d)] }
  assert.throws(() => E.validate(corrupt), /visible/)
  one(corrupt).inset = { ids: ['missing'] }
  assert.throws(() => E.validate(corrupt), /original/)
  const quiet = edit(im, build(), cmd('hide', { value: true }, 'a'))
  assert.match(inspect(quiet).warning, /hidden/)
  assert.doesNotMatch(await E.graphics().svg(quiet), /image\/png;base64/)
})
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
test('MCP returns view geometry, filters raw snapshot data and preserves artwork in a single-view export', async () => {
  const { execute } = service(E, memory(), 'https://example.test')
  const help = await execute('editor_guide', { command: 'inset' })
  assert.ok(help.actions.includes('link'))
  const r = await execute('edit_figure', {
    commands: [cmd('add', { objects: [first, second] }), build({}, ['b'])],
  })
  const meta = await execute('inspect_figure', { id: r.id })
  assert.equal(meta.insets[0].id, 'detail')
  assert.equal(meta.insets[0].linked, true)
  const svg = (
    await execute('export_figure', { id: r.id, format: 'svg', selection: ['detail'], padding: 0 })
  ).resource.text
  assert.match(svg, /width="320"/)
  assert.match(svg, /Cellfolio original artwork/)
  assert.ok(svg.length > 4000)
  const frozen = await execute('edit_figure', { id: r.id, commands: [revise('detach')] })
  const status = await execute('inspect_figure', { id: frozen.id, detail: 'recipes' })
  assert.equal(status.insets[0].linked, false)
  assert.doesNotMatch(JSON.stringify(status), /"frozen":|insetDrawing/)
})

test('Inset measurements follow the corresponding time axis and withhold oblique units', () => {
  const map = edit(
    im,
    cmd('scaleBar', { field: { width: 200, height: 45, unit: 'µm', unitY: 's' }, display: false }, 'a'),
  )
  const a = edit(map, build({ bar: { axis: 'y', length: 5 } }))
  assert.equal(one(a).inset.barUnit, 's')
  const y = I.plan(one(a), a.things)
  assert.equal(y.bar.text, '5 s')
  near(y.bar.span, (5 * 300) / 22.5)
  const b = edit(a, cmd('set', { values: { rot: 90 } }, 'a'))
  const after = I.plan(one(b), b.things)
  assert.equal(after.scale.metric.unit, 's')
  assert.equal(after.scale.metric.unitY, 'µm')
  assert.match(after.bar.warning, /units changed/)
  const x = edit(b, revise('update', { values: { bar: { axis: 'x', length: 4 } } }))
  assert.equal(I.plan(one(x), x.things).bar.text, '4 s')
  const oblique = edit(a, cmd('set', { values: { rot: 30 } }, 'a'))
  assert.equal(I.plan(one(oblique), oblique.things).scale.metric, undefined)
  assert.ok(I.plan(one(oblique), oblique.things).bar.warning)
})
