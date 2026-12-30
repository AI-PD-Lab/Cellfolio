import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Resvg } from '@resvg/resvg-js'
import { engine as E, Appearance as A } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
const F = A.FieldPaint
const blank = {
  name: 'Light',
  w: 460,
  h: 400,
  printWidth: 170,
  things: [{ id: 'p', kind: 'ellipse', x: 10, y: 15, w: 420, h: 370, color: '#597dc1' }],
}
const fill = (type, props = {}) => ({ kind: 'fill', type, resolution: 160, ...props })
const paint = (type, props) => A.paint(fill(type, props))
const cmd = (type, props) => ({
  op: 'appearance',
  ids: ['p'],
  options: { action: 'set', values: { paints: [fill(type, props)] } },
})
const draw = (type, props) => E.author.edit(blank, [cmd(type, props)]).doc
const near = (x, y, eps = 0.002) => assert.ok(Math.abs(x - y) < eps, x + ' != ' + y)
const color = (rgba, n, x, y) => Array.from(rgba.slice(4 * (y * n + x), 4 * (y * n + x) + 4))
test('Gradient midpoint, color space, discontinuities and opacity survive native SVG', async () => {
  const bw = [
    [0, '#000000', 0.2, 0.25],
    [1, '#FFFFFF', 0.8],
  ]
  assert.equal(F.rampAt(bw, 0.25)[0], '#808080')
  near(F.rampAt(bw, 0.25)[1], 0.5)
  assert.equal(F.rampAt(bw, 0.25, 'linear')[0], '#BCBCBC')
  assert.equal(F.rampAt(bw, 0.25, 'step')[0], '#000000')
  assert.equal(
    F.rampAt(
      [
        [0, '#000000'],
        [0.5, '#FFFFFF'],
        [0.5, '#FF0000'],
        [1, '#000000'],
      ],
      0.5,
    )[0],
    '#FF0000',
  )
  const d = draw('linear', { stops: bw, interpolation: 'linear' })
  const svg = await E.graphics().svg(d)
  assert.match(svg, /linearGradient/)
  assert.doesNotMatch(svg, /data:image/)
  assert.equal([...svg.matchAll(/<stop /g)].length, 25)
  const press = await E.press().publish(d, { format: 'pdf' })
  assert.equal(press.report.rasterLayers, 0)
})
test('Conical fields use the handle direction. Mirroring, diamond and square have distinct contours.', () => {
  const n = 101
  const tile = (
    type,
    stops = [
      [0, '#000000'],
      [1, '#FFFFFF'],
    ],
  ) => F.pixels(paint(type, { stops }), n)
  const c = tile('conical')
  near(color(c, n, 90, 50)[0], 0, 1.1)
  near(color(c, n, 50, 90)[0], 64, 1.1)
  near(color(c, n, 10, 50)[0], 128, 1.1)
  near(color(c, n, 50, 10)[0], 191, 1.1)
  const m = tile('mirror')
  assert.deepEqual(color(m, n, 30, 30), color(m, n, 70, 80))
  assert.ok(color(tile('diamond'), n, 70, 70)[0] > color(tile('square'), n, 70, 70)[0] * 1.8)
  const alpha = tile('square', [
    [0, '#FFFDAF', 0],
    [1, '#14223D', 1],
  ])
  assert.equal(color(alpha, n, 50, 50)[3], 0)
})
test('A distorted convex mesh covers the tile with no holes and hits the requested nodal colors', () => {
  const p = paint('mesh')
  p.nodes[4] = { x: 0.704, y: 0.237, color: '#FF4081', opacity: 1 }
  const q = A.paint(p)
  assert.equal(F.sampleMesh(q, 0.704, 0.237)[0], '#FF4081')
  const data = F.pixels(q, 217)
  for (let i = 3; i < data.length; i += 4) assert.equal(data[i], 255)
  const refined = F.mesh([6, 7], q.color, q)
  assert.equal(refined.length, 42)
  assert.equal(refined.at(-1).color, q.nodes.at(-1).color)
  p.nodes[4].x = 0.004
  p.nodes[4].y = 0.1
  assert.throws(() => A.paint(p), /convex/)
  p.nodes[2].x = 0.4
  assert.throws(() => A.paint(p), /border/)
  assert.throws(() => paint('mesh', { grid: [2, 12] }))
})
test('Diffusion source curves and spots use Euclidean distance in two dimensions', () => {
  const n = 75
  const pt = { shape: 'point', points: [[0.5, 0.5]], reach: 0.235, color: '#FE0020' }
  const distance = F.distance(pt, n)
  near(distance[37 * n + 37], 0)
  near(distance[21 * n + 49], (16 * 16 + 12 * 12) / n ** 2, 1e-6)
  const v = paint('diffusion', { sources: [pt], color: '#FFFFFF', interpolation: 'srgb' })
  const data = F.pixels(v, n)
  assert.deepEqual(color(data, n, 37, 37), [254, 0, 32, 255])
  assert.equal(color(data, n, 47, 37)[1], color(data, n, 37, 47)[1])
  for (const shape of Object.keys(F.shapes)) {
    const s = F.seed(shape, '#ff5533')
    const p = paint('diffusion', { sources: [s] })
    const pix = F.pixels(p, 64)
    assert.ok(
      pix.some((v, i) => i % 4 === 0 && v > 225),
      shape,
    )
  }
  assert.throws(() => paint('diffusion', { sources: [] }), /sources/)
  assert.throws(() => paint('diffusion', { sources: [{ ...pt, color: 'url(x)' }] }))
  assert.throws(() => paint('diffusion', { sources: [{ ...pt, points: [[-Infinity, 1]] }] }))
  assert.throws(() => paint('diffusion', { sources: [{ ...pt, something: true }] }))
  assert.throws(() =>
    paint('conical', {
      stops: [
        [0, '#000000', 1, 0],
        [1, '#ffffff'],
      ],
    }),
  )
  assert.throws(() => paint('spiral', { turns: 200000 }))
})
test('Embedded fields render on export, retain source data and report effective print resolution', async () => {
  for (const type of Object.keys(F.titles)) {
    const d = draw(type)
    assert.deepEqual(E.validate(JSON.parse(JSON.stringify(d))), d)
    const svg = await E.graphics().svg(d, true)
    assert.match(svg, /data:image\/png;base64,iVBOR/)
    const raster = new Resvg(svg).render()
    assert.equal(color(raster.pixels, 460, 0, 0)[3], 0)
    assert.equal(color(raster.pixels, 460, 220, 180)[3], 255)
    const proof = E.author.Preflight.analyze(d)
    assert.ok(proof.issues.some((f) => f.code === 'shadingResolution'))
    assert.equal(proof.images[0].pixels[0], 160)
  }
  for (const format of ['pdf', 'pptx']) {
    const exportData = await E.press().publish(draw('mesh'), { format })
    assert.equal(exportData.report.rasterLayers, 1)
    assert.equal(exportData.report.rasterPages, 0)
    assert.ok(exportData.data.length > 1000)
  }
})
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
test('The appearance guide and MCP can author and inspect diffusion and color meshes', async () => {
  const api = service(E, memory(), 'http://127.0.0.1:4173')
  const g = await api.execute('editor_guide', { command: 'appearance' })
  assert.equal(g.colorFields.sourceShapes.line, 'Line')
  const created = await api.execute('import_figure', { project: blank })
  for (const values of g.colorFields.examples) {
    const v = await api.execute('edit_figure', { id: created.id, commands: [cmd(values.type, values)] })
    const info = await api.execute('inspect_figure', { id: v.id, ids: ['p'], detail: 'objects' })
    assert.ok(JSON.stringify(info).includes('"type":"' + values.type + '"'))
  }
})
