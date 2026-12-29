import { test } from 'node:test'
import assert from 'node:assert/strict'
import { engine as E, PathStudio as P } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'

const shape = (id, x, y, w, h, ink = '#319DB8') => ({
  kind: 'rect',
  id,
  x,
  y,
  w,
  h,
  color: ink,
  stroke: '#224481',
  weight: 2,
  radius: 0,
})
const source = E.validate({
  name: 'Cut',
  w: 550,
  h: 432,
  things: [
    shape('a', 100, 80, 200, 160),
    shape('b', 200, 80, 200, 160, '#A2385D'),
    shape('c', 112, 110, 24, 90),
    { kind: 'line', id: 'l', x: 20, y: 325, w: 300, h: 0, color: '#4C852B', weight: 12 },
  ],
})
const near = (x, y, t = 0.00001) => assert.ok(Math.abs(x - y) <= t, x + ' vs ' + y)
const act = (action, opt = {}, ids = ['a'], d = source) =>
  E.author.edit(d, [{ op: 'curve', ids, options: { action, ...opt } }])
const items = (r) => r.selection.map((k) => r.doc.things.find((o) => o.id === k))
const first = (r) => items(r)[0]
const area = (o) => P.inspect(o).area
test('Boolean paths, compound holes, construction data, regions and refitted sources round trip', () => {
  for (const [action, target] of [
    ['unite', 48000],
    ['subtract', 16000],
    ['intersect', 16000],
    ['exclude', 32000],
  ])
    near(area(first(act(action, {}, ['a', 'b']))), target)
  near(area(first(act('combine', { winding: 'evenodd' }, ['a', 'b']))), 32000)
  near(area(first(act('combine', { winding: 'nonzero' }, ['a', 'b']))), 48000)
  near(
    area({ ...source.things[0], kind: 'path', d: 'M0 0L1 1L0 1L1 0Z', matrix: [1, 0, 0, 1, 0, 0] }),
    16000,
  )
  const cut = act('compound', { operations: ['unite', 'subtract'] }, ['a', 'b', 'c'])
  const saved = E.validate(JSON.parse(JSON.stringify(cut.doc)))
  assert.deepEqual(cut.doc, saved)
  near(area(first(cut)), 48000 - 24 * 90)
  const revise = act('revise', { index: 1, operator: 'subtract', dx: 7 }, ['a'], saved)
  near(area(first(revise)), 107 * 160 - 24 * 90)
  const resized = structuredClone(revise.doc)
  Object.assign(resized.things[0], { rot: 90, w: 214, h: 320 })
  const released = items(act('release', {}, ['a'], resized))
  assert.equal(released.length, 3)
  near(area(released[1]), 4 * 32000)
  near(Math.abs(released[2].w), 180)
  near(Math.abs(released[2].h), 48)
  assert.ok(!released[1].construction)
  const baked = first(act('bake', {}, ['a'], saved))
  assert.equal(baked.d, first(cut).d)
  assert.ok(!baked.construction)
  const cells = items(act('divide', {}, ['a', 'b']))
  assert.equal(cells.length, 3)
  for (const o of cells) near(area(o), 16000)
  const l = P.regions(source.things.slice(0, 2).map(P.from))
  const ix = l.find((v) => v.members.length === 2).index
  near(area(first(act('build', { regions: [ix] }, ['a', 'b']))), 16000)
  assert.equal(items(act('build', { regions: [ix], discard: true, separate: true }, ['a', 'b'])).length, 2)
})
test('Geometric offsets grow and contract along the normals, clip outline holes and honor stroke caps', () => {
  const offset = first(act('contour', { amount: 10, join: 'miter' }))
  near(area(offset), 220 * 180)
  const inner = first(act('contour', { amount: -8, join: 'round' }))
  near(area(inner), 184 * 144)
  const outline = first(act('expand', { width: 10, join: 'miter' }))
  near(area(outline), 210 * 170 - 190 * 150)
  near(area(first(act('expand', { width: 10, join: 'miter', side: 'outside' }))), 220 * 180 - 200 * 160)
  near(area(first(act('expand', { width: 10, join: 'miter', side: 'inside' }))), 200 * 160 - 180 * 140)
  near(area(first(act('expand', { width: 12, cap: 'butt' }, ['l']))), 3600)
  near(area(first(act('expand', { width: 12, cap: 'square' }, ['l']))), 312 * 12)
  const width = first(act('profile', { width: 18, profile: 'uniform' }, ['l']))
  near(width.h, 18)
  near(area(width), 18 * 300, 0.5)
  const taper = first(
    act(
      'profile',
      {
        width: 18,
        profile: [
          [0, 1],
          [1, 0],
        ],
        smooth: false,
      },
      ['l'],
    ),
  )
  near(area(taper), 2700, 5)
  const rounded = first(act('corners', { radius: 15 }))
  near(area(rounded), 32000 - (4 - Math.PI) * 225, 0.3)
  near(area(first(act('corners', { radius: 15, corner: 'chamfer', nodes: [0, 1] }))), 32000 - 225)
})
test('A straight or freehand cutter splits paths and preserves total area. Open strokes retain length.', () => {
  for (const cuts of [
    [
      [0, 0],
      [270, 270],
    ],
    [
      [0, 120],
      [165, 180],
      [240, 140],
      [333, 188],
    ],
  ]) {
    const pieces = items(act('knife', { cuts }))
    assert.equal(pieces.length, 2)
    near(
      pieces.map(area).reduce((a, b) => a + b),
      32000,
      0.001,
    )
  }
  const open = items(
    act(
      'knife',
      {
        cuts: [
          [95, 200],
          [95, 400],
        ],
      },
      ['l'],
    ),
  )
  assert.equal(open.length, 2)
  near(
    open.reduce((a, b) => a + P.inspect(b).length, 0),
    300,
  )
  const rest = act(
    'join',
    {},
    open.map((o) => o.id),
    { ...source, things: open },
  )
  near(P.inspect(first(rest)).length, 300)
  assert.throws(
    () =>
      act('knife', {
        cuts: [
          [40, 0],
          [40, 200],
        ],
      }),
    /cut through/,
  )
})
test('Node edits use page coordinates on rotated originals. Split, break, join, transform and selection work after serialization.', () => {
  const rotated = structuredClone(source)
  rotated.things[0].rot = 90
  const inspect = P.inspect(rotated.things[0], { limit: 2 })
  assert.equal(inspect.nextOffset, 2)
  near(inspect.nodes[0].point[0], 120)
  near(inspect.nodes[0].point[1], 60)
  const next = first(act('node', { index: 0, dx: 22, dy: 14, handleOut: [4, 7] }, ['a'], rotated))
  const [firstNode] = P.inspect(next).nodes
  near(firstNode.point[0], 142)
  near(firstNode.point[1], 74)
  assert.deepEqual(firstNode.handleOut, [4, 7])
  const more = first(act('split', { index: 0 }))
  assert.equal(P.inspect(more).total, 5)
  near(area(more), 32000)
  const cut = first(act('break', { index: 2 }))
  assert.equal(P.inspect(cut).paths[0].closed, false)
  const translated = first(act('transformNodes', { nodes: [0, 1], dx: -20 }))
  near(area(translated), 35200)
  const aligned = P.inspect(first(act('alignNodes', { nodes: [0, 2], axis: 'y', to: 100 })))
  near(aligned.nodes[0].point[1], 100)
  near(aligned.nodes[2].point[1], 100)
  const halfway = P.inspect(first(act('distributeNodes', { nodes: [0, 1, 2], axis: 'x' })))
  near(halfway.nodes[1].point[0], 200)
  assert.equal(P.inspect(first(act('removeNodes', { nodes: [1] }))).total, 3)
})
test('Meshes, perspective and other warps retain sources. Blended outlines are new paths, keeping both originals.', async () => {
  const mesh = P.defaultMesh()
  mesh[1][0][0] = 0.2
  mesh[1][2][0] = 0.8
  const pinched = act('warp', { warp: 'mesh', mesh })
  near(area(first(pinched)), 0.8 * 32000, 0.01)
  const restored = first(act('revise', { warp: 'mesh', mesh: P.defaultMesh() }, ['a'], pinched.doc))
  near(area(restored), 32000)
  const four = [
    [
      [0, 0],
      [1, 0],
    ],
    [
      [0.25, 1],
      [0.75, 1],
    ],
  ]
  near(area(first(act('warp', { warp: 'perspective', mesh: four }))), 24000, 0.05)
  for (const warp of P.modes) {
    const r = act('warp', { warp })
    assert.ok(area(first(r)) > 0)
    assert.ok((await E.graphics().svg(r.doc)).includes('<path'))
  }
  const blend = act('blend', { steps: 3, samples: 36 }, ['a', 'b'])
  near(items(blend)[1].x, 150)
  assert.equal(blend.doc.things.length, 7)
  assert.deepEqual(blend.doc.things[0], source.things[0])
  assert.deepEqual(blend.doc.things[4], source.things[1])
})
test('MCP can inspect handles and shape builder regions, then apply a live revision without touching the parent', async () => {
  const entries = new Map()
  const api = service(
    E,
    {
      write: async (r) => entries.set(r.id, structuredClone(r)),
      read: async (k) => structuredClone(entries.get(k)),
    },
    'https://example.test',
  )
  const guide = await api.execute('editor_guide', { command: 'curve' })
  assert.deepEqual(guide.actions, P.actions)
  const src = await api.execute('import_figure', { project: source })
  const { regions } = await api.execute('inspect_curve', {
    id: src.id,
    ids: ['a', 'b'],
    regions: true,
    paths: true,
  })
  assert.equal(regions.length, 3)
  near(regions[1].area, 16000)
  assert.match(regions[1].d, /^M/)
  const r = await api.execute('edit_figure', {
    id: src.id,
    commands: [{ op: 'curve', ids: ['a', 'b'], options: { action: 'subtract', live: true } }],
  })
  const info = await api.execute('inspect_curve', { id: r.id, ids: ['a'], limit: 3 })
  assert.equal(info.curves[0].total, 4)
  assert.equal(info.curves[0].construction.parts[1].operator, 'subtract')
  near(info.curves[0].area, 16000)
  assert.equal(entries.get(src.id).doc.things.length, 4)
})
test('Invalid edits, malformed source paths and non-geometric selections are rejected', () => {
  for (const [action, values] of [
    [
      'profile',
      {
        profile: [
          [0, 1],
          [0.3, 0.5],
          [0.3, 1],
          [1, 2],
        ],
      },
    ],
    ['node', { index: 14 }],
    ['split', { index: 0, t: 9 }],
    [
      'warp',
      {
        warp: 'mesh',
        mesh: [
          [
            [0, 0],
            [1, 0],
          ],
          [[1, 1]],
        ],
      },
    ],
    [
      'warp',
      {
        warp: 'perspective',
        mesh: [
          [
            [0, 0],
            [1, 0],
          ],
          [
            [1, 1],
            [1, 1],
          ],
        ],
      },
    ],
    ['contour', { amount: -9999 }],
    ['build', { regions: [22] }],
    ['removeNodes', { nodes: [0, 1] }],
  ])
    assert.throws(() => act(action, values))
  const d = act('contour').doc
  d.things[0].construction.parts[0].d = 'M0 0" onclick="outside'
  assert.throws(() => E.validate(d))
  assert.throws(() => act('join', {}, ['a', 'b']))
  assert.throws(() => act('blend', { steps: 200, samples: 1600 }, ['a', 'b']))
})
