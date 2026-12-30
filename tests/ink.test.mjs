import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
const A = E.author,
  I = A.InkStudio,
  doc = { name: 'Ink', w: 1000, h: 750, things: [] }
const points = [
  [40, 175],
  [125, 50],
  [310, 210],
  [412, 90],
  [565, 152],
]
const start = (options = {}) => ({ op: 'ink', options: { points, id: 'trace', ...options } })
const edit = (action, options = {}) => ({ op: 'ink', ids: ['trace'], options: { action, ...options } })
const apply = (...cmd) => A.edit(doc, cmd).doc
const one = (...cmd) => apply(...cmd).things[0]
const near = (x, y, e = 0.01) => assert.ok(Math.abs(x - y) < e, x + ' != ' + y)
const line = start({
  points: [
    [20, 120],
    [320, 120],
  ],
  preset: 'fineliner',
  width: 8,
})
const example = I.guide().example
test('Every ink preset uses real outlines, round-trips and keeps the sampled curve', async () => {
  assert.equal(Object.keys(I.presets).length, 23)
  for (const preset of Object.keys(I.presets)) {
    const v = apply(start({ preset }))
    const o = E.validate(JSON.parse(JSON.stringify(v))).things[0]
    const read = I.inspect(o)
    const params = I.preset(preset)
    assert.equal(read.settings.nib.kind, params.nib.kind)
    near(read.settings.width, params.width)
    near(o.opacity, params.opacity)
    assert.equal(o.id, 'trace')
    assert.ok(o.d.startsWith('M') && o.d.length > 22)
    const first = I.spine(o).firstSegment.point
    near(first.x, points[0][0])
    near(first.y, points[0][1])
    const xml = await E.graphics().svg(v)
    assert.match(xml, /<path /)
    assert.doesNotMatch(xml, /NaN|Infinity|<image/)
  }
})
test('Pressure, velocity, minimum, stabilization and simplification produce bounded profiles', () => {
  const p = Array.from({ length: 380 }, (_, i) => [i + 10, 100 + Math.cos(i * 0.2) * 15, i / 379, i * 12])
  const first = one(start({ ...example, points: p, minimum: 0.05, stabilizer: 'window', radius: 3 }))
  const a = I.inspect(first)
  assert.ok(a.handles[0].width < 0.06 && a.handles.at(-1).width > 0.98)
  assert.ok(a.handles.length <= 64)
  const s = I.samples(p),
    q = I.stabilize(s, 'rope', 7)
  assert.deepEqual(q[0], s[0])
  assert.deepEqual(q.at(-1), s.at(-1))
  const speed = (ms) =>
    I.current(
      one(
        start({
          points: [
            [40, 120, null, 0],
            [150, 120, null, ms],
          ],
          controller: 'velocity',
          minimum: 0.2,
        }),
      ),
    ).profile[0][1]
  assert.ok(speed(12) < speed(550))
  assert.throws(() => one(start({ controller: 'pressure' })), /pressure/)
  assert.throws(
    () =>
      I.samples([
        [50, 0, 1, 44],
        [60, 1, 0.6, 33],
      ]),
    /time order/,
  )
  assert.throws(() => one(start({ nib: { kind: 'foo' } })), /listed/)
  assert.throws(() => one(start({ nib: { kind: 'rake', count: 3.1 } })), /whole/)
  assert.throws(
    () =>
      one(
        start({
          profile: [
            [0, 1],
            [0.3, 1],
            [0.1, 1],
            [1, 1],
          ],
        }),
      ),
    /increasing/,
  )
})
test('Width handles track the source under rotation, scaling and profile reversal', () => {
  const source = apply(line, edit('apply', { preset: 'calligraphy', reverse: true }))
  const o = source.things[0]
  o.rot = 30
  o.w *= 2
  o.h *= 2
  const added = A.edit(source, [edit('width', { at: 0.25, value: 0.36 })]).doc
  const read = I.inspect(added.things[0])
  near(read.settings.nib.angle, 63)
  near(read.settings.width, 36)
  assert.equal(read.handles.length, 3)
  const p = I.spine(o),
    where = p.getPointAt(p.length * 0.75)
  near(read.handles[1].point[0], where.x)
  near(read.handles[1].point[1], where.y)
  const move = A.edit(added, [edit('width', { index: 1, at: 0.35, value: 2 })]).doc
  near(I.inspect(move.things[0]).handles[1].width, 2)
  const remove = A.edit(move, [edit('width', { index: 1, value: null })]).doc
  assert.equal(I.inspect(remove.things[0]).handles.length, 2)
  assert.throws(() => one(line, edit('width', { index: 0, value: null })), /first/)
  assert.equal(source.things[0].construction.settings.profile.length, 2)
})
test('Cut, continue and trim retain geometry and selection identity, including through the seam of a ring', () => {
  const erase = edit('erase', {
    points: [
      [150, 40],
      [150, 220],
    ],
    radius: 12,
  })
  const v = apply(line, erase)
  assert.deepEqual(v.things.map(I.shape), [true, true])
  assert.equal(v.things[0].id, 'trace')
  assert.notEqual(v.things[1].id, 'trace')
  near(I.spine(v.things[0]).length, 118)
  near(I.spine(v.things[1]).length, 158)
  const c = one(
    line,
    edit('extend', {
      points: [
        [320, 120],
        [390, 120],
      ],
    }),
    edit('trim', { start: 0.2, end: 0.8 }),
  )
  near(I.spine(c).length, 222)
  near(I.spine(c).firstSegment.point.x, 94)
  const b = one(
    line,
    edit('extend', {
      points: [
        [20, 120],
        [2, 120],
      ],
      start: true,
    }),
  )
  near(I.spine(b).firstSegment.point.x, 2)
  assert.equal(apply(line, edit('erase', { points: [[100, 100]], radius: 500 })).things.length, 0)
  const ring = start({
    points: [
      [20, 20],
      [120, 20],
      [120, 120],
      [20, 120],
    ],
    simplify: 0,
    closed: true,
  })
  const out = apply(ring, edit('erase', { points: [[120, 75]], radius: 10 }))
  assert.equal(out.things.length, 1)
  near(I.spine(out.things[0]).length, 380)
  assert.equal(I.inspect(out.things[0]).closed, false)
})
test('Ink can wrap a normal path, remain live after a pressure edit, release, or bake the visible path', () => {
  const ordinary = {
    kind: 'rect',
    id: 'trace',
    x: 10,
    y: 15,
    w: 240,
    h: 120,
    color: '#44aa77',
    stroke: '#182658',
    weight: 2,
  }
  const base = { ...doc, things: [ordinary] }
  const styled = A.edit(base, [edit('apply', { preset: 'rake', color: '#1189dc' })]).doc
  assert.ok(I.shape(styled.things[0]))
  assert.equal(styled.things[0].color, '#1189dc')
  const curve = (action) => ({ op: 'curve', ids: ['trace'], options: { action } })
  const revised = A.edit(styled, [{ ...curve('revise'), options: { action: 'revise', width: 10 } }]).doc
  assert.equal(I.current(revised.things[0]).nib.kind, 'rake')
  const release = A.edit(styled, [curve('release')]).doc.things[0]
  assert.ok(!I.shape(release))
  assert.equal(release.kind, 'path')
  assert.ok(!I.shape(A.edit(styled, [curve('bake')]).doc.things[0]))
  const replaced = A.edit(styled, [
    edit('spine', {
      points: [
        [30, 100],
        [290, 100],
      ],
    }),
  ]).doc.things[0]
  near(I.spine(replaced).length, 260)
  const copies = A.edit(styled, [edit('apply', { preset: 'wave', keep: true })]).doc.things
  assert.equal(copies.length, 2)
  assert.equal(I.current(copies[1]).nib.kind, 'wave')
})
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
test('The MCP guide can drive draw, inspect and revise from a current project', async () => {
  const api = service(E, memory(), 'http://127.0.0.1:4173')
  const g = await api.execute('editor_guide', { command: 'ink' })
  assert.equal(g.presets.weave.nib.kind, 'ribbon')
  const created = await api.execute('import_figure', { project: doc })
  const updated = await api.execute('edit_figure', { id: created.id, commands: [start(g.example.options)] })
  const v = await api.execute('inspect_ink', { id: updated.id, object: 'trace' })
  assert.equal(v.settings.nib.kind, 'italic')
  assert.equal(v.paths, 1)
  assert.equal(v.handles[0].at, 0)
  const changed = await api.execute('edit_figure', {
    id: updated.id,
    commands: [edit('width', { index: 0, value: 0.38 })],
  })
  const after = await api.execute('inspect_ink', { id: changed.id, object: 'trace' })
  near(after.handles[0].width, 0.38)
  const rows = await api.execute('workspace_guide', { query: 'vector eraser' })
  assert.ok(rows.items.some((v) => v.mcp?.command === 'ink'))
})
