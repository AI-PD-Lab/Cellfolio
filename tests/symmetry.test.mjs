import { test } from 'node:test'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
const A = E.author
const d = { name: 'Symmetry', w: 800, h: 600, things: [] },
  S = A.Symmetry
const action = (op, options, ids) => ({ op, options, ...(ids ? { ids } : {}) }),
  apply = (d, ...commands) => A.edit(d, commands).doc
const ink = {
  id: 'a',
  preset: 'calligraphy',
  points: [
    [521, 236],
    [571, 274],
    [605, 231],
    [640, 209],
    [646, 235],
  ],
  width: 27,
  color: '#6253B4',
}
const draw = (symmetry = { spokes: 6, mirror: true }) => apply(d, action('ink', { ...ink, symmetry }))

const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-5, x + ' should equal ' + y)
const center = (o) => [o.x + o.w / 2, o.y + o.h / 2]
const checkPoint = (u, v) => {
  near(u[0], v[0])
  near(u[1], v[1])
}
test('Page-centered mirrors, clockwise rotations and arbitrary guide angles transform the original point', () => {
  const v = S.guide(S.settings({}, d))[1]
  checkPoint(v.point(550, 250), [250, 250])
  const h = S.guide(S.settings({ angle: 0 }, d))[1]
  checkPoint(h.point(550, 250), [550, 350])
  const p = S.guide(S.settings({ angle: 45, centerX: 90, centerY: 10 }, d))[1]
  checkPoint(p.point(110, 25), [105, 30])
  const ring = S.guide(S.settings({ spokes: 4, mirror: false }, d))
  checkPoint(ring[1].point(620, 300), [400, 520])
  for (const op of ring) checkPoint(op.point(400, 300), [400, 300])
})
test('All twelve calligraphic strokes retain an editable spine, pen angle and width', async () => {
  const q = draw()
  assert.equal(q.things.length, 12)
  const [src, copy] = q.things
  const plan = copy.sequence.plan
  assert.equal(plan.mode, 'symmetry')
  const steps = S.guide(plan)
  const original = A.InkStudio.spine(src)
  for (const [i, t] of q.things.entries()) {
    checkPoint(center(t), steps[i].point(...center(src)))
    const u = A.InkStudio.spine(t)
    near(original.length, u.length)
    for (const s of [0.1, 0.35, 0.87]) {
      const p = original.getPointAt(s * original.length),
        r = u.getPointAt(s * u.length)
      near(r.x, steps[i].point(p.x, p.y)[0])
      near(r.y, steps[i].point(p.x, p.y)[1])
    }
  }
  near(A.InkStudio.current(copy).nib.angle, 147)
  const changed = apply(q, action('ink', { action: 'apply', width: 32, color: '#B75372' }, ['a']))
  assert.ok(
    changed.things.every(
      (x) => x.color === '#B75372' && Math.abs(A.InkStudio.current(x).width - 32) < 1e-6,
    ),
  )
  assert.deepEqual(
    changed.things.map((o) => o.id),
    q.things.map((o) => o.id),
  )
  const expanded = apply(q, action('sequence', { action: 'expand' }, [copy.id]))
  assert.ok(expanded.things.every((o) => !o.sequence))
  const svg = await E.graphics().svg(q)
  assert.doesNotMatch(svg, /data-axis|NaN|undefined|sym-axes|ikLive/)
  assert.ok((svg.match(/<path transform/g) || []).length === 12)
})
test('Mirrored paths and custom brush anchors reflect without losing motif editability', () => {
  const u = apply(
    d,
    action('patternBrush', {
      id: 'strand',
      key: 'flat_ery',
      x: 60,
      y: 40,
      w: 280,
      h: 240,
      offset: 23,
      values: { turn: 13, scatter: 0.15, count: 5 },
      form: 'wave',
    }),
    action('brushEdit', { action: 'handles' }, ['strand']),
    action('symmetry', { angle: 0 }, ['strand']),
  )
  const [a, b] = u.things
  assert.equal(a.tangents.length, b.tangents.length)
  assert.deepEqual(
    b.points,
    a.points.map(([x, y]) => [x, 1 - y]),
  )
  assert.equal(b.offset, -23)
  assert.ok(b.flipY)
  const points = A.inspectBrush(a, {}).positions
  for (const [i, v] of A.inspectBrush(b, {}).positions.entries()) {
    const m = points[i]
    near(v.x, m.x)
    near(v.y, a.h - m.y)
    near(v.angle, -m.angle)
  }
  assert.deepEqual(E.validate(u), u)
})
test('Mirrored erasing cuts matching gaps without joining sweeps and links surviving pieces', () => {
  const settings = { spokes: 1, mirror: true }
  const line = (id, x, y, w) =>
    action('ink', {
      preset: 'fineliner',
      id,
      points: [
        [x, y],
        [x + w, y],
      ],
      width: 9,
      simplify: 0,
    })
  const source = apply(
    d,
    line('line', 500, 320, 200),
    action('symmetry', settings, ['line']),
    line('middle', 355, 320, 85),
  )
  const r = apply(
    source,
    action(
      'ink',
      {
        action: 'erase',
        points: [
          [200, 308],
          [200, 350],
        ],
        symmetry: settings,
        radius: 14,
      },
      source.things.map((v) => v.id),
    ),
  )
  assert.equal(r.things.length, 5)
  assert.deepEqual(
    r.things.find((o) => o.id === 'middle'),
    source.things.at(-1),
  )
  const copies = r.things.filter((o) => o.sequence)
  assert.equal(copies.length, 2)
  assert.notEqual(copies[0].sequence.run, copies[1].sequence.run)
  for (const o of copies) {
    const origin = r.things.find((v) => v.id === o.sequence.plan.stops[0])
    near(center(o)[0] + center(origin)[0], 800)
  }
  const wiped = apply(
    r,
    action(
      'ink',
      {
        action: 'erase',
        points: [
          [90, 320],
          [351, 320],
        ],
        symmetry: settings,
        radius: 20,
      },
      r.things.filter((o) => !o.sequence && o.id !== 'middle').map((o) => o.id),
    ),
  )
  assert.deepEqual(wiped.things, [r.things.find((o) => o.id === 'middle')])
})
test('Single, multiple and detached copies obey selection and size limits', () => {
  const q = apply(
    d,
    action('icon', { id: 'icon', key: 'flat_t' }),
    action('ink', ink),
    action('symmetry', { spokes: 3, mirror: false, linked: false }, ['icon', 'a']),
  )
  assert.equal(q.things.length, 6)
  assert.equal(q.things.filter((o) => o.sequence).length, 0)
  for (const config of [
    { spokes: 0 },
    { spokes: 33 },
    { spokes: 1, mirror: false },
    { angle: 9999 },
    { centerX: 50001 },
    { centerY: '4' },
    { unknown: 'bad' },
  ])
    assert.throws(() => draw(config))
})
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
test('The assistant can draw in symmetry and later change the number of copies', async () => {
  const api = service(E, memory(), 'https://example.test')
  const result = await api.execute('edit_figure', {
    commands: [action('ink', { ...ink, symmetry: { spokes: 5, mirror: true } })],
  })
  const { id } = result
  const group = async () => (await api.execute('inspect_sequences', { id })).sequences[0]
  const original = await group()
  assert.equal(original.steps.length, 9)
  const saved = await api.execute('edit_figure', {
    id,
    commands: [action('sequence', { action: 'edit', run: original.run, spokes: 3, mirror: false }, ['a'])],
  })
  assert.equal((await api.execute('inspect_sequences', { id: saved.id })).sequences[0].steps.length, 2)
  assert.equal((await group()).steps.length, 9)
})
