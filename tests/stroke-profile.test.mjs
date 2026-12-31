import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E, PathStudio as P } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
const A = E.author,
  I = A.InkStudio
const doc = E.validate({
  name: 'Stroke',
  w: 610,
  h: 380,
  things: [{ kind: 'line', id: 'l', x: 110, y: 190, w: 390, h: 0, color: '#2779B6', weight: 20 }],
})
const cmd = (d, op, options) => A.edit(d, [{ op, ids: ['l'], options }]).doc
const make = (opt) => cmd(doc, 'curve', { action: 'profile', width: 20, profile: 'uniform', ...opt })
const read = (d) => P.inspect(d.things[0], { pressure: true }).pressure
const near = (x, y, t = 1e-5) => assert.ok(Math.abs(x - y) < t, x + ' ≈ ' + y)
const stroke = () =>
  cmd(doc, 'ink', { action: 'apply', preset: 'fineliner', width: 20, profile: 'uniform' })
const ink = (d, opts) => cmd(d, 'ink', { action: 'width', ...opts })

test('Independent sides stay fixed across a straight variable-width stroke and persist after reopen', () => {
  const edits = [
    { at: 0.4, left: 22 },
    { at: 0.72, left: 2 },
  ]
  for (const smooth of [true, false]) {
    const created = make({ widthEdits: edits, smooth })
    const d = E.validate(JSON.parse(JSON.stringify(created)))
    const { settings, handles } = read(d)
    assert.equal(handles.length, 4)
    for (const h of handles) near(h.right, 10)
    near(handles[1].left, 22)
    near(handles[2].left, 2)
    near(handles[1].point[0], 266)
    near(handles[1].normal[1], -1)
    near(d.things[0].y, 168, 0.14)
    near(d.things[0].y + d.things[0].h, 200, 0.14)
    assert.ok(settings.profile[1][2] > 0)
    const changed = cmd(d, 'curve', {
      action: 'revise',
      widthEdits: [
        { index: 1, left: 12, right: 32 },
        { index: 2, value: null },
      ],
    })
    near(read(changed).handles[1].right, 32)
    assert.equal(read(changed).handles.length, 3)
    const baked = cmd(changed, 'curve', { action: 'bake' })
    assert.equal(baked.things[0].construction, undefined)
    assert.equal(baked.things[0].d, changed.things[0].d)
    near(read(d).handles[1].left, 22)
  }
})
test('Left and right edge positions respect reversal, rotation, scaling and the original pen angle', () => {
  const d = make({ reverse: true, widthEdits: [{ at: 0.25, right: 21 }] })
  const handle = read(d).handles[1]
  near(handle.point[0], 110 + 390 * 0.75)
  const o = d.things[0]
  o.rot = 75
  o.w *= 2
  o.h *= 2
  const p = read(d)
  near(p.handles[1].right, 42)
  near(p.handles[1].left, 20)
  const r = cmd(d, 'curve', { action: 'revise', widthEdits: [{ index: 1, left: 8 }] })
  near(read(r).handles[1].right, 42)
  near(read(r).handles[1].left, 8)
  const reflected = structuredClone(r)
  reflected.things[0].matrix[0] *= -1
  const left = read(reflected).handles[1].left
  near(left, 42)
})
test('Ink keeps a changing edge when trimmed, reshaped and drawn with a pressure-sensitive pen', () => {
  const a = ink(stroke(), { at: 0.5, right: 26 })
  const b = ink(a, { index: 1, left: 9 })
  const t = cmd(b, 'ink', { action: 'trim', start: 0.25, end: 0.75 })
  const [first, mid, last] = I.inspect(t.things[0]).handles
  near(first.right, 18)
  near(first.left, 9.5)
  near(last.right, 18)
  near(last.left, 9.5)
  near(mid.left, 9)
  near(mid.right, 26)
  near(mid.at, 0.5)
  const c = ink(t, { index: 1, balance: null })
  near(read(c).handles[1].left, 17.5)
  near(read(c).handles[1].right, 17.5)
  const reshaped = cmd(b, 'ink', {
    action: 'spine',
    points: [
      [10, 110, 0.3],
      [110, 100, 0.9],
      [200, 60, 0.55],
    ],
    controller: 'pressure',
    simplify: 0,
  })
  assert.ok(I.current(reshaped.things[0]).profile.some((r) => r[2] < 0))
  assert.ok(P.from(reshaped.things[0]).bounds.width > 165)
  assert.deepEqual(read(c).handles, I.inspect(c.things[0]).handles)
})
test('Invalid edge edits never alter the source', () => {
  const d = stroke(),
    before = JSON.stringify(d)
  for (const a of [
    { index: 0, balance: 1.01 },
    { index: 0, left: -1 },
    { at: 0.5, right: 161 },
    { index: 0, value: 1, right: 8 },
    { index: 0.5, left: 7 },
    { at: 0.5, balance: NaN },
  ]) {
    assert.throws(() => ink(d, a))
    assert.throws(() => make({ widthEdits: [a] }))
  }
  for (const v of [
    [0, 1, -1.001],
    [0, 1, 1.001],
    [0, 1, 0, 9],
    [0, 1, null],
  ]) {
    assert.throws(() => make({ profile: [v, [1, 1]] }))
  }
  assert.equal(JSON.stringify(d), before)
})
test('MCP edits individual edges and returns widths in page units for both kinds of stroke', async () => {
  const records = new Map()
  const run = service(
    E,
    { write: (r) => records.set(r.id, structuredClone(r)), read: (id) => structuredClone(records.get(id)) },
    'https://example.test',
  ).execute
  const source = await run('import_figure', { project: doc })
  const apply = (id, op, options) => run('edit_figure', { id, commands: [{ op, ids: ['l'], options }] })
  const a = await apply(source.id, 'curve', {
    action: 'profile',
    profile: 'uniform',
    width: 19,
    widthEdits: [{ at: 0.61, left: 12, right: 8 }],
  })
  const b = await apply(a.id, 'curve', { action: 'revise', widthEdits: [{ index: 1, right: 27 }] })
  const h = (await run('inspect_curve', { id: b.id, ids: ['l'], pressure: true })).curves[0].pressure
    .handles[1]
  near(h.left, 12)
  near(h.right, 27)
  const i = await apply(source.id, 'ink', {
    action: 'apply',
    preset: 'fineliner',
    width: 20,
    profile: 'uniform',
  })
  const j = await apply(i.id, 'ink', { action: 'width', at: 0.4, left: 5 })
  const m = await run('inspect_ink', { id: j.id, object: 'l' })
  near(read(records.get(j.id).doc).handles[1].left, 5)
  near(m.handles[1].left, 5)
  near(m.handles[1].right, 10)
})
