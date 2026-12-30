import { test } from 'node:test'
import assert from 'node:assert/strict'
import { engine as E, BioBrush } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'

const blank = { name: 'Stroke', w: 1300, h: 800, things: [] },
  A = E.author
const add = (op, options) =>
  A.edit(blank, [{ op, options: { id: 's', x: 52, y: 20, w: 780, h: 340, ...options } }]).doc
const edit = (doc, action, options = {}) =>
  A.edit(doc, [{ op: 'brushEdit', ids: ['s'], options: { action, ...options } }]).doc
const dist = (a, b, tol = 0.03) => assert.ok(Math.abs(a - b) < tol, a + ' should equal ' + b)
function world(o, p) {
  const theta = (o.rot * Math.PI) / 180,
    c = Math.cos(theta),
    s = Math.sin(theta),
    x = p.x - o.w / 2,
    y = p.y - o.h / 2
  return [o.x + o.w / 2 + c * x - s * y, o.y + o.h / 2 + s * x + c * y]
}
function positions(d) {
  return d.things.flatMap((o) => A.inspectBrush(o, { limit: 255 }).positions.map((p) => world(o, p)))
}
test('Cubic editing, rotating and cutting preserve the original curve and repeat count', async () => {
  const d = add('brush', {
    points: [
      [0.04, 0.5],
      [0.45, 0.14],
      [0.7, 0.73],
      [0.98, 0.2],
    ],
    key: 'flat_t',
    unit: 47,
  })
  d.things[0].rot = -32
  const q = edit(d, 'handles')
  const o = q.things[0],
    initial = BioBrush.spine(d.things[0])
  assert.equal(o.tangents.length, 4)
  assert.equal(BioBrush.spine(o).trace, initial.trace)
  const added = edit(q, 'insert', { at: 0.446 })
  assert.equal(added.things[0].points.length, 5)
  const t = edit(q, 'control', { index: 1, side: 1, delta: [0.08, 0.1], link: true })
  const [l, r] = t.things[0].tangents[1]
  dist(l[0] * r[1], l[1] * r[0], 1e-10)
  const result = edit(t, 'cut', { at: 0.437 })
  assert.equal(result.things.length, 2)
  const [a, b] = result.things
  assert.equal(a.id, 's')
  assert.notEqual(a.id, b.id)
  const p = positions(t),
    repeated = positions(result)
  assert.equal(p.length, repeated.length)
  for (const [i, [x, y]] of p.entries()) {
    dist(repeated[i][0], x, 0.34)
    dist(repeated[i][1], y, 0.34)
  }
  const sa = BioBrush.spine(a),
    sb = BioBrush.spine(b)
  dist(sa.length + sb.length, BioBrush.spine(t.things[0]).length, 0.1)
  const start = world(b, sb.samples[0]),
    end = world(a, sa.samples.at(-1))
  start.forEach((v, i) => dist(v, end[i], 1e-6))
  assert.deepEqual(E.validate(result), result)
  const svg = await E.graphics().svg(result)
  assert.equal((svg.match(/<use /g) || []).length, p.length)
  assert.doesNotMatch(svg, /NaN|undefined|Infinity/)
})
test('Keep, remove, and open ring remap track ranges, gaps, tapers and individual markers', async () => {
  const d = add('bioBrush', { preset: 'fluid', form: 'bend' })
  const r = d.things[0].ribbon
  r.pins.forEach((pin, i) => (pin.at = [0.15, 0.45, 0.85][i]))
  r.gaps = [
    [0.15, 0.3],
    [0.58, 0.65],
  ]
  r.profile = [
    [0, 1.3],
    [0.35, 0.8],
    [0.9, 1.4],
  ]
  r.tracks[0].start = 0.18
  const gap = edit(d, 'gap', { at: 0.3, to: 0.7 })
  const [first, second] = gap.things
  assert.equal(first.ribbon.pins.length, 1)
  assert.equal(second.ribbon.pins.length, 1)
  dist(first.ribbon.pins[0].at, 0.5)
  dist(second.ribbon.pins[0].at, 0.5)
  dist(first.ribbon.tracks[0].start, 0.6)
  assert.equal(first.ribbon.gaps.length, 1)
  assert.equal(second.ribbon.gaps.length, 0)
  const part = edit(d, 'trim', { at: 0.12, to: 0.63 }).things[0]
  assert.equal(part.ribbon.pins.length, 2)
  assert.equal(part.ribbon.gaps[1][1], 1)
  assert.equal(part.ribbon.profile.length, 3)
  const ring = add('bioBrush', { preset: 'fluid', form: 'circle' })
  const a = edit(ring, 'cut', { at: 0.4 }).things[0]
  assert.equal(a.closed, false)
  assert.equal(a.ribbon.pins.length, ring.things[0].ribbon.pins.length)
  dist(BioBrush.spine(a).length, BioBrush.spine(ring.things[0]).length)
  const arc = edit(ring, 'gap', { at: 0.2, to: 0.69 }).things[0]
  dist(BioBrush.spine(arc).length / BioBrush.spine(ring.things[0]).length, 0.51, 0.002)
  assert.ok(!arc.closed)
  assert.doesNotMatch(await E.graphics().svg(gap), /NaN|undefined/)
})
test('Split base diagrams keep strand-specific trims, displayed letters and twist phase', async () => {
  const sequence = 'ATGGCCTTAACG',
    d = add('dna', { duplex: { sites: 12, ends: [2, 0, 0, 1], sequence, look: 'twist', turns: 2 } })
  const result = edit(d, 'cut', { at: 0.59 })
  const [a, b] = result.things.map((o) => o.duplex)
  assert.equal(a.sequence + b.sequence, sequence)
  assert.equal(a.sites, 7)
  assert.deepEqual(a.ends, [2, 0, 0, 0])
  assert.deepEqual(b.ends, [0, 0, 0, 1])
  dist(a.turns + b.turns, 2)
  dist(b.phase, a.turns % 1)
  const ring = add('dna', {
    duplex: { sequence, sites: 12 },
    closed: true,
    points: [
      [0, 0.3],
      [0.4, 1],
      [1, 0.3],
    ],
  })
  assert.equal(
    edit(ring, 'cut', { at: 0.25 }).things[0].duplex.sequence,
    sequence.slice(3) + sequence.slice(0, 3),
  )
  assert.throws(() => edit(d, 'cut', { at: 0.1 }), /three/)
  assert.throws(() => edit(d, 'cut', { at: 3 }), /from 0/)
  assert.throws(() => add('dna', { duplex: { sites: 3, sequence: 'T<X' } }))
  assert.throws(() => add('dna', { duplex: { sites: 3, sequence: 'ATGC' } }))
})
test('Strokes validate bounds and reject destructive or malformed edits', () => {
  const d = add('brush', {})
  for (const opts of [
    { tangents: [[[1, 2]]] },
    { placements: [{ at: 2 }] },
    { placements: [] },
    { placements: [{ at: 1, scale: 'smaller' }] },
  ]) {
    assert.throws(() => E.validate({ ...d, things: [{ ...d.things[0], ...opts }] }))
  }
  assert.throws(() => edit(d, 'control', { index: 0, side: 0, delta: [0, Infinity] }))
  assert.throws(() => edit(d, 'remove', { index: 0 }))
  assert.throws(() => edit(d, 'trim', { at: 0.6, to: 0.5 }))
  assert.throws(() => edit(d, 'cut', { at: 1 }))
  assert.throws(() => edit(d, 'insert', { at: 0 }))
  d.things[0].locked = true
  assert.throws(() => edit(d, 'cut', { at: 0.4 }), /nlock/)
})
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
test('The assistant can cut and inspect pattern and DNA strokes', async () => {
  const api = service(E, memory(), 'https://example.test')
  const d = await api.execute('edit_figure', {
    commands: [
      { op: 'dna', options: { id: 'a', duplex: { sites: 12 } } },
      { op: 'brushEdit', ids: ['a'], options: { action: 'cut', at: 0.5 } },
      { op: 'brush', options: { id: 'b', key: 'unit_actin' } },
    ],
  })
  const q = await api.execute('inspect_brush', { id: d.id, object: 'a' })
  assert.equal(q.duplex.sites, 6)
  assert.equal(q.mode, 'handles')
  const b = await api.execute('inspect_brush', { id: d.id, object: 'b', offset: 1, limit: 2 })
  assert.equal(b.positions.length, 2)
  assert.ok(b.total > 2)
})
