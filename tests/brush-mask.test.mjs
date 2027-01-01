import { test } from 'node:test'
import assert from 'node:assert/strict'
import { service } from '../server/api.mjs'
import { engine as E, Appearance as A } from '../scripts/common.mjs'
const m = { kind: 'brush', base: 'hide', strokes: [{ size: 0.28, hardness: 1, points: [[0.31, 0.45]] }] }
const f = (mask = m, fx = false, extra = {}, more = {}) =>
  E.validate({
    name: 'Trial',
    w: 440,
    h: 360,
    things: [
      {
        kind: 'rect',
        id: 'focus',
        x: 110,
        y: 100,
        w: 220,
        h: 160,
        radius: 0,
        color: '#ff0000',
        weight: 0,
        ...extra,
        appearance: fx ? { effects: [{ kind: 'invert', ...more, mask }] } : { masks: [mask] },
      },
    ],
  })
const render = async (d, width = 440) => await E.graphics().pixels(d, width, true)
const at = (r, x, y) => Array.from(r.pixels.slice((y * r.width + x) * 4, (y * r.width + x) * 4 + 4))
const diag = (p, fx) => {
  let count = 0,
    x = 0,
    y = 0
  for (let i = 0; i < p.pixels.length; i += 4) {
    if ((fx ? p.pixels[i + 1] : p.pixels[i + 3]) > 130) {
      count++
      x += ((i / 4) % p.width) + 0.5
      y += Math.floor(i / 4 / p.width) + 0.5
    }
  }
  return [
    count,
    Math.round(((x / count) * 4400) / p.width) / 10,
    Math.round(((y / count) * 4400) / p.width) / 10,
  ]
}

const close = (v, n, tol = 3) => assert.ok(Math.abs(v - n) <= tol, v + ' is outside ' + n + ' ± ' + tol)
const op = (action, more = {}, section = 'masks') => ({
  op: 'appearance',
  ids: ['focus'],
  options: { action, section, index: 0, ...more },
})
const edit = (doc, ...commands) => E.author.edit(doc, commands).doc
const layer = (d) => d.things[0].appearance

