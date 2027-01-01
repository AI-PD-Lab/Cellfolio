import assert from 'node:assert/strict'
import test from 'node:test'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
import { componentCif } from './component-fixture.mjs'
import { makeVolume } from './volume-fixture.mjs'
import { asFile, cxFixture } from './session-fixtures.mjs'

const A = E.author,
  P = A.ProteinArt,
  G = P.maps,
  D = P.mapDrawing
const data = P.parse(componentCif()),
  grid = await G.open(makeVolume()),
  drawing = P.sketch(data, undefined, [1], grid)
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, 'Expected ' + b + ', saw ' + a)
const synthetic = {
  format: 'mmCIF',
  model: 1,
  chains: [
    {
      key: 'T',
      points: [
        [-4, -3, -5],
        [4, 3, 5],
      ],
      breaks: [],
    },
  ],
}
const paper = { name: 'Grid', w: 540, h: 440, things: [] }
const layer = (drawing, values = {}) => A.edit(paper, [{ op: 'protein', options: { drawing, values } }]).doc
const api = () => {
  const records = new Map()
  const a = service(
    E,
    {
      write: async (r) => records.set(r.id, structuredClone(r)),
      read: async (k) => structuredClone(records.get(k)),
    },
    'http://127.0.0.1:4173',
  )
  return { run: a.execute, records }
}
test('Display samples preserve logical XYZ, signed values, starts and calibration across axis and endian conventions', async () => {
  const shape = [8, 7, 9],
    spacing = [1, 2.5, 3],
    start = [-4, -3, 2]
  const field = (i, j, k) => i + j * 8 + k * 56 - 250
  const spec = { shape, spacing, start, origin: [0, 0, 0], field }
  for (const order of ['XYZ', 'XZY', 'YXZ', 'YZX', 'ZXY', 'ZYX'])
    for (const le of [true, false]) {
      const m = await G.open(makeVolume({ ...spec, order, le, mode: 1 }))
      assert.deepEqual(m.size, shape)
      assert.deepEqual(m.info.start, start)
      assert.deepEqual(m.info.spacing, spacing)
      assert.equal(m.info.low, -250)
      assert.equal(m.info.high, 253)
      const d = P.sketch(synthetic, null, [], m)
      const a = d.density
      assert.equal(a.placement, 'start')
      assert.deepEqual(
        [...G.decode(a)],
        Array.from({ length: 504 }, (_, i) => Math.round((i / 503) * 255)),
      )
      for (let i = 0; i < 3; i++) {
        near(a.center[i], 204.6 * spacing[i] * (start[i] + (shape[i] - 1) / 2))
        near(a.basis[i][i], 204.6 * spacing[i])
      }
    }
})
test('Origin and grid starts are alternatives. A scene camera translates points once and never translates the basis', async () => {
  const shape = [8, 7, 9],
    origin = [-2, -3, -4],
    spacing = [1, 2, 1],
    start = [2, 2, 3]
  const m = await G.open(makeVolume({ shape, origin, start, spacing }))
  assert.ok(m.info.conflict)
  const a = G.attach(
    m,
    { format: 'PSE', lens: [0, -1, 0, 5, 1, 0, 0, -1, 0, 0, 1, 4] },
    [[0], [0], [1]],
    10,
  )
  assert.equal(a.placement, 'origin')
  assert.deepEqual(a.center, [20, 5, 30])
  assert.deepEqual(a.basis, [
    [0, 10, 0],
    [-20, 0, 0],
    [0, 0, 10],
  ])
  const starts = G.attach({ ...m, placement: 'start' }, synthetic, [[0], [0], [0]], 10)
  assert.deepEqual(starts.center, [55, 100, 70])
  const manual = G.attach({ ...m, placement: 'center' })
  assert.deepEqual(manual.center, [0, 0, 0])
  near(manual.basis[1][1] * 6, 2350)
  const library = P.sketch(P.bundled('1UBQ'), undefined, [], m)
  assert.equal(library.density.placement, 'center')
  assert.throws(() => G.attach({ ...m, placement: 'origin' }), /coordinates/)
  const oblique = await G.open(makeVolume({ angles: [90, 80, 90] }))
  assert.equal(G.resolve(data, oblique), 'center')
  assert.throws(() => G.resolve(data, { ...oblique, placement: 'origin' }))
})
test('Volume selection and sample steps refer to the first retained voxel and the original spacing', async () => {
  const m = makeVolume({
    shape: [100, 56, 52],
    origin: [-20, -18, -17],
    frames: 2,
    field: (x, y, z, t) => x + 5 * y - z + 500 * t,
  })
  const grid = await G.open(m, { frame: 2, limit: 18 })
  assert.equal(grid.info.frames, 2)
  assert.equal(grid.info.frame, 2)
  assert.deepEqual(grid.stride, [6, 4, 3])
  const d = G.attach(grid, synthetic, [[0], [0], [0]], 1)
  const p = grid.first
  near(grid.info.low, p[0] + 5 * p[1] - p[2] + 500 - (grid.size[2] - 1) * grid.stride[2])
  for (let i = 0; i < 3; i++) {
    near(d.center[i], grid.origin[i] + p[i] + (grid.stride[i] * (grid.size[i] - 1)) / 2)
    near(d.basis[i][i], grid.stride[i])
  }
  assert.equal(
    grid.info.histogram.reduce((a, b) => a + b),
    grid.size.reduce((a, b) => a * b),
  )
  assert.ok(grid.size.every((n) => n <= 18))
  await assert.rejects(G.open(m, { frame: 3 }), /volume from/)
  await assert.rejects(G.open(m, { limit: 65 }), /resolution/)
  await assert.rejects(G.open(m, { limit: 1 }), /resolution/)
})
test('Projected wire, contour stack, slice and surface preserve named paths and editable settings through validation and reprojection', async () => {
  for (const mode of Object.keys(D.modes)) {
    const values = {
      pitch: 19,
      yaw: -36,
      roll: 23,
      perspective: 0.42,
      density: {
        mode,
        position: 'front',
        axis: 'x',
        width: 0.4,
        from: 0.15,
        to: 0.85,
        slice: 0.45,
        color: '#4f3289',
        opacity: 0.73,
      },
    }
    const doc = layer(drawing, values)
    const d = E.validate(JSON.parse(JSON.stringify(doc)))
    const t = d.things[0].trace,
      m = t.illustration.density
    assert.equal(m.mode, mode)
    assert.ok(m.path.length > 90)
    assert.equal(m.position, 'front')
    assert.equal(m.layers.length, mode === 'surface' ? 5 : mode === 'solid' ? 1 : 0)
    assert.deepEqual(t.illustration, P.project(t.drawing, t.view).illustration)
    const markup = P.markup(t)
    assert.ok(markup.indexOf('Volume map') > markup.indexOf('Backbone'))
    assert.doesNotMatch(markup, /base64|<image|NaN|Infinity|undefined|\.mrc/)
    assert.match(markup, /opacity="0.73"/)
    const fixed = P.fixed(t)
    assert.ok(!fixed.drawing && !fixed.view)
    assert.equal(P.markup(fixed), markup)
    assert.doesNotMatch(JSON.stringify(fixed), /"basis"|"center"|"placement"|"data":|"xyz"/)
    const spun = P.project(t.drawing, { ...t.view, roll: -135 })
    assert.notEqual(spun.illustration.density.path, m.path)
  }
})
test('Analytic level line and ray silhouette move together under affine grid placement and camera projection', async () => {
  const m = await G.open(
    makeVolume({ shape: [21, 21, 21], origin: [-10, -10, -10], field: (x, y, z) => x }),
  )
  const art = P.sketch(synthetic, null, [], m)
  const view = { density: { mode: 'slice', level: 0.5, axis: 'z', slice: 0.5 } }
  const line = (values) => P.project(art, values).illustration.density.path
  const points = (d) => Array.from(d.matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g), (m) => m.slice(1).map(Number))
  const a = points(line(view))
  assert.ok(a.length >= 10)
  for (const [x] of a) near(x, 128, 0.6)
  for (const [, y] of points(line({ ...view, roll: 90 }))) near(y, 128, 0.6)
  const l = points(line({ density: { ...view.density, level: 0.25 } }))
  const r = points(line({ density: { ...view.density, level: 0.25, flip: 'x' } }))
  near(l[0][0] + r[0][0], 256, 0.2)
  assert.ok(l[0][0] < 80)
  const turned = points(line({ density: { ...view.density, turnZ: 90, level: 0.25 } }))
  assert.ok(turned.length > 10)
  near(turned[0][1], r[0][0], 0.2)
  for (const perspective of [0, 0.45]) {
    const shape = line({ perspective, density: { mode: 'outline', level: 0.5 } })
    const xs = Array.from(shape.matchAll(/[MLQ](-?[\d.]+)/g), (r) => +r[1])
    near(Math.min(...xs), 128, 2)
    assert.ok(Math.max(...xs) > 215)
  }
  const hidden = P.project(art, { density: { hidden: true } })
  assert.ok(!hidden.illustration.density && hidden.drawing.density)
})
test('All sampled and projected geometry is validated before reaching the renderer', async () => {
  const base = layer(drawing, { density: { mode: 'surface' } })
  for (const change of [
    (t) => (t.drawing.density.data = 'invalid'),
    (t) => (t.drawing.density.size[0] = 65),
    (t) => (t.drawing.density.center[0] = Infinity),
    (t) => (t.drawing.density.basis[0] = [0, 0, 0]),
    (t) => (t.drawing.density.placement = 'embedded'),
    (t) => (t.illustration.density.path = 'M1,2" onload="bad'),
    (t) => (t.illustration.density.layers[0][0] = 'url(x)'),
    (t) => (t.illustration.density.layers[0][1] = '<image>'),
    (t) => (t.illustration.density.opacity = 17),
    (t) => (t.view.density.mode = 'constructor'),
    (t) => (t.view.density.from = t.view.density.to),
    (t) => (t.view.density.flip = 'both'),
    (t) => (t.view.density.spacing = 0.1),
    (t) => (t.view.density.level = -1),
    (t) => (t.view.density.color = '#fff"'),
  ]) {
    const copy = structuredClone(base)
    change(copy.things[0].trace)
    assert.throws(() => E.validate(copy))
  }
  assert.throws(() => P.project(P.sketch(data), { density: { mode: 'surface' } }), /Attach/)
  for (const spec of [{ shape: [15, 15, 1] }, { field: () => Infinity }, { field: () => 1 }, { mode: 4 }]) {
    await assert.rejects(G.open(makeVolume(spec)))
  }
  await assert.rejects(G.open({ ...makeVolume(), size: 320 }), /MRC|map|missing/)
})

