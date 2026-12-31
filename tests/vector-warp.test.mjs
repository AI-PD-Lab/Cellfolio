import test from 'node:test'
import assert from 'node:assert/strict'
import { service } from '../server/api.mjs'
import { engine as E, PathStudio as P } from '../scripts/common.mjs'
const W = P.warpTools,
  A = E.author
const shape = (id, x, color, y = 100, w = 90, h = 120) => ({
  id,
  x,
  y,
  w,
  h,
  kind: 'rect',
  color,
  radius: 0,
})
const blank = {
  w: 540,
  h: 396,
  name: 'Shared warp',
  things: [shape('a', 100, '#346582'), shape('b', 190, '#b2552c'), shape('c', 280, '#32a696')],
}
const page = E.validate(blank)
const apply = (doc, action, options = {}, ids = page.things.map((o) => o.id)) =>
  A.edit(doc, [{ op: 'curve', ids, options: { action, ...options } }]).doc
const bend = apply(page, 'warp', { amount: 0.33, warp: 'bend', together: true })

const near = (x, y, tol = 1e-5) =>
  assert.ok(Number.isFinite(x) && Math.abs(x - y) <= tol, x + ' instead of ' + y)
const point = (p, q, tol) => p.forEach((v, i) => near(v, q[i], tol))
const positions = (o) => [o.x, o.y, o.w, o.h]
test('Each colored layer bends inside the same frame and keeps its ID, order and appearance', async () => {
  assert.equal(W.same(bend.things), true)
  const flat = apply(bend, 'revise', { amount: 0 })
  const restored = apply(bend, 'release')
  for (const [i, o] of bend.things.entries()) {
    assert.equal(o.id, page.things[i].id)
    assert.equal(o.color, page.things[i].color)
    const raw = page.things[i]
    point(W.recover(o).values, [270, 0, 0, 120, 100, 100])
    point(positions(flat.things[i]), positions(raw))
    point(positions(restored.things[i]), positions(raw))
    assert.equal(restored.things[i].id, o.id)
    assert.equal(restored.things[i].construction, undefined)
    assert.equal(restored.things[i].color, o.color)
  }
  near(bend.things[1].y, 60.4)
  near(bend.things[0].y, 64.8)
  near(bend.things[2].y, 64.8)
  const separate = apply(page, 'warp', { warp: 'bend', amount: 0.33 })
  near(separate.things[0].y, 60.4)
  assert.equal(W.same(separate.things), false)
  const svg = await E.graphics().svg(bend)
  for (const o of page.things) assert.ok(svg.includes(o.color))
  assert.deepEqual(E.validate(JSON.parse(JSON.stringify(bend))), bend)
})
test('Transforming a joint warp preserves a common origin, scale and orientation for later edits', () => {
  const rotate = (o, k, a) => {
    const x = (o.x + o.w / 2 - 235) * k,
      y = (o.y + o.h / 2 - 160) * k,
      r = (a * Math.PI) / 180
    return {
      ...o,
      x: 260 + x * Math.cos(r) - y * Math.sin(r) - (o.w * k) / 2,
      y: 208 + x * Math.sin(r) + y * Math.cos(r) - (o.h * k) / 2,
      w: o.w * k,
      h: o.h * k,
      rot: a,
    }
  }
  const doc = E.validate({ ...bend, things: bend.things.map((o) => rotate(o, 1.3, 36)) })
  const updated = apply(doc, 'revise', { amount: 0.1, warp: 'rise' })
  const changing = apply(page, 'warp', { amount: 0.1, warp: 'rise', together: true })
  const released = apply(updated, 'release')
  for (const [i, item] of updated.things.entries()) {
    point(W.recover(item).values, W.recover(doc.things[i]).values)
    for (const [value, expected] of [
      [item, changing.things[i]],
      [released.things[i], page.things[i]],
    ]) {
      const actual = P.from(value).bounds,
        goal = P.from(rotate(expected, 1.3, 36)).bounds
      point([actual.x, actual.y, actual.width, actual.height], [goal.x, goal.y, goal.width, goal.height])
    }
  }
  assert.equal(W.same(updated.things), true)
  updated.things[1].x += 5
  assert.equal(W.same(updated.things), false)
})
test('Curved envelope stays on all four cubic edges. Corners carry tangent handles and leave opposite edges intact', () => {
  const frame = P.defaultMesh(4)
  const moved = W.setPoint('envelope', frame, 0, 0, [0.1, -0.1])
  point(moved[0][1], [1 / 3 + 0.1, -0.1])
  point(moved[1][0], [0.1, 1 / 3 - 0.1])
  point(moved[2][0], frame[2][0])
  point(moved[1][1], frame[1][1])
  const m = P.defaultMesh(4)
  m[0][1][1] = -0.4
  m[0][2][1] = -0.4
  const map = P.mapped({ warp: 'envelope', mesh: m })
  point(map(0.5, 0), [0.5, -0.3])
  point(map(0.5, 0.5), [0.5, 0.35])
  point(map(0.5, 1), [0.5, 1])
  point(map(0, 0.3), [0, 0.3])
  point(map(1, 0.7), [1, 0.7])
  assert.equal(W.handles('envelope', m).length, 12)
  assert.equal(W.lines('envelope', m, map).length, 10)
  const warped = apply(page, 'warp', { warp: 'envelope', together: true, mesh: m })
  near(warped.things[1].y, 64, 0.1)
})
test('Preset refinement samples the current distortion. Increasing grid density preserves the moved junctions and flat outer edges', () => {
  const x = apply(bend, 'revise', { gridSize: [3, 3] })
  const edited = apply(x, 'revise', { handles: [{ row: 1, column: 1, dy: 0.16 }] })
  const more = apply(edited, 'revise', { gridSize: [7, 5] })
  const c = more.things[0].construction.settings
  assert.equal(c.warp, 'smoothMesh')
  assert.equal(c.mesh.length, 7)
  point(c.mesh[3][2], [0.5, 0.33])
  const shifted = apply(more, 'revise', { handles: [{ row: 3, column: 2, dx: 0.15, move: 'column' }] })
  const g = shifted.things[0].construction.settings.mesh
  for (const row of g) near(row[2][0], 0.65)
  const first = P.mapped(c)
  for (const t of [0, 0.001, 0.1, 0.3, 0.5, 0.75, 1]) {
    point(first(0, t), [0, t])
    point(first(1, t), [1, t])
  }
  const a = first(0.5 - 0.0001, 0.34),
    b = first(0.5 + 0.0001, 0.34)
  near(a[1], b[1])
  const clean = apply(more, 'revise', { handles: [{ row: 3, column: 2, reset: true }] })
  point(clean.things[0].construction.settings.mesh[3][2], [0.5, 0.5])
})
test('Each grid starts undeformed and all presets work on a single horizontal line or one layer of a set', () => {
  const line = E.validate({
    ...blank,
    things: [{ kind: 'line', id: 'a', x: 120, y: 205, w: 254, h: 0, color: '#15465c', weight: 4 }],
  })
  for (const warp of P.modes) {
    const map = P.mapped({ warp })
    if (W.grid(warp)) point(map(0.247, 0.573), [0.247, 0.573])
    if (!W.grid(warp)) point(P.mapped({ warp, amount: 0 })(0.247, 0.573), [0.247, 0.573])
    const selected = apply(line, 'warp', { warp }, ['a'])
    assert.ok(P.inspect(selected.things[0]).length > 140, warp)
    if (warp === 'bend') assert.ok(selected.things[0].h >= 20)
    const only = apply(bend, 'revise', { warp }, ['b'])
    assert.deepEqual(only.things[0], bend.things[0])
    point(W.recover(only.things[1]).values, [270, 0, 0, 120, 100, 100])
  }
})
test('MCP can inspect a common frame, add mesh controls and preserve the saved parent', async () => {
  const records = new Map()
  const run = service(
    E,
    {
      write(r) {
        records.set(r.id, structuredClone(r))
      },
      read(k) {
        return structuredClone(records.get(k))
      },
    },
    'cellfolio://studio',
  ).execute
  const ids = ['a', 'b', 'c']
  const { id } = await run('import_figure', { project: bend })
  const cmd = {
    op: 'curve',
    ids,
    options: {
      action: 'revise',
      gridSize: [5, 5],
      handles: [{ row: 2, column: 2, dx: 0.03, move: 'row' }],
    },
  }
  const saved = await run('edit_figure', { id, commands: [cmd] })
  const { curves } = await run('inspect_curve', { id: saved.id, ids, limit: 2 })
  assert.equal(curves.length, 3)
  for (const o of curves) {
    point(o.construction.frameOnPage, [270, 0, 0, 120, 100, 100])
    near(o.construction.settings.mesh[2][2][0], 0.53)
    assert.equal(o.construction.settings.warp, 'smoothMesh')
  }
  assert.equal(records.get(id).doc.things[0].construction.settings.warp, 'bend')
  const guide = await run('editor_guide', { command: 'curve' })
  assert.match(guide.warp, /gridSize/)
})
test('Malformed or unbounded warp frames, grids and control edits never overwrite the selected artwork', () => {
  const copy = JSON.stringify(bend)
  for (const f of [[0, 0, 0, 0, 0, 0], [1, 1, 1, 1, 2, 2], [Infinity, 0, 0, 1, 0, 0], [1]]) {
    const d = structuredClone(bend)
    d.things[0].construction.space = f
    assert.throws(() => E.validate(d))
  }
  for (const a of [
    { gridSize: [2, 0] },
    { gridSize: [10, 4] },
    { warp: 'quad', mesh: P.defaultMesh(4) },
    { warp: 'envelope', mesh: P.defaultMesh(5) },
    { warp: 'envelope', handles: [{ row: 1, column: 1, x: 0.4 }] },
    { warp: 'smoothMesh', handles: [{ row: 0, column: 1, dx: 0.4, x: 0.4 }] },
    { warp: 'mesh', handles: [{ row: 1, column: 1, dy: Infinity }] },
    { warp: 'mesh', handles: [{ row: 1, column: 1, x: 13 }] },
    { together: 'true' },
  ])
    assert.throws(() => apply(bend, 'revise', a))
  assert.equal(JSON.stringify(bend), copy)
})
