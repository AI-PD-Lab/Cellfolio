import test from 'node:test'
import assert from 'node:assert/strict'
import { service } from '../server/api.mjs'
import { engine as E } from '../scripts/common.mjs'
const A = E.author,
  M = A.Sequences
const rect = (id, x, y, color, kind = 'rect', w = 48, h = 48) => ({
  id,
  x,
  y,
  w,
  h,
  kind,
  color,
  rot: 0,
  opacity: 1,
  radius: 5,
})
const d = E.validate({
  name: 'Blends',
  w: 940,
  h: 590,
  things: [
    rect('a', 56, 50, '#5566aa'),
    rect('b', 473, 94, '#e38238', 'ellipse', 64, 92),
    rect('c', 770, 269, '#189977', 'rect', 100, 53),
    { ...rect('guide', 84, 340, '#111122', 'line', 570, 64), weight: 3, bend: -0.35 },
  ],
})
const seq = (ids, options = {}) => ({ op: 'sequence', ids, options })
const edit = (doc, ...commands) => A.edit(doc, commands).doc
const make = (options = {}, ids = ['a', 'b']) => edit(d, seq(ids, options))
const steps = (p) => p.things.filter((o) => o.sequence)
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
const mid = (o) => [o.x + o.w / 2, o.y + o.h / 2]
const near = (x, y, n = 1e-4) => assert.ok(Math.abs(x - y) < n, x + ' vs ' + y)
const style = (id, color) => ({ op: 'style', ids: [id], options: { values: { color } } })
const move = (id, dx, dy) => ({ op: 'move', ids: [id], options: { dx, dy } })
const seq0 = (doc, options) => edit(doc, seq([steps(doc)[0].id], options))
test('Closed and open shapes, order, local steps, color spaces and rotations', () => {
  const t = make({ mode: 'blend', stages: [{ steps: 1 }, { steps: 3, turns: 1 }], space: 'rgb' }, [
    'c',
    'a',
    'b',
  ])
  const layers = steps(t)
  assert.deepEqual(layers[0].sequence.plan.stops, ['c', 'a', 'b'])
  assert.deepEqual(
    layers.map((o) => o.sequence.stage),
    [0, 1, 1, 1],
  )
  assert.equal(layers[0].color.toLowerCase(), '#378091')
  assert.ok(layers.every((o) => o.kind === 'path' && o.d.length > 100 && !o.d.includes('NaN')))
  const open = edit(
    { ...d, things: [...d.things, { ...d.things[3], id: 'g2', y: 450, bend: 0.1 }] },
    seq(['guide', 'g2'], { steps: 4 }),
  )
  assert.ok(steps(open).every((o) => o.noFill && o.stroke))
  assert.notEqual(M.paint('#aa2299', '#ee3322', 0.5, 'short'), M.paint('#aa2299', '#ee3322', 0.5, 'long'))
  assert.equal(M.paint('#000000', '#ffffff', 0.5, 'rgb'), '#808080')
})
test('Stage links survive serialization, keep IDs and react to original and guide edits', async () => {
  const t = make({ guide: 'guide', steps: 4, follow: true, phase: 13 })
  assert.deepEqual(E.validate(JSON.parse(JSON.stringify(t))), t)
  const c = edit(t, style('a', '#771199'), move('b', 50, -30))
  assert.deepEqual(
    steps(t).map((o) => o.id),
    steps(c).map((o) => o.id),
  )
  assert.notEqual(steps(t)[0].color, steps(c)[0].color)
  assert.notEqual(steps(t)[0].d, steps(c)[0].d)
  const p = structuredClone(c)
  p.things.find((o) => o.id === 'guide').bend = 0.11
  const result = M.sync(M.capture(c), p)
  assert.equal(result.changed, 4)
  assert.notEqual(steps(c)[0].d, steps(p)[0].d)
  const svg = await E.graphics().svg(p)
  assert.ok(svg.includes(steps(p)[0].d.slice(0, 30)))
})
test('Even spacing along an ellipse, line increments, staggered grids, spiral size and opacity', () => {
  const t = make({ mode: 'path', count: 6, guide: 'guide' }, ['a'])
  assert.equal(steps(t).length, 5)
  const end = mid(steps(t).at(-1))
  near(end[0], mid(d.things[0])[0] + 570)
  near(end[1], mid(d.things[0])[1] + 64)
  const g = make({ mode: 'path', guide: 'b', spacing: 31 }, ['a'])
  assert.ok(steps(g).length >= 6 && steps(g).length <= 8)
  const points = steps(g).map(mid)
  assert.ok(points.every((p) => Math.hypot(p[0] - 80, p[1] - 74) > 15))
  const line = make({ mode: 'line', count: 4, dx: 15, dy: -5 }, ['a'])
  assert.deepEqual(steps(line).map(mid), [
    [95, 69],
    [110, 64],
    [125, 59],
  ])
  const grid = make({ mode: 'grid', count: 6, columns: 3, dx: 50, dy: 80, stagger: 40 }, ['a'])
  assert.deepEqual(steps(grid).map(mid), [
    [130, 74],
    [180, 74],
    [100, 154],
    [150, 154],
    [200, 154],
  ])
  const spiral = make({ mode: 'spiral', count: 20, sweep: 720, scale: 35, fade: 40, twist: 30 }, ['a'])
  const last = steps(spiral).at(-1)
  near(last.w, 48 * 0.35)
  near(last.opacity, 0.4)
  near(last.rot, 30)
})
test('Linked ring updates an adjustable cell and retains existing direct edits as independent artwork', () => {
  const art = edit(
    d,
    { op: 'illustration', options: { preset: 'bio_animal', id: 'cell', w: 50, h: 50, x: 300, y: 200 } },
    seq(['cell'], { mode: 'ring', count: 8, radius: 180, follow: true, endColor: '#659922' }),
  )
  const layers = steps(art)
  assert.equal(layers.length, 7)
  assert.deepEqual(layers.at(-1).illustration.colors.body.toLowerCase(), '#659922')
  const one = layers[1],
    two = layers[3]
  const t = edit(
    art,
    move(one.id, 12, 35),
    { op: 'delete', ids: [two.id] },
    { op: 'illustration', ids: ['cell'], options: { action: 'update', values: { size: 29 } } },
  )
  assert.equal(steps(t).length, 5)
  assert.ok(steps(t).every((o) => o.illustration.values.size === 29))
  const single = t.things.find((o) => o.id === one.id)
  assert.equal(single.sequence, undefined)
  assert.equal(single.x, one.x + 12)
  assert.equal(single.illustration.values.size, one.illustration.values.size)
  const refresh = seq0(t, { action: 'refresh' })
  assert.equal(steps(refresh).length, 7)
})
test('Deterministic field placement fits a closed region and avoids overlaps', () => {
  const rim = rect('rim', 234, 160, '#274939', 'ellipse', 540, 400)
  const g = { ...d, things: [...d.things, rim] }
  const place = (seed) =>
    edit(g, seq(['a'], { mode: 'field', guide: 'rim', count: 16, avoid: true, gap: 3, seed }))
  const t = place(47),
    points = steps(t).map(mid)
  assert.deepEqual(points, steps(place(47)).map(mid))
  assert.notDeepEqual(points, steps(place(22)).map(mid))
  for (const [i, [x, y]] of points.entries()) {
    assert.ok(((x - 504) / 270) ** 2 + ((y - 360) / 200) ** 2 < 1)
    for (const [a, b] of points.slice(i + 1)) assert.ok(Math.hypot(a - x, b - y) >= 48 * Math.SQRT2 + 3)
  }
  assert.throws(() => make({ mode: 'field', guide: 'b', count: 30, avoid: true }, ['a']), /Could place/)
  assert.throws(() => make({ mode: 'field', guide: 'guide', count: 4 }, ['a']), /closed/)
})
test('Duplicate the whole sequence, copy a subset, delete originals, detach or expand', () => {
  const t = make({ steps: 4, guide: 'guide' })
  const first = steps(t)[0]
  const subset = edit(t, { op: 'duplicate', ids: [first.id], options: { count: 1 } })
  assert.equal(subset.things.at(-1).sequence, undefined)
  const copy = edit(t, {
    op: 'duplicate',
    ids: t.things.map((o) => o.id),
    options: { count: 1, dx: 12, dy: 21 },
  })
  const plans = M.plans(copy.things)
  assert.equal(plans.length, 2)
  assert.notEqual(plans[0].run, plans[1].run)
  assert.notEqual(plans[0].plan.guide, plans[1].plan.guide)
  assert.equal(
    plans[1].plan.stops.some((id) => ['a', 'b'].includes(id)),
    false,
  )
  const gone = edit(t, { op: 'delete', ids: ['a'] })
  assert.equal(steps(gone).length, 0)
  assert.equal(gone.things.length, t.things.length - 1)
  const part = seq0(t, { action: 'detach' })
  assert.equal(steps(part).length, 3)
  assert.equal(steps(seq0(part, { action: 'expand' })).length, 0)
  const copyPage = edit(t, { op: 'artboard', options: { action: 'duplicate', id: 'copy' } })
  const plan = M.plans(copyPage.things)[0]
  assert.ok(
    steps(copyPage).length === 4 && plan.plan.stops.every((id) => copyPage.things.some((o) => o.id === id)),
  )
})
test('Existing runs can switch modes without retaining stage overrides or a guide', () => {
  const t = make({ stages: [{ steps: 2 }, { guide: 'guide', steps: 3 }] }, ['a', 'b', 'c'])
  const next = seq0(t, { action: 'replace', mode: 'line', stops: ['b'], count: 9, dy: 0 })
  const plan = M.plans(next.things)[0]
  assert.equal(plan.plan.stages, undefined)
  assert.equal(plan.plan.guide, undefined)
  assert.equal(steps(next).length, 8)
  const more = seq0(next, { action: 'edit', count: 5 })
  assert.equal(steps(more).length, 4)
  assert.equal(steps(more)[0].id, steps(next)[0].id)
  const sources = A.edit(more, [seq([steps(more)[0].id], { action: 'sources' })]).selection
  assert.deepEqual(sources, ['b'])
})
test('Invalid geometry, recursive plans, malformed style inputs and excessive budgets are rejected', () => {
  for (const a of [
    { steps: 0 },
    { space: 'constructor' },
    { guide: 'a' },
    { steps: 3.4 },
    { follow: 'yes' },
    { samples: 3 },
    { samples: 320, steps: 300 },
    { spacing: -2 },
    { start: 70, end: 30 },
    { stages: [{ steps: 4 }, { steps: 6 }] },
    { mode: 'blend', stops: ['a', 'a'] },
  ])
    assert.throws(() => make(a))
  assert.throws(() => make({ mode: 'blend' }, ['a', 'guide']), /open/)
  const p = make(),
    s = steps(p)
  assert.throws(() => edit(p, seq([s[0].id], { mode: 'line' })))
  const q = structuredClone(p)
  steps(q)[1].sequence.slot = 1
  assert.throws(() => E.validate(q), /distinct/)
  const loop = structuredClone(p)
  for (const o of steps(loop)) o.sequence.plan.stops[0] = s[0].id
  assert.throws(() => E.validate(loop), /inputs/)
})
test('MCP edits use named stops, discoverable settings and active-board inspection', async () => {
  const api = service(E, memory(), 'http://127.0.0.1:4173')
  const g = await api.execute('editor_guide', { command: 'sequence' })
  assert.ok(JSON.stringify(g).includes('spiral'))
  const first = await api.execute('import_figure', { project: d })
  const result = await api.execute('edit_figure', {
    id: first.id,
    commands: [seq(['a', 'b'], { mode: 'blend', steps: 4, guide: 'guide' })],
  })
  const q = await api.execute('inspect_sequences', { id: result.id, object: 'a' })
  const [r] = q.sequences
  assert.equal(r.steps.length, 4)
  const updated = await api.execute('edit_figure', {
    id: result.id,
    commands: [seq([], { action: 'edit', run: r.run, steps: 7 })],
  })
  const v = await api.execute('inspect_sequences', { id: updated.id, object: 'guide' })
  assert.equal(v.sequences[0].steps.length, 7)
  assert.equal(v.sequences[0].steps[0].id, r.steps[0].id)
})