test('MCP pairs local coordinate files with maps, retains revised settings and reveals no grid bytes in inspections or vector exports', async (t) => {
  const net = t.mock.method(globalThis, 'fetch', async () => {
    throw Error('offline')
  })
  const { run, records } = api()
  const density = makeVolume({ frames: 2 }).file,
    text = componentCif()
  const meta = await run('inspect_protein', { density })
  assert.equal(meta.density.frames, 2)
  const info = await run('inspect_protein', { text, density })
  assert.equal(info.density.placement, 'origin')
  assert.doesNotMatch(JSON.stringify(info), /data:|"bytes"|"data"|"xyz"|"origin":/)
  const demo = await run('import_protein', { text, density, dryRun: true, preview: true })
  assert.match(demo.preview, /^data:image\/png/)
  assert.equal(records.size, 0)
  const saved = await run('import_protein', {
    text,
    density,
    values: { density: { mode: 'surface', color: '#329878', position: 'front' } },
    components: [1],
    title: 'Field',
  })
  const { id, selection } = saved,
    object = selection[0]
  assert.equal(saved.structureSource, 'coordinates')
  const read = (id) => run('inspect_protein', { id, object })
  const desc = await read(id)
  assert.deepEqual(desc.density, { size: [41, 35, 31], placement: 'origin' })
  assert.equal(desc.values.density.mode, 'surface')
  assert.doesNotMatch(JSON.stringify(desc), /Synthetic|\.mrc|data:|"data"|"xyz"|"center":/)
  assert.doesNotMatch(
    JSON.stringify(records.get(id)),
    /Synthetic volume|\.mrc|histogram|storageOrder|atom_site|lens|spacing":\[/,
  )
  const change = (id, options) =>
    run('edit_figure', { id, commands: [{ op: 'protein', ids: [object], options }] })
  const edited = await change(id, {
    action: 'update',
    values: { density: { mode: 'mesh', level: 0.45 }, pitch: 9 },
  })
  const changed = await read(edited.id)
  assert.equal(changed.values.density.position, 'front')
  assert.equal(changed.values.density.color, '#329878')
  assert.equal(changed.values.density.level, 0.45)
  assert.equal((await read(id)).values.density.mode, 'surface')
  const exported = await run('export_figure', { id: edited.id, format: 'image', object })
  assert.match(exported.resource.text, /Volume map/)
  assert.doesNotMatch(
    exported.resource.text,
    /base64|data:image|histogram|storageOrder|atom_site|"data":|\.mrc/,
  )
  const removed = await change(edited.id, { action: 'removeMap' })
  assert.ok(!(await read(removed.id)).density)
  await assert.rejects(
    run('import_protein', { id: removed.id, object, density: { ...density, placement: 'origin' } }),
    /coordinates/,
  )
  const replaced = await run('import_protein', {
    id: removed.id,
    object,
    density: { ...density, frame: 2, limit: 24 },
    values: { density: { mode: 'outline' } },
  })
  const next = await read(replaced.id)
  assert.equal(next.values.density.mode, 'outline')
  assert.deepEqual(next.density, { placement: 'center', size: [21, 18, 16] })
  const fixed = await change(replaced.id, { action: 'fix' })
  assert.equal((await read(fixed.id)).editable, false)
  assert.doesNotMatch(JSON.stringify(records.get(fixed.id)), /"data":|"basis"|"drawing":|"xyz":/)
  assert.equal(net.mock.callCount(), 0)
})
test('MCP separates bundled drawings and session sources, refuses incompatible requests and saves only the display frame', async () => {
  const { run, records } = api()
  const density = makeVolume({ shape: [13, 11, 15], origin: [-6, -5, -7] }).file
  const code = '1UBQ'
  const file = asFile('sample.cxs', cxFixture({ components: true }))
  for (const args of [
    { density, code },
    { density, file },
  ]) {
    const { id, selection } = await run('import_protein', args)
    const result = await run('inspect_protein', { id, object: selection[0] })
    assert.equal(result.density.placement, args.code ? 'center' : 'origin')
    if (args.code) assert.equal(result.pdbCode, code)
    assert.doesNotMatch(JSON.stringify(records.get(id)), /lens|sample.cxs|\.mrc|storageOrder|Sensitive/)
  }
  for (const bad of [
    { code, file, density },
    { text: componentCif(), code, density },
    { code, density: { ...density, bytes: 'bad' } },
    { code, density: { ...density, name: 'file.png' } },
    { code, density: { ...density, limit: 77 } },
    { code, density: { ...density, placement: 'start' } },
  ]) {
    await assert.rejects(run('import_protein', bad))
  }
  assert.equal(records.size, 2)
})