test('Brush stamps have independent flow, opacity, aspect, hardness and ordered visibility', async () => {
  const sample = async (settings, props = {}) => {
    const mask = { ...m, strokes: [{ ...m.strokes[0], ...settings }], ...props }
    const r = await render(f(mask))
    return (x = 178, y = 172) => at(r, x, y)[3]
  }
  close((await sample({ flow: 0.25 }))(), 64)
  close((await sample({ opacity: 0.4 }))(), 102)
  close((await sample({}, { opacity: 0.2 }))(270), 204)
  close((await sample({ hidden: true }))(), 0)
  close((await sample({}, { invert: true }))(), 0)
  close((await sample({ pressure: 'both', points: [[0.31, 0.45, 0.5]] }))(), 128)
  const tip = await sample({ aspect: 0.22, angle: 90 })
  close(tip(178, 184), 255)
  close(tip(190), 0)
  const soft = await sample({ hardness: 0 })
  assert.ok(soft() > soft(188) && soft(188) > soft(198) && soft(198) > 0)
  const hide = { ...m.strokes[0], mode: 'hide', opacity: 0.5 }
  const hidden = edit(f(), op('addStroke', { values: hide }))
  close(at(await render(hidden), 178, 172)[3], 127)
  const up = edit(hidden, op('moveStroke', { stroke: 1, to: 0 }))
  close(at(await render(up), 178, 172)[3], 255)
  const dup = edit(
    up,
    op('duplicateStroke', { stroke: 1 }),
    op('updateStroke', { stroke: 2, values: { points: [[0.81, 0.45]] } }),
  )
  assert.equal(layer(dup).masks[0].strokes.length, 3)
  close(at(await render(dup), 288, 172)[3], 255)
  assert.equal(layer(edit(dup, op('removeStroke', { stroke: 0 }))).masks[0].strokes.length, 2)
  assert.equal(layer(edit(dup, op('clearStrokes'))).masks[0].strokes.length, 0)
})
test('Brush flow is based on length, and pressure can change diameter and flow independently', async () => {
  const stroke = async (points, pressure = 'size', opacity = 1) =>
    render(f({ ...m, strokes: [{ size: 0.2, hardness: 0.9, pressure, opacity, flow: 0.15, points }] }))
  const source = [
    [0.1, 0.5, 0.1],
    [0.9, 0.5, 1],
  ]
  const sparse = await stroke(source, 'flow')
  const dense = await stroke(
    Array.from({ length: 51 }, (_, i) => [0.1 + (0.8 * i) / 50, 0.5, 0.1 + (0.9 * i) / 50]),
    'flow',
  )
  for (let x = 129; x < 301; x++) close(at(sparse, x, 180)[3], at(dense, x, 180)[3], 2)
  assert.ok(at(sparse, 155, 180)[3] < at(sparse, 267, 180)[3])
  const size = await stroke(source)
  close(at(size, 150, 189)[3], 0)
  assert.ok(at(size, 280, 189)[3] > 75)
  const cap = await stroke(source, 'off', 0.35)
  for (let x = 134; x < 300; x++) assert.ok(at(cap, x, 180)[3] <= 90)
})
test('A painted effect respects hue or channel selection and leaves the original alpha intact', async () => {
  const effect = (channel = 'red', extra = {}) =>
    f(
      { ...m, strokes: [{ ...m.strokes[0], opacity: 0.5 }] },
      true,
      { opacity: 0.65 },
      { range: { channel, low: 0.8, high: 1, soft: 0.1 }, ...extra },
    )
  const red = await render(effect())
  // The pixel buffer stores colors multiplied by alpha.
  close(at(red, 178, 172)[1], 128 * 0.65)
  close(at(red, 178, 172)[3], 166)
  close(at(red, 260, 175)[1], 0)
  close(at(red, 260, 175)[3], 166)
  const green = await render(effect('green'))
  close(at(green, 178, 172)[1], 0)
  const erased = edit(effect(), op('update', { values: { mask: null } }, 'effects'))
  close(at(await render(erased), 260, 175)[1], 255 * 0.65)
  const hidden = await render(f({ ...m, hidden: true }, true))
  close(at(hidden, 260, 175)[1], 255)
  const ramp = await render(f({ kind: 'linear', end: [1, 0.5] }, true))
  assert.ok(at(ramp, 160, 175)[1] > at(ramp, 250, 175)[1])
  for (const rot of [0, 30, 90, 120, 180, -62]) {
    const a = f(m, true, { rot, flipY: true })
    const b = f(m, false, { rot, flipY: true })
    const [r1, r2] = await Promise.all([render(a, 527), render(b, 527)])
    const p = diag(r1, true),
      v = diag(r2, false)
    assert.ok(p[0] > 2100)
    close(p[1], v[1], 0.85)
    close(p[2], v[2], 0.85)
  }
  const svg = await E.graphics().svg(effect(), true)
  assert.match(svg, /<feImage /)
  assert.doesNotMatch(svg, /data:image/)
})
test('Invalid stroke settings and mask type mismatches stop the entire edit', () => {
  const base = f(),
    untouched = structuredClone(base)
  for (const values of [
    { size: 0 },
    { angle: 999 },
    { pressure: 'script' },
    { points: [] },
    { points: [[3, 3, 2]] },
    { mode: 'add' },
    { hidden: 'false' },
    { points: [[0.5, '1']] },
    { points: Array(2049).fill([0, 0]) },
    { src: 'data:image/png;base64,abc' },
    { opacity: 2 },
    { flow: 0 },
  ]) {
    assert.throws(() =>
      edit(base, op('addStroke', { values: m.strokes[0] }), op('updateStroke', { stroke: 0, values })),
    )
    assert.deepEqual(base, untouched)
  }
  for (const values of [
    { strokes: Array(129).fill(m.strokes[0]) },
    { base: 'both' },
    { strokes: Array(9).fill({ points: Array(1000).fill([0, 0]) }) },
  ])
    assert.throws(() => A.mask({ ...m, ...values }))
  assert.throws(() =>
    A.effect({ kind: 'invert', mask: { kind: 'image', src: 'data:image/png;base64,bbbbbbbbbb' } }),
  )
  assert.throws(() => A.effect({ kind: 'invert', mask: { ...m, combine: 'xor' } }))
  assert.throws(() => edit(base, op('removeStroke', { stroke: 1 })))
  assert.throws(() => edit(f({ kind: 'ellipse' }), op('clearStrokes')))
  assert.ok(E.author.description('appearance').brushMask.actions.includes('updateStroke'))
})
test('MCP can paint a single effect, revise its stroke, inspect, review chat and export without changing the saved parent', async () => {
  const saved = new Map()
  const api = service(
    E,
    {
      write(r) {
        saved.set(r.id, structuredClone(r))
      },
      read(k) {
        return structuredClone(saved.get(k))
      },
    },
    'cellfolio://studio',
  )
  const project = f()
  layer(project).effects = [{ kind: 'exposure', stopsEV: 1 }]
  const { id } = await api.execute('import_figure', { project })
  const args = {
    id,
    commands: [
      op(
        'addStroke',
        {
          values: {
            size: 0.2,
            points: [
              [0.3, 0.45],
              [0.8, 0.7],
            ],
          },
        },
        'effects',
      ),
      op('updateStroke', { stroke: 0, values: { hardness: 0.8 } }, 'effects'),
    ],
  }
  await api.execute('edit_figure', { ...args, dryRun: true })
  assert.equal(saved.size, 1)
  const child = await api.execute('edit_figure', { ...args, dryRun: false })
  const inspected = await api.execute('inspect_figure', { id: child.id, detail: 'objects' })
  const mask = inspected.objects[0].appearance.effects[0].mask
  assert.equal(mask.strokes[0].mode, 'show')
  assert.equal(mask.strokes[0].hardness, 0.8)
  assert.equal(layer(saved.get(id).doc).effects[0].mask, undefined)
  const q = await api.execute('assist_figure', {
    id: child.id,
    ids: ['focus'],
    question: 'Set adjustment 1 opacity to 40%',
  })
  assert.ok(!JSON.stringify(q.commands).includes('points'))
  const changed = edit(saved.get(child.id).doc, ...q.commands)
  assert.deepEqual(layer(changed).effects[0].mask, mask)
  assert.equal(layer(changed).effects[0].opacity, 0.4)
  const png = await api.execute('export_figure', { id: child.id, format: 'png' })
  assert.ok(png.preview.startsWith('data:image/png;base64,iVBOR'))
  const af = await api.execute('export_figure', { id: child.id, format: 'af' })
  assert.equal(af.totals.images, 1)
  assert.equal(saved.size, 2)
})
