import { test } from 'node:test'
import assert from 'node:assert/strict'
import { engine as E, Appearance as A } from '../scripts/common.mjs'
import { Resvg } from '@resvg/resvg-js'
import { service } from '../server/api.mjs'
const T = A.TilePaint
const blank = {
  name: 'Frame',
  w: 460,
  h: 400,
  things: [{ id: 'p', kind: 'rect', x: 10, y: 15, w: 420, h: 370, color: '#597dc1' }],
}
const target = { id: 'origin', kind: 'ellipse', x: 0, y: 0, w: 45, h: 80, color: '#913455' }
const raster =
  'data:image/png;base64,' +
  new Resvg(
    '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="15"><rect x="2" y="2" width="28" height="11" fill="#1331cc"/></svg>',
  )
    .render()
    .asPng()
    .toString('base64')
const edit = (options) => ({ op: 'appearance', ids: ['p'], options })
const tile = (values) =>
  edit({ action: 'set', values: { paints: [{ type: 'tile', kind: 'fill', ...values }] } })
const art = (...commands) => E.author.edit(blank, commands).doc
const sample = (source) =>
  E.author.edit({ ...blank, things: [...blank.things, source] }, [
    edit({ action: 'sample', from: 'origin', hideSource: true, values: { gap: 0.12, tileSize: [80, 80] } }),
  ]).doc
const paint = (d) => d.things[0].appearance.paints.at(-1)
test('Every repeat arrangement uses one embedded tile and covers the page with real, partially filled pixels', async () => {
  for (const tiling of Object.keys(T.layouts)) {
    const d = art(tile({ tiling, angle: -24, shift: [33, -27], source: { kind: 'stamp', stamp: 'plus' } }))
    assert.deepEqual(E.validate(JSON.parse(JSON.stringify(d))), d)
    const svg = await E.graphics().svg(d, true)
    const r = new Resvg(svg).render()
    const pixels = r.pixels
    let opaque = 0
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i] === 255) opaque++
    assert.ok(opaque > 10000 && opaque < 110000, tiling + ' ' + opaque)
    assert.equal(svg.match(/<use /g).length, T.positions(tiling)[2].length)
  }
  const fixed = paint(art(tile({ tileSize: [20, 40] })))
  assert.deepEqual(T.size(fixed, blank.things[0]), [20, 40])
  assert.deepEqual(T.size({ ...fixed, scaleWith: true }, blank.things[0]), [84, 148])
})
test('Source snapshots keep the original figure intact and preserve library credits even without the source layer', async () => {
  const v = sample(target)
  assert.equal(paint(v).source.kind, 'vector')
  assert.equal(v.things[1].hidden, true)
  assert.equal(target.hidden, undefined)
  const i = sample({ ...target, kind: 'icon', key: 'b583' })
  i.things.pop()
  const graphics = E.graphics()
  assert.match(graphics.credits(i), /Servier/)
  const svg = await graphics.svg(i)
  assert.match(svg, /data:image\/svg/)
  assert.equal([...svg.matchAll(/data:image\/svg/g)].length, 1)
  const bitmap = sample({ ...target, kind: 'image', src: raster })
  assert.equal(paint(bitmap).source.src, raster)
  const proof = E.author.Preflight.analyze(bitmap)
  assert.ok(proof.issues.some((f) => f.code === 'patternResolution'))
  const published = await E.press().publish(bitmap, { format: 'pdf' })
  assert.equal(published.report.rasterLayers, 1)
  assert.equal(published.report.rasterPages, 0)
})
test('Pattern sources are validated before saving. External and missing images never load.', () => {
  for (const source of [
    { kind: 'bitmap', src: 'https://example.com/image.png' },
    { kind: 'bitmap', src: 'data:image/png;base64,AAAA' },
    { kind: 'icon', key: 'missing-asset' },
    { kind: 'stamp', stamp: '?' },
    { kind: 'vector', d: 'M0 0"/>', matrix: [1, 0, 0, 1, 0, 0] },
  ])
    assert.throws(() => art(tile({ source })))
  assert.throws(() => art(tile({ tileSize: [-1, 12] })))
  assert.throws(() => sample({ ...target, locked: true }))
})
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
test('The MCP guide can author pattern fills and inspect the tile without disclosing image bytes', async () => {
  const api = service(E, memory(), 'http://127.0.0.1:4173')
  const g = await api.execute('editor_guide', { command: 'appearance' })
  const r = await api.execute('import_figure', { project: blank })
  const saved = await api.execute('edit_figure', { id: r.id, commands: [edit(g.tiles.example)] })
  const v = await api.execute('inspect_figure', { id: saved.id, detail: 'objects', ids: ['p'] })
  assert.equal(v.objects[0].appearance.paints.at(-1).source.key, 'tc')
  const updated = await api.execute('edit_figure', {
    id: saved.id,
    commands: [tile({ source: { kind: 'bitmap', src: raster } })],
  })
  const after = await api.execute('inspect_figure', { id: updated.id, detail: 'objects', ids: ['p'] })
  assert.deepEqual(after.objects[0].appearance.paints[0].source, { kind: 'bitmap', pixels: [32, 15] })
  assert.ok(!JSON.stringify(after).includes('base64'))
})
