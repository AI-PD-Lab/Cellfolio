import { test } from 'node:test'
import assert from 'node:assert/strict'
import { service } from '../server/api.mjs'
import { engine as E, Appearance as A } from '../scripts/common.mjs'

const shape = { kind: 'ellipse', x: 0.12, y: 0.27, w: 0.25, h: 0.52, opacity: 0.9, feather: 4 }
const graphic = (a = {}, b = {}) =>
  E.validate({
    name: 'Spot colors',
    w: 480,
    h: 400,
    things: [
      {
        kind: 'rect',
        id: 'focus',
        x: 60,
        y: 64,
        w: 360,
        h: 270,
        radius: 0,
        color: '#ff0000',
        weight: 0,
        appearance: { effects: [{ kind: 'invert' }, { kind: 'exposure', stopsEV: 1 }], ...a },
        ...b,
      },
      {
        kind: 'ellipse',
        id: 'spot',
        x: 148,
        y: 119,
        w: 150,
        h: 72,
        rot: -37,
        color: '#ff9900',
        weight: 0,
        hidden: true,
      },
    ],
  })
const op = (action, opts = {}, section = 'effects', index = 0) => ({
  op: 'appearance',
  ids: ['focus'],
  options: { action, section, index, ...opts },
})
const edit = (d, ...commands) => E.author.edit(d, commands).doc
const appearance = (d) => d.things[0].appearance
const render = (d) => E.graphics().pixels(d, d.w, true)
const at = (r, x, y) => Array.from(r.pixels.slice((y * r.width + x) * 4, (y * r.width + x) * 4 + 4))
const close = (v, n, tol = 2) => assert.ok(Math.abs(v - n) <= tol, v + ' deviates from ' + n)
const update = (values, i = 0) => op('updateMask', { values }, 'effects', i)
const transfer = (action, section, i, toSection, to, more = {}) =>
  op(action, { toSection, to, ...more }, section, i)

