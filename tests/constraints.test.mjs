import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E, Artboards as B } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
const C = E.author.Constraints
const rect = (id, x, y, w, h) => ({ id, x, y, w, h, kind: 'rect', color: '#87acea' })
const initial = E.validate({
  name: 'Multi-width',
  w: 1000,
  h: 700,
  things: [
    { id: 'label', kind: 'text', x: 285, y: 250, w: 100, h: 30, fs: 18, text: 'a. Control' },
    rect('plate', 100, 100, 300, 200),
    rect('tile', 110, 110, 60, 60),
    rect('bar', 100, 668, 800, 2),
  ],
})
const edit = (doc, ...commands) => E.author.edit(doc, commands).doc
const cmd = (op, options, ...ids) => ({ op, options, ...(ids.length ? { ids } : {}) })
const pin = (id, options) => cmd('constraints', options, id)
const page = (width, height, extra = {}) => cmd('canvas', { width, height, ...extra })
const options = { x: 'end', y: 'end' }
const stretch = { width: 'stretch', y: 'end' }
const get = (d, key) => d.things.find((o) => o.id === key)
const box = (d, key) => {
  const { x, y, w, h } = get(d, key)
  return [x, y, w, h]
}
const nested = edit(
  initial,
  pin('label', { ...options, frame: 'plate' }),
  pin('tile', { x: 'start', y: 'start', frame: 'plate' }),
  pin('plate', { x: 'center', y: 'center', width: 'scale', height: 'stretch' }),
  pin('bar', stretch),
)
test('References follow the correct frame even when descendants precede it in the stack', () => {
  const next = edit(nested, page(2000, 1100))
  assert.deepEqual(box(next, 'plate'), [450, 100, 600, 600])
  assert.deepEqual(box(next, 'label'), [935, 650, 100, 30])
  assert.deepEqual(box(next, 'tile'), [460, 110, 60, 60])
  assert.deepEqual(box(next, 'bar'), [100, 1068, 1800, 2])
  assert.deepEqual(edit(next, page(1000, 700)), nested)
  assert.equal(get(initial, 'plate').pins, undefined)
  assert.deepEqual(E.validate(JSON.parse(JSON.stringify(next))), next)
})
test('Individual edits rebase without losing pins. Assembly movement propagates once.', () => {
  const a = edit(nested, cmd('move', { dx: 50, dy: 40 }, 'plate'))
  assert.deepEqual(box(a, 'tile'), [160, 150, 60, 60])
  assert.deepEqual(box(a, 'label'), [335, 290, 100, 30])
  const b = edit(a, cmd('move', { dx: 12 }, 'plate', 'tile', 'label'))
  assert.deepEqual(box(b, 'tile'), [172, 150, 60, 60])
  const c = edit(b, cmd('move', { dx: 13 }, 'label'), cmd('set', { values: { w: 400, h: 250 } }, 'plate'))
  assert.deepEqual(box(c, 'label'), [460, 340, 100, 30])
  assert.deepEqual(box(c, 'tile'), [172, 150, 60, 60])
  const off = edit(c, pin('label', { clear: true }), cmd('move', { dx: 80 }, 'plate'))
  assert.deepEqual(box(off, 'label'), box(c, 'label'))
  assert.equal(get(off, 'label').pins, undefined)
})
test('Reference dimensions make responsive changes reversible across many single-axis changes and limits', () => {
  const d = edit(
    initial,
    pin('plate', {
      x: 'relative',
      y: 'relative',
      width: 'scale',
      height: 'scale',
      fit: 'contain',
      minWidth: 200,
      maxWidth: 550,
    }),
  )
  const tiny = edit(d, page(200, 350))
  assert.equal(get(tiny, 'plate').w, 200)
  assert.ok(Math.abs(get(tiny, 'plate').h - 400 / 3) < 1e-8)
  const large = edit(tiny, page(2000, 350), page(2000, 2100))
  assert.equal(get(large, 'plate').w, 550)
  assert.equal(get(large, 'plate').x, 225)
  const back = edit(large, page(1000, 2100), page(1000, 700))
  assert.deepEqual(box(back, 'plate'), box(d, 'plate'))
  const manual = edit(d, page(2000, 1400, { constraints: false }), page(1000, 700))
  assert.equal(get(manual, 'plate').w, 200)
})
test('Resize a bundle once, scale type, and treat locked frames as stationary parents', () => {
  const bundled = edit(
    initial,
    cmd(
      'constraints',
      { width: 'scale', height: 'scale', fit: 'width', styles: true, together: true },
      'label',
      'tile',
    ),
  )
  assert.equal(C.describe(bundled).length, 1)
  const d = edit(bundled, page(2000, 1400))
  assert.deepEqual(box(d, 'label'), [460, 390, 200, 60])
  assert.equal(get(d, 'label').fs, 36)
  assert.equal(get(d, 'label').pins.bundle, get(d, 'tile').pins.bundle)
  const locked = edit(bundled, cmd('lock', { value: true }, 'tile'), page(2000, 1400))
  assert.deepEqual(box(locked, 'label'), box(initial, 'label'))
  const partial = edit(bundled, pin('tile', { clear: true }), page(2000, 1400))
  assert.equal(get(partial, 'label').pins.bundle, undefined)
  assert.deepEqual(box(partial, 'label'), [285, 250, 200, 60])
})
test('Copy and duplicate remap parents, remove dangling links and rebase translated content', () => {
  const dup = edit(nested, cmd('artboard', { action: 'duplicate', width: 2000, height: 1100, id: 'cover' }))
  const p = B.records(dup)
  assert.equal(p[1].things[0].pins.frame, p[1].things[1].id)
  assert.deepEqual(box(p[1], p[1].things[0].id), [935, 650, 100, 30])
  assert.deepEqual(box(p[0], 'label'), box(nested, 'label'))
  const d = edit(nested, cmd('duplicate', { dx: 300, dy: 0 }, 'plate', 'tile', 'label'))
  const [copyLabel, copyPlate] = d.things.slice(-3)
  assert.equal(copyLabel.pins.frame, copyPlate.id)
  const n = edit(d, cmd('move', { dy: 61 }, copyPlate.id))
  assert.equal(n.things[0].y, 250)
  assert.equal(n.things.at(-3).y, 311)
  const removed = edit(nested, cmd('delete', {}, 'plate'))
  assert.ok(!get(removed, 'tile').pins && !get(removed, 'label').pins)
  assert.equal(B.copy([nested.things[0]])[0].pins, undefined)
})
test('Repeated live drag samples use original object geometry and permit full cancellation', () => {
  const d = structuredClone(nested)
  for (const x of [202, 403, 109, 225, 101, 100]) {
    d.things[1].x = x
    C.sync(nested, d, { preview: new Set(['plate']) })
    assert.equal(d.things[0].x, x + 185)
  }
  assert.deepEqual(d, nested)
})
test('Reject cyclic or malformed relationships before editing a saved figure', () => {
  assert.throws(() => edit(nested, pin('plate', { frame: 'label' })), /descendants/)
  assert.throws(() => edit(nested, pin('tile', { frame: 'tile' })), /outside/)
  assert.throws(() => edit(nested, pin('tile', { frame: 'missing' })), /exist/)
  assert.throws(() => edit(nested, pin('tile', { fit: 'width', maxWidth: 100, minHeight: 200 })), /aspect/)
  for (const v of [
    { x: 'down' },
    { minWidth: -1 },
    { fit: 'unknown' },
    { maxHeight: Infinity },
    { styles: 'true' },
  ])
    assert.throws(() => edit(initial, pin('plate', v)))
  const d = structuredClone(nested)
  d.things[1].pins.frame = 'label'
  assert.throws(() => E.validate(d), /descendants/)
})
test('MCP returns layout dependencies and accepts named selection references', async () => {
  const entries = new Map()
  const { execute } = service(
    E,
    {
      write: async (r) => entries.set(r.id, structuredClone(r)),
      read: async (k) => structuredClone(entries.get(k)),
    },
    'https://example.test',
  )
  const guide = await execute('editor_guide', { command: 'constraints' })
  assert.ok(guide.fit.includes('contain'))
  const r = await execute('edit_figure', {
    commands: [
      { ...cmd('add', { objects: [rect('holder', 70, 70, 200, 200)] }), as: 'holder' },
      cmd('add', { objects: [rect('star', 210, 90, 35, 35)] }),
      cmd('constraints', { frame: '@holder', x: 'end' }, 'star'),
      cmd('set', { values: { w: 410 } }, 'holder'),
    ],
  })
  const saved = await execute('inspect_figure', { id: r.id, constraints: true })
  assert.equal(saved.objects[1].x, 420)
  assert.equal(saved.constraints[0].frame, 'holder')
  assert.deepEqual(saved.constraints[0].ids, ['star'])
})

