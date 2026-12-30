import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'

const A = E.author,
  G = A.geometry,
  P = A.PlaneStudio,
  D = A.Drafting
const base = {
  name: 'Assay',
  w: 900,
  h: 680,
  things: [
    { id: 'base', kind: 'rect', x: 200, y: 230, w: 200, h: 130, rot: 15, color: '#58B69D', radius: 8 },
    { id: 'view', kind: 'ellipse', x: 480, y: 240, w: 90, h: 70, rot: -45, color: '#3783ce' },
    { id: 'label', kind: 'text', x: 235, y: 308, w: 98, h: 28, text: 'Plane 3', fs: 20, color: '#232941' },
  ],
}
const near = (x, y, e = 0.0001) => assert.ok(Math.abs(x - y) < e, x + ' != ' + y)
const point = (x, y, e) => x.forEach((v, i) => near(v, y[i], e))
const edit = (doc, options = {}, ids = base.things.map((o) => o.id)) =>
  A.edit(doc, [{ op: 'plane', options, ids }]).doc
const draw = (values = {}, extra = {}) => edit(base, { values, ...extra })
const center = (o) => [o.x + o.w / 2, o.y + o.h / 2]

test('Fitting and unprojecting a joint layout restores the original with no accumulated rotation', () => {
  for (const system of Object.keys(P.systems))
    for (const face of Object.keys(P.faces)) {
      const values = {
        system,
        face,
        scale: 92,
        turn: -29,
        spin: 11,
        mirrorX: true,
        depth: 15,
        left: 53,
        right: 19,
      }
      const doc = draw(values),
        again = edit(doc, { values })
      const restored = edit(again, { action: 'flat' })
      for (const [i, o] of doc.things.entries()) {
        const v = again.things[i],
          old = base.things[i],
          flat = restored.things[i]
        point(center(v), center(o))
        point([flat.x, flat.y, flat.rot, flat.w, flat.h], [old.x, old.y, old.rot || 0, old.w, old.h])
        assert.equal(flat.plane, undefined)
        assert.equal(o.plane.depth, i === 2 ? 0 : 15)
        const corners = P.corners(o),
          b = G.bounds(o)
        for (const [x, y] of corners)
          assert.ok(x >= b.x - 1e-5 && x <= b.x + b.w + 1e-5 && y >= b.y - 1e-5 && y <= b.y + b.h + 1e-5)
      }
    }
})
test('Dragging planar handles scales in object space and fixes the opposite corner', () => {
  for (const face of Object.keys(P.faces)) {
    const o = draw({ face, system: 'cabinet', turn: -11, spin: 25, mirrorY: true }).things[0]
    o.rot = 43
    const p = P.corners(o, false),
      drag = P.centerOffset(o, [16, 3])
    const v = { ...o, ...G.resizedBox(o, 3, ...drag, false) }
    near(v.w, o.w + 16)
    near(v.h, o.h + 3)
    const q = P.corners(v, false)
    point(q[0], p[0])
    point(q[2], [p[2][0] + drag[0], p[2][1] + drag[1]])
    point(P.centerOffset(o, drag, true), [16, 3])
  }
})
test('Lattice intersections, projected drawing and snapping match at every orientation', () => {
  const d = edit(
    base,
    {
      action: 'grid',
      values: { system: 'custom', face: 'top', left: 23, right: 38, spin: 14, scale: 90 },
      spacing: 30,
      draw: true,
    },
    [],
  )
  const [u, v] = D.basis(d.drafting),
    x = u[0] * 2 + v[0] * 3,
    y = u[1] * 2 + v[1] * 3
  point(D.gridPoint(d.drafting, x + 1, y - 2), [x, y])
  const [a, b, c, e] = P.frame(d, [0, 0], [x, y])
  const o = P.place(d, [{ kind: 'rect', x: a, y: b, w: c - a, h: e - b }])[0]
  near(o.w, 60)
  near(o.h, 90)
  point(P.corners(o)[0], [0, 0])
  point(P.corners(o)[2], [x, y])
  const snap = D.size(d, o, [], 3, -1, 2, 1, true, false, G)
  point([snap.dx, snap.dy], [0, 0])
  assert.ok(D.paths(d, 1).major)
  const stopped = edit(d, { action: 'stop' }, [])
  assert.equal(P.drawing(stopped), null)
  assert.ok(stopped.drafting.gridSnap)
})
test('Stack centers advance by the requested depth, and in-plane nudges preserve edge lengths', () => {
  const d = draw({ face: 'top' }, { action: 'stack', gap: 41 })
  const [a, b, c] = d.things.map(center)
  near(a[0], b[0])
  near(a[1] - b[1], 41)
  near(b[1] - c[1], 41)
  const moved = edit(d, { action: 'shift', dx: 20, dy: 10, dz: 5 }, ['base'])
  point(center(moved.things[0]), [a[0] + Math.sqrt(3) * 15, a[1]])
  point(center(moved.things[1]), b)
})
test('Visible walls and front faces export together, and baking paths keeps the projected outline', async () => {
  const d = draw({ depth: 17, face: 'left', light: 55 })
  const svg = await E.graphics().svg(d)
  assert.equal(svg.split('data-plane-walls=').length - 1, 2)
  assert.match(svg, /matrix\(/)
  const p = A.PathStudio
  const o = d.things[0]
  const shape = p.from(o)
  const flat = p.create([o], { action: 'convert' })[0]
  assert.equal(flat.plane, undefined)
  near(p.from(flat).area, shape.area, 0.1)
  const old = p.from(E.validate(base).things[0])
  near(Math.abs(shape.area / old.area), Math.sqrt(3) / 2)
  const png = await E.graphics().png(d, { width: 500 })
  assert.ok(png.bytes.length > 1200)
})
test('A true raster export paints two distinct walls and keeps the background clear', async () => {
  const p = {
    name: 'Cube',
    w: 400,
    h: 400,
    things: [{ kind: 'rect', x: 150, y: 150, w: 100, h: 100, color: '#52aa99', radius: 0, id: 'cube' }],
  }
  const d = edit(p, { values: { depth: 60, light: 0, contrast: 75 } }, ['cube'])
  const { spots } = await E.graphics().png(d, {
    width: 400,
    samples: [
      [200, 200],
      [156, 255],
      [244, 255],
      [189, 329],
      [205, 100],
    ],
  })
  const [face, left, right, below, above] = spots.map((v) => v.color)
  assert.equal(face, '#52aa99')
  assert.notEqual(left, right)
  for (const color of [left, right]) assert.ok(!['#ffffff', face].includes(color))
  assert.equal(below, '#ffffff')
  assert.equal(above, '#ffffff')
})
test('Open curves, links, unsupported settings and grid state have predictable behavior', () => {
  const d = draw({ face: 'left', depth: 10 })
  const o = d.things[0],
    p = P.corners(o)
  const l = {
    id: 'link',
    kind: 'arrow',
    x: 0,
    y: 0,
    w: 1,
    h: 1,
    from: 'base',
    to: 'view',
    rot: 0,
    route: { mode: 'straight', startAnchor: 'point', startPoint: [1, 0], startPad: 0 },
  }
  G.connect([...d.things, l])
  point([l.x + (l.rx ? l.w : 0), l.y + (l.ry ? l.h : 0)], p[1])
  for (const values of [
    { system: 'other' },
    { face: 'back' },
    { spin: NaN },
    { left: 1, right: 1 },
    { lengthZ: 0 },
    { mirrorY: 1 },
    { side: 'red' },
    { depth: -1 },
    { sourceAngle: 33 },
  ])
    assert.throws(() => draw(values))
  assert.throws(() => E.validate({ ...base, things: [{ ...l, plane: o.plane }] }))
  assert.throws(() => edit(d, { action: 'stack' }, ['view']))
  assert.throws(() => edit(d, { action: 'grid', values: [] }, []))
})
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
test('The guide, projection, drawing-plane insertion and inspection are available through MCP', async () => {
  const api = service(E, memory(), 'http://127.0.0.1:4173')
  const g = await api.execute('editor_guide', { command: 'plane' })
  assert.equal(g.faces.top, 'Top')
  const created = await api.execute('import_figure', { project: base })
  const v = await api.execute('edit_figure', {
    id: created.id,
    commands: [
      { ...g.example, ids: ['base'] },
      {
        op: 'add',
        options: {
          objects: [{ id: 'sample1', kind: 'ellipse', x: 230, y: 130, w: 44, h: 44, color: '#cd7033' }],
        },
      },
    ],
  })
  const check = await api.execute('inspect_figure', { id: v.id, drafting: true })
  assert.equal(check.drawingAids.options.grid, 'plane')
  assert.equal(check.objects[0].plane.values.depth, 12)
  assert.equal(check.objects.at(-1).plane.values.face, 'top')
  assert.deepEqual(check.objects.at(-1).plane.depth, [0, 12])
})