test('Effect areas and layer masks have independent strength, geometry, hidden state, tone range and feather', async () => {
  const base = graphic({
    masks: [{ kind: 'rect', x: 0, y: 0.25, w: 1, h: 0.7 }],
    effects: [
      {
        kind: 'invert',
        opacity: 0.8,
        mask: { ...shape, feather: 0 },
        range: { channel: 'red', low: 0.9, high: 1, soft: 0.1 },
      },
    ],
  })
  const target = edit(base, update({ kind: 'rect', radius: 0.1, x: 0.3, opacity: 1, name: 'Side' }))
  const p = await render(target)
  const { effects, masks } = appearance(target)
  assert.deepEqual(masks, appearance(base).masks)
  assert.equal(effects[0].opacity, 0.8)
  assert.equal(effects[0].mask.kind, 'rect')
  assert.equal(effects[0].mask.radius, 0.1)
  assert.deepEqual(effects[0].range, appearance(base).effects[0].range)
  assert.deepEqual(at(p, 190, 102), [0, 0, 0, 0])
  assert.deepEqual(at(p, 128, 191), [255, 0, 0, 255])
  const middle = at(p, 215, 191)
  close(middle[0], 51)
  close(middle[1], 204)
  const flipped = await render(edit(target, update({ invert: true })))
  assert.deepEqual(at(flipped, 215, 191), [255, 0, 0, 255])
  assert.deepEqual(at(flipped, 128, 191), middle)
  const limited = await render(edit(target, update({ hidden: true })))
  assert.deepEqual(at(limited, 128, 191), middle)
  const feather = await render(edit(target, update({ feather: 12 })))
  const near = at(feather, 168, 191)
  assert.ok(near[0] > 120 && near[0] < 180)
  const excluded = await render(
    edit(target, op('update', { values: { range: { channel: 'green', low: 0.5, high: 1 } } })),
  )
  assert.deepEqual(at(excluded, 215, 191), [255, 0, 0, 255])
})
test('Fade switches preserve intermediate stops, strength and center, and remove inapplicable settings', async () => {
  const stops = [
    [0, 1, 0.65],
    [0.38, 0.8, 0.44],
    [1, 0.1, 0.5],
  ]
  const fade = {
    kind: 'linear',
    opacity: 0.68,
    levels: stops,
    start: [0.2, 0.3],
    end: [0.7, 0.6],
    combine: 'subtract',
    invert: true,
  }
  const before = graphic({ masks: [fade] })
  const radial = edit(before, op('updateMask', { values: { kind: 'radial', radius: 0.5 } }, 'masks'))
  const m = appearance(radial).masks[0]
  close(m.start[0], 0.45, 1e-10)
  close(m.start[1], 0.45, 1e-10)
  assert.equal(m.radius, 0.5)
  assert.deepEqual(m.levels, stops)
  const linear = edit(radial, op('updateMask', { values: { kind: 'linear' } }, 'masks'))
  const f = appearance(linear).masks[0]
  assert.equal(f.radius, undefined)
  assert.deepEqual({ ...f, start: fade.start }, appearance(before).masks[0])
  f.start.forEach((v, i) => close(v, fade.start[i], 1e-10))
  const copy = edit(
    radial,
    transfer('copyMask', 'masks', 0, 'effects', 0),
    update({
      levels: [
        [0, 0.2],
        [1, 1],
      ],
      invert: false,
    }),
  )
  assert.deepEqual(appearance(copy).masks, appearance(radial).masks)
  assert.equal(appearance(copy).effects[0].mask.combine, undefined)
  assert.equal(appearance(copy).effects[0].mask.levels.length, 2)
})
test('Moves and copies only change an occupied effect after explicit replacement', () => {
  const original = graphic({ masks: [shape, { kind: 'radial', combine: 'xor' }] })
  const copy = edit(original, transfer('copyMask', 'masks', 0, 'effects', 0))
  const src = appearance(copy)
  assert.deepEqual(src.effects[0].mask, src.masks[0])
  assert.notEqual(src.effects[0].mask, src.masks[0])
  const moved = edit(copy, transfer('moveMask', 'masks', 1, 'effects', 1))
  assert.equal(appearance(moved).masks.length, 1)
  assert.equal(appearance(moved).effects[1].mask.combine, undefined)
  assert.throws(() => edit(moved, transfer('copyMask', 'effects', 1, 'effects', 0)), /already/)
  assert.throws(
    () => edit(moved, transfer('moveMask', 'effects', 1, 'effects', 1, { replace: true })),
    /different/,
  )
  const overwritten = edit(moved, transfer('moveMask', 'effects', 1, 'effects', 0, { replace: true }))
  assert.equal(appearance(overwritten).effects[1].mask, undefined)
  assert.equal(appearance(overwritten).effects[0].mask.kind, 'radial')
  const back = edit(overwritten, transfer('moveMask', 'effects', 0, 'masks', 0))
  assert.deepEqual(
    appearance(back).masks.map((m) => m.kind),
    ['radial', 'ellipse'],
  )
  assert.equal(appearance(back).effects[0].mask, undefined)
  assert.equal(appearance(original).masks[1].combine, 'xor')
  assert.ok(appearance(moved).effects.every((e) => e.mask))
})
test('A shape on one effect fits the copied outline across separate rotations, plane projections and reflections', async () => {
  const center = (r, ch) => {
    let x = 0,
      y = 0,
      n = 0
    for (let i = 0; i < r.pixels.length; i += 4) {
      const a = r.pixels[i + ch] / 255
      n += a
      x += (((i / 4) % r.width) + 0.5) * a
      y += (Math.floor(i / 4 / r.width) + 0.5) * a
    }
    return [x / n, y / n, n]
  }
  for (const tilt of [false, true])
    for (const flipY of [true, false]) {
      let d = graphic({ effects: [{ kind: 'invert' }] }, { flipY, rot: 16 })
      d.things[1].hidden = false
      if (tilt) {
        // Fit the whole ellipse inside the shallow projection for the centroid check.
        Object.assign(d.things[1], { x: 196, y: 175, w: 84, h: 42 })
        d = E.author.edit(d, [
          {
            op: 'plane',
            ids: ['focus'],
            options: { values: { face: 'top', system: 'cabinet', spin: 13, turn: -4, depth: 0 } },
          },
          {
            op: 'plane',
            ids: ['spot'],
            options: { values: { face: 'left', system: 'cabinet', spin: -29, mirrorX: true, depth: 0 } },
          },
        ]).doc
      }
      const source = await render({ ...d, things: [d.things[1]] })
      const masked = edit(d, op('shapeMask', { from: 'spot', hideSource: true }))
      const m = appearance(masked).effects[0].mask
      assert.equal(m.kind, 'path')
      assert.equal(masked.things[1].hidden, true)
      assert.ok(m.w < 1 && m.h < 1)
      const got = center(await render(masked), 1)
      const ref = center(source, 3)
      close(got[0], ref[0], 0.3)
      close(got[1], ref[1], 0.3)
      close(got[2] / ref[2], 1, 0.01)
      assert.throws(() => edit(masked, op('shapeMask', { from: 'spot' })), /already/)
    }
})
test('Mask commands fail on empty or incompatible slots, malformed changes, image effects and full mask stacks', () => {
  const base = graphic({ masks: [shape] })
  const local = edit(base, transfer('copyMask', 'masks', 0, 'effects', 0))
  for (const patch of [
    { kind: 'brush' },
    { kind: 'image' },
    { radius: 1 },
    { w: 0 },
    { d: 'M0 0' },
    { opacity: -1 },
    { angle: NaN },
    { combine: 'add' },
  ]) {
    assert.throws(() => edit(local, update(patch)))
  }
  for (const invalid of [
    update({ invert: true }),
    transfer('copyMask', 'masks', 0, 'masks', 0),
    transfer('copyMask', 'masks', 0, 'effects', -1),
    transfer('copyMask', 'masks', 0, 'effects', 1.5),
    transfer('moveMask', 'masks', 0, 'paints', 0),
    transfer('moveMask', 'paints', 0, 'effects', 0),
  ])
    assert.throws(() => edit(base, invalid))
  const image = graphic({ masks: [{ kind: 'image', src: 'data:image/png;base64,Zm9vYmFy' }] })
  assert.throws(() => edit(image, transfer('moveMask', 'masks', 0, 'effects', 0)), /shape, brush/)
  const full = graphic({ masks: Array(8).fill(shape), effects: [{ kind: 'invert', mask: shape }] })
  assert.throws(() => edit(full, transfer('moveMask', 'effects', 0, 'masks', 0)))
  assert.equal(appearance(full).masks.length, 8)
  assert.ok(appearance(full).effects[0].mask)
})
test('MCP moves a painted stroke, targets an effect outline, previews the changes and exports the new revision', async () => {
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
  const project = graphic({
    masks: [
      {
        kind: 'brush',
        base: 'hide',
        strokes: [
          {
            size: 0.16,
            points: [
              [0.38, 0.5],
              [0.57, 0.7, 0.5],
            ],
          },
        ],
      },
    ],
  })
  const { id } = await api.execute('import_figure', { project })
  const args = {
    id,
    commands: [
      transfer('moveMask', 'masks', 0, 'effects', 1),
      update({ feather: 8 }, 1),
      op('shapeMask', { from: 'spot' }),
      update({ angle: 45, opacity: 0.9 }),
    ],
  }
  await api.execute('edit_figure', { ...args, dryRun: true })
  assert.equal(saved.size, 1)
  const child = await api.execute('edit_figure', { ...args, dryRun: false })
  const inspected = await api.execute('inspect_figure', { id: child.id, detail: 'objects' })
  const style = inspected.objects[0].appearance
  assert.equal(style.masks, undefined)
  assert.equal(style.effects[0].mask.kind, 'path')
  assert.equal(style.effects[0].mask.angle, 45)
  assert.equal(style.effects[1].mask.feather, 8)
  assert.equal(style.effects[1].mask.strokes[0].points.length, 2)
  assert.equal(saved.get(id).doc.things[0].appearance.masks.length, 1)
  const png = await api.execute('export_figure', { id: child.id, format: 'png' })
  assert.ok(png.preview.startsWith('data:image/png;base64,iVBOR'))
  assert.match(A.guide().maskEdits.transfer, /copyMask/)
})
test('An outline crossing a projected edge only affects the visible overlap', async () => {
  const src = graphic({ effects: [{ kind: 'invert' }] }, { flipY: true, rot: 16 })
  src.things[1].hidden = false
  const d = E.author.edit(src, [
    {
      op: 'plane',
      ids: ['focus'],
      options: { values: { face: 'top', system: 'cabinet', spin: 13, turn: -4, depth: 0 } },
    },
    {
      op: 'plane',
      ids: ['spot'],
      options: { values: { face: 'left', system: 'cabinet', spin: -29, mirrorX: true, depth: 0 } },
    },
  ]).doc
  const outline = await render({ ...d, things: [d.things[1]] })
  const surface = await render({ ...d, things: [d.things[0]] })
  const target = await render(edit(d, op('shapeMask', { from: 'spot', hideSource: true })))
  let overlap = 0,
    outside = 0,
    painted = 0,
    error = 0
  for (let i = 0; i < target.pixels.length; i += 4) {
    const a = surface.pixels[i + 3] / 255,
      b = outline.pixels[i + 3] / 255,
      c = ((target.pixels[i + 3] / 255) * target.pixels[i + 1]) / 255
    overlap += a * b
    outside += (1 - a) * b
    painted += c
    error += Math.abs(a * b - c)
  }
  assert.ok(overlap > 3000 && outside > 1500)
  close(painted / overlap, 1, 0.012)
  assert.ok(error / overlap < 0.035)
})