test('Fitting free artwork still respects a stationary frame, fixed label and its font size when enabled', () => {
  const d = edit(initial, pin('plate', {}), pin('label', { ...options, frame: 'plate' }))
  for (const next of [
    page(2000, 1400, { scale: true, constraints: true }),
    cmd('artboard', { action: 'setup', width: 2000, height: 1400, scale: true, constraints: true }),
  ]) {
    const full = edit(d, next)
    assert.deepEqual(box(full, 'plate'), box(d, 'plate'))
    assert.deepEqual(box(full, 'label'), box(d, 'label'))
    assert.equal(get(full, 'label').fs, 18)
    assert.equal(get(full, 'tile').w, 120)
  }
  const fixed = edit(d, page(2000, 1400, { scale: true }))
  assert.equal(get(fixed, 'label').fs, 36)
  assert.equal(get(fixed, 'plate').w, 600)
})
test('Copied panels use their destination dimensions as the new reference', () => {
  const d = edit(
    nested,
    cmd('artboard', { action: 'new', id: 'other', width: 1800, height: 1100 }),
    cmd('artboard', { action: 'switch', board: 'board-1' }),
    cmd('artboard', { action: 'copySelection', board: 'other', center: true }, 'plate', 'label', 'tile'),
  )
  assert.deepEqual(d.things[1].pins.base.slice(0, 2), [1800, 1100])
  const n = edit(d, page(3600, 1100))
  assert.equal(n.things[1].w, 600)
  assert.equal(n.things[0].x, n.things[1].x + 485)
})
