import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
const { Drafting: D, geometry: G } = E.author
const thing = (id, x, y, w = 100, h = 50) => ({ id, kind: 'rect', x, y, w, h, color: '#465aaa' })
const doc = {
  name: 'Axes',
  w: 1000,
  h: 750,
  printWidth: 100,
  things: [thing('a', 100, 100), thing('b', 270, 100), thing('c', 430, 100)],
}
const near = (x, y, tol = 1e-6) => assert.ok(Math.abs(x - y) < tol, x + ' ≈ ' + y)
const edit = (...commands) => E.author.edit(doc, commands).doc
const op = (op, options, ids) => ({ op, options, ...(ids ? { ids } : {}) })
test('Every grid snaps exactly to displayed intersections after rotation and offset', () => {
  for (const grid of Object.keys(D.grids))
    for (const angle of [0, 19, 90, 222]) {
      const s = D.settings({
        grid,
        angle,
        skew: 13,
        height: 240,
        spacing: 37,
        ox: 30.3,
        oy: 49.7,
        divisions: 4,
        visible: true,
        baseline: 13,
        start: -29,
      })
      const [a, b] = D.basis(s)
      for (const [x, y] of [
        [100.3, 253.4],
        [-40, 18],
        [36.2, 50],
        [2022.4, -1021.3],
      ]) {
        const q = D.gridPoint(s, x, y)
        D.gridPoint(s, ...q).forEach((v, i) => near(v, q[i]))
        const radius = Math.hypot(q[0] - x, q[1] - y)
        if (grid !== 'polar')
          for (let i = -9; i < 10; i++)
            for (let j = -9; j < 10; j++)
              assert.ok(
                radius <=
                  Math.hypot(q[0] + (a[0] * i + b[0] * j) / 4 - x, q[1] + (a[1] * i + b[1] * j) / 4 - y) +
                    1e-6,
              )
      }
      const { major, minor, baseline } = D.paths({ ...doc, drafting: s }, 5)
      assert.ok(major.length > 0 && baseline.length > 0)
      assert.doesNotMatch(major + minor + baseline, /NaN|Infinity|undefined/)
      const dense = D.paths(
        { w: 5000, h: 5000, drafting: { ...s, divisions: 16, spacing: 1, height: 1 } },
        0.1,
      )
      assert.ok(dense.major.length < 100000)
    }
  assert.deepEqual(D.gridPoint(D.defaults, 24, 17), [20, 20])
  assert.deepEqual(D.gridPoint({ ...D.defaults, grid: 'polar', ox: 100, oy: 100 }, 101, 143), [100, 140])
})
test('Asymmetric guides share exact panel bounds and artboard-local persistent settings', () => {
  const d = edit(
    op('guides', {
      rows: 3,
      cols: 2,
      gutter: 20,
      insets: [50, 40, 30, 20],
      rowGap: 5,
      x: [375, 375],
      y: [200],
      locked: true,
    }),
    op('drafting', { rulers: true, unit: 'mm', grid: 'dimetric', baseline: 21 }),
    op('artboard', { action: 'duplicate', id: 'second', name: 'Second' }),
    op('drafting', { grid: 'polar', ox: 500, oy: 375 }),
  )
  const info = D.info(d)
  assert.deepEqual(
    info.panels.map((x) => x.step),
    [460, 220],
  )
  assert.equal(info.options.grid, 'polar')
  assert.equal(D.get(d.artboards[0]).grid, 'dimetric')
  assert.deepEqual(
    info.lines.filter((x) => x.axis === 'y').map((x) => x.pos),
    [50, 270, 275, 495, 500, 720, 200],
  )
  assert.deepEqual(
    info.lines.filter((x) => x.axis === 'x').map((x) => x.pos),
    [20, 480, 500, 960, 375],
  )
  assert.deepEqual(E.validate(JSON.parse(JSON.stringify(d))), d)
  assert.equal(d.guides.locked, true)
  assert.equal(doc.guides, undefined)
  assert.equal(edit(op('drafting', { clear: true })).drafting, undefined)
  assert.equal(edit(op('guides', { x: [119] }), op('guides', { visible: false })).guides.visible, false)
})
test('Measured page geometry respects physical width and reports segment directions, angles and areas', () => {
  const m = D.measure(
    doc,
    {
      points: [[100, 100], { id: 'a', anchor: 2 }, { id: 'a', anchor: 8 }, [100, 150]],
      closed: true,
      unit: 'mm',
    },
    G,
  )
  assert.equal(m.area, 50)
  assert.equal(m.length, 30)
  assert.deepEqual(
    m.segments.map((x) => x.bearing),
    [0, 90, 180, -90],
  )
  assert.deepEqual(
    m.angles.map((x) => x.degrees),
    [90, 90, 90, 90],
  )
  near(
    D.measure(
      { ...doc, printWidth: undefined },
      {
        points: [
          [0, 0],
          [96, 0],
        ],
        unit: 'pt',
      },
      G,
    ).length,
    72,
  )
  near(D.measure(doc, { points: ['a', 'b'], unit: 'in' }, G).length, 17 / 25.4)
  assert.throws(() => D.measure(doc, { points: ['missing', 'b'] }, G))
  assert.throws(() =>
    D.measure(
      doc,
      {
        points: [
          [0, 0],
          [1, 1],
        ],
        closed: true,
      },
      G,
    ),
  )
})
test('Dynamic snapping finds equal spacing, matching sizes, guides and baselines', () => {
  const t = D.targets(doc, G, ['c'])
  const m = D.move(doc, doc.things[2], t, 8, 2, 1, true)
  assert.deepEqual([m.dx, m.dy], [10, 0])
  assert.equal(m.guides[0].gap, 70)
  const center = thing('m', 231, 100, 10)
  const hit = D.move(doc, center, t, 0, 0, 1, true)
  assert.equal(hit.guides[0].gap, 30)
  assert.equal(hit.dx, -1)
  const size = D.size(doc, thing('x', 501, 200, 70, 50), t, 6, 27, 0, 1, true, false, G)
  assert.equal(size.dx, 30)
  assert.equal(size.guides[0].gap, 100)
  const lock = D.size(doc, thing('x', 501, 200, 70, 35), t, 3, 28, 14, 1, true, true, G)
  near(lock.dx, 30)
  near(lock.dy, 15)
  const draft = edit(op('drafting', { baseline: 28, start: 71 }), op('guides', { x: [901] }))
  assert.deepEqual(D.magnet(draft, [904, 98], D.targets(draft, G), 1), [901, 99])
  const skip = D.move(
    { ...doc, drafting: { ...D.defaults, distances: false } },
    doc.things[2],
    t,
    8,
    12,
    1,
    true,
  )
  assert.equal(skip.dx, 8)
  const locked = edit(op('lock', { value: true }, ['b']), op('drafting', { locked: false }))
  assert.equal(D.targets(locked, G, ['a', 'c']).filter((t) => t.items).length, 0)
})
test('Invalid options do not degrade persisted projects or allow markup in overlays', () => {
  for (const v of [
    { spokes: 2 },
    { skew: 0 },
    { ox: NaN },
    { visible: 1 },
    { rulers: 'true' },
    { unit: 'feet' },
    { gridColor: 'red"/>' },
    { baseline: 0.1 },
    { grid: 'constructor' },
    { spacing: -2 },
    { extra: true },
    { tolerance: 100 },
  ]) {
    assert.throws(() => E.validate({ ...doc, drafting: v }))
    assert.throws(() => edit(op('drafting', v)))
  }
  for (const v of [{ insets: [1, 2, 3] }, { x: [2500] }, { cols: 12, gutter: 450 }, { rowGap: -4 }])
    assert.throws(() => edit(op('guides', v)))
})
test('MCP can configure, measure and snap a batch without persisting measurement objects', async () => {
  const entries = new Map()
  const { execute } = service(
    E,
    {
      write: async (r) => entries.set(r.id, structuredClone(r)),
      read: async (k) => structuredClone(entries.get(k)),
    },
    'https://example.test',
  )
  const guide = await execute('editor_guide', { command: 'drafting' })
  assert.equal(guide.example.options.grid, 'iso')
  const r = await execute('edit_figure', {
    commands: [
      op('add', { objects: [thing('alpha', 111, 186), thing('beta', 301, 300)] }),
      op('drafting', { rulers: true, spacing: 50, unit: 'mm' }),
      op('snap', { each: true }, ['alpha', 'beta']),
    ],
  })
  const m = await execute('inspect_figure', {
    id: r.id,
    drafting: true,
    measure: { points: ['alpha', 'beta'] },
  })
  assert.equal(m.drawingAids.options.spacing, 50)
  assert.equal(m.drawingAids.options.rulers, true)
  assert.equal(m.measurement.unit, 'mm')
  assert.deepEqual(m.measurement.points, [
    [150, 225],
    [350, 325],
  ])
  assert.equal(m.count, 2)
  assert.equal(m.objects.length, 2)
  assert.throws(() => edit(op('snap', { method: 'invalid' }, ['a'])))
})

test('Dimension artwork uses print units once, can be labelled and grouped in one command', () => {
  const marked = edit(op('dimension', { points: ['a', 'b'], unit: 'mm', offset: 20, precision: 3 }))
  const added = marked.things.slice(3)
  assert.equal(added.filter((o) => o.kind === 'text')[0].text, '17 mm')
  assert.equal(added.length, 6)
  assert.equal(new Set(added.map((o) => o.group)).size, 1)
  assert.equal(added[0].y, 105)
  assert.equal(E.validate(JSON.parse(JSON.stringify(marked))).things.length, 9)
  const poly = edit(
    op('dimension', {
      points: [
        [100, 100],
        [200, 100],
        [200, 150],
        [100, 150],
      ],
      closed: true,
      unit: 'mm',
    }),
  )
  assert.equal(poly.things.at(-1).text, '50 mm²')
  assert.throws(() => edit(op('dimension', { points: ['a', 'a'] })))
  assert.throws(() => edit(op('dimension', { points: ['a', 'b'], color: 'blue' })))
})
