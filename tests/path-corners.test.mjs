import { test } from 'node:test'
import assert from 'node:assert/strict'
import { engine as E, PathStudio as P } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'

const C = P.corners
const near = (x, y, t = 1e-5) => assert.ok(Math.abs(x - y) < t, x + ' ≈ ' + y)
const rect = { id: 'a', kind: 'rect', x: 10, y: 15, w: 160, h: 120, color: '#ee7347', radius: 8 }
const doc = E.validate({ name: 'Edge test', w: 320, h: 300, things: [rect] })
const edit = (action, options, source = doc) =>
  E.author.edit(source, [{ op: 'curve', ids: ['a'], options: { action, ...options } }]).doc
const mixed = {
  radius: 6,
  cornerOverrides: [
    { index: 1, radius: 30 },
    { index: 2, corner: 'chamfer', radius: 20 },
    { index: 3, radius: 0 },
  ],
}
test('Mixed circular, beveled and sharp corners survive repeated edits, reopening, rotation, release and bake', () => {
  const shape = edit('corners', mixed)
  const copy = E.validate(JSON.parse(JSON.stringify(shape)))
  let o = copy.things[0]
  assert.deepEqual(o.construction.settings.cornerOverrides, mixed.cornerOverrides)
  const info = P.inspect(o, { corners: true })
  assert.equal(info.cornerCount, 4)
  assert.equal(info.total, 7)
  const [a, b, c, d] = info.corners
  assert.ok([a, b, c, d].every((v) => v.available && !v.limited))
  near(b.point[0], 10)
  near(b.point[1], 15)
  near(b.handle[0], 40)
  near(b.handle[1], 45)
  near(a.radius, 6)
  near(b.radius, 30)
  near(c.radius, 20)
  assert.equal(c.corner, 'chamfer')
  assert.equal(d.radius, 0)
  near(info.area, 160 * 120 - 200 - (6 ** 2 + 30 ** 2) * (1 - Math.PI / 4), 0.25)
  const sharp = edit('revise', { cornerOverrides: [], radius: 0 }, copy)
  near(P.inspect(sharp.things[0]).area, 160 * 120)
  const again = edit('revise', mixed, sharp)
  assert.equal(again.things[0].d, shape.things[0].d)
  const baked = edit('bake', {}, again)
  assert.equal(baked.things[0].construction, undefined)
  assert.equal(baked.things[0].d, shape.things[0].d)
  const recovered = edit('release', {}, again)
  near(P.inspect(recovered.things[0]).area, 160 * 120)
  o.rot = 49
  const rotated = edit('revise', { radius: 12 }, copy)
  const originalRot = P.inspect(rotated.things[0], { corners: true }).corners
  near(originalRot[0].radius, 12)
  near(originalRot[1].radius, 30)
  near(originalRot[1].angle, 90)
  assert.equal(P.inspect(rotated.things[0], { corners: true, limit: 2 }).nextCornerOffset, 2)
})
test('Short sides distribute space proportionally, one corner can use a full side, and open ends stay fixed', () => {
  const q = P.parse('M0 0 L0 140 L80 140 L80 0')
  const nodes = C.describe(q, { radius: 0, cornerOverrides: [{ index: 1, radius: 75 }] })
  near(nodes[1].radius, 75)
  const settings = {
    radius: 0,
    cornerOverrides: [
      { index: 1, radius: 120 },
      { index: 2, radius: 40 },
    ],
  }
  const [first, a, b, end] = C.describe(q, settings)
  assert.equal(first.available, false)
  assert.equal(end.available, false)
  assert.ok(a.limited && b.limited)
  near(a.radius, 60, 0.001)
  near(b.radius, 20, 0.001)
  assert.ok(a.end[0] < b.start[0])
  for (const corner of C.kinds) {
    const p = C.build(q, { corner, radius: 90 })
    assert.equal(p.closed, false)
    assert.equal(p.firstSegment.point.getDistance(q.firstSegment.point), 0)
    assert.equal(p.lastSegment.point.getDistance(q.lastSegment.point), 0)
    assert.equal(p.getCrossings().length, 0)
  }
})
test('Circular fillets meet the uncut Béziers tangentially on either winding without flattening', () => {
  for (const raw of [
    'M0 0C0 40 14 95 50 100L50 220',
    'M0 10L0 90C25 75 55 74 105 85',
    'M0 0C0 30 25 86 55 90 C50 130 90 200 122 210',
    'M10 10L190 11L110 48',
  ]) {
    for (const reverse of [true, false]) {
      const q = P.parse(raw)
      if (reverse) q.reverse()
      const v = C.describe(q, { radius: 7 })[1]
      near(v.radius, 7)
      const p = C.build(q, { radius: 7 })
      const curves = p.curves
      for (const [j, end] of [
        [0, 1],
        [curves.length - 1, 0],
      ]) {
        const piece = curves[j],
          arc = curves[j === 0 ? 1 : j - 1]
        const edge = piece.getPointAtTime(end),
          u = piece.getTangentAtTime(end)
        const center = new (P.scope().Point)(v.handle)
        near(edge.getDistance(center), 7)
        near(u.dot(center.subtract(edge)), 0)
        near(u.dot(arc.getTangentAtTime(1 - end)), 1)
        const source = q.curves[j === 0 ? 0 : 1]
        for (let i = 0; i < 11; i++)
          near(
            source.getNearestPoint(piece.getPointAtTime(i / 10)).getDistance(piece.getPointAtTime(i / 10)),
            0,
          )
        assert.equal(piece.isStraight(), source.isStraight())
      }
    }
  }
})
test('Compound paths keep winding and stable source numbering across holes', () => {
  const q = P.parse('M0 0H120V120H0ZM30 30V90H90V30Z')
  const a = { radius: 0, cornerOverrides: [{ index: 4, corner: 'notch', radius: 10 }] }
  const p = C.build(q, a)
  assert.equal(p.children.length, 2)
  near(Math.abs(p.area), 14400 - 3600 + 100)
  assert.equal(p.fillRule, q.fillRule)
  assert.equal(p.children[0].segments.length, 4)
  assert.equal(p.children[1].segments.length, 6)
})
test('Invalid overrides, duplicated IDs, open ends and oversized radii are rejected before changing the source', () => {
  const before = JSON.stringify(doc)
  for (const override of [
    [{ index: 1 }],
    [null],
    [{ index: -1, radius: 0 }],
    [{ index: 1, corner: 'teeth' }],
    [{ index: 10, radius: 9 }],
    [{ index: 1, radius: -1 }],
    [{ index: 0, radius: 5001 }],
    [{ index: 0, extra: 1, radius: 0 }],
    [
      { index: 0, radius: 12 },
      { index: 0, corner: 'smooth' },
    ],
  ]) {
    assert.throws(() => edit('corners', { cornerOverrides: override }))
  }
  assert.throws(() => C.build(P.parse('M0 0L10 10L15 0'), { cornerOverrides: [{ index: 0, radius: 9 }] }))
  assert.equal(JSON.stringify(doc), before)
})
test('MCP returns true source indices and radii on a live rounded shape', async () => {
  const records = new Map()
  const run = service(
    E,
    { write: (r) => records.set(r.id, structuredClone(r)), read: (id) => structuredClone(records.get(id)) },
    'https://example.test',
  ).execute
  const original = await run('import_figure', { project: doc })
  const read = async (id) => (await run('inspect_curve', { id, ids: ['a'], corners: true })).curves[0]
  assert.equal((await read(original.id)).cornerCount, 4)
  const edited = await run('edit_figure', {
    id: original.id,
    commands: [{ op: 'curve', ids: ['a'], options: { action: 'corners', ...mixed } }],
  })
  const current = await read(edited.id)
  assert.equal(current.total, 7)
  near(current.corners[1].radius, 30)
  assert.equal(current.corners[2].corner, 'chamfer')
  assert.equal(current.corners[3].radius, 0)
  const preview = await run('edit_figure', {
    id: edited.id,
    dryRun: true,
    preview: true,
    commands: [
      { op: 'curve', ids: ['a'], options: { action: 'revise', cornerOverrides: [], corner: 'smooth' } },
    ],
  })
  assert.ok(preview.preview.startsWith('data:image/png;base64,'))
  assert.equal(records.size, 2)
})
