import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
const A = E.author.AffinityDocuments
import { Resvg } from '@resvg/resvg-js'
const exchange = async (src, opt = {}) => {
  const d = E.validate(src)
  const { data, report } = await E.writeAffinity(d, opt)
  const raw = await E.readAffinity({ name: 'Round.af', bytes: data.toString('base64') })
  const c = A.convert(raw, 'Round.af'),
    next = E.validate(c.project)
  return { d, data, report, raw, c, next }
}
const decode = async (d) => new Resvg(await E.graphics().svg(d, true, d.w)).render()
const delta = async (d, next) => {
  const u = await decode(d),
    v = await decode(next)
  if (u.width !== v.width || u.height !== v.height) return [u.width, u.height, v.width, v.height]
  const b = u.pixels,
    c = v.pixels
  let max = 0,
    sum = 0,
    total = 0
  for (let i = 0; i < b.length; i++) {
    const e = Math.abs(c[i] - b[i])
    max = Math.max(e, max)
    sum += e
    if (e > 12) total++
  }
  return { mean: +(sum / b.length).toFixed(4), max, affected: +(total / b.length).toFixed(5) }
}
const fixture = (extra = {}, over = {}) => ({
  name: 'Gradient',
  w: 480,
  h: 300,
  things: [
    {
      kind: 'rect',
      id: 'a',
      x: 52,
      y: 85,
      w: 300,
      h: 150,
      color: '#00FF00',
      ...extra,
      appearance: {
        effects: [
          {
            kind: 'gradientOverlay',
            stops: [
              [0, '#FF0000', 1, 0.4],
              [0.44, '#115577', 0.8, 0.25],
              [1, '#0000FF', 1],
            ],
            ...over,
          },
        ],
      },
    },
  ],
})

test('An overlay follows the painted pixels and composites the original transparency only once', async () => {
  const sample = async (effect, extra = {}) => {
    const src = fixture(
      { x: 10, y: 15, w: 100, h: 50, ...extra },
      {
        stops: [
          [0, '#ff0000'],
          [1, '#0000ff'],
        ],
        ...effect,
      },
    )
    const pic = await decode(E.validate(src))
    const p = pic.pixels
    return (x, y = 40) => [...p.slice((pic.width * y + x) * 4, (pic.width * y + x + 1) * 4)]
  }
  const line = await sample({}, { opacity: 0.43 })
  assert.deepEqual(line(0), [0, 0, 0, 0])
  assert.ok(line(11)[0] > 105 && line(109)[2] > 105)
  assert.ok(Math.abs(line(59)[3] - 110) < 2)
  const fade = await sample({
    stops: [
      [0, '#ff0000', 0],
      [1, '#0000ff', 1],
    ],
  })
  assert.ok(fade(11)[1] > 248 && fade(109)[2] > 248)
  const radial = await sample({ type: 'radial' })
  assert.ok(radial(59)[0] > 240 && radial(109)[2] > 248)
  const blend = await sample({ blend: 'multiply', opacity: 0.5 })
  assert.ok(Math.abs(blend(59)[1] - 127) < 2)
  const masked = await sample({ mask: { kind: 'linear' } })
  assert.ok(masked(11)[0] > 240 && masked(109)[1] > 248)
  const tilted = await sample({}, { rot: 45 })
  assert.equal(tilted(11)[3], 0)
  assert.ok(tilted(35)[0] > tilted(35)[2] && tilted(85)[0] < tilted(85)[2])
})
test('Overlay edits retain positioned stops through validation, and reject markup and invalid controls', async () => {
  const original = E.validate(fixture())
  for (const type of ['linear', 'radial', 'conical', 'mirror', 'diamond', 'square', 'spiral']) {
    const r = E.author.edit(original, [
      {
        op: 'appearance',
        ids: ['a'],
        options: {
          action: 'update',
          section: 'effects',
          index: 0,
          values: { type, opacity: 0.8, blend: 'color', mask: { kind: 'ellipse' } },
        },
      },
    ])
    const row = E.validate(JSON.parse(JSON.stringify(r.doc))).things[0].appearance.effects[0]
    assert.equal(row.opacity, 0.8)
    assert.equal(row.type, type)
    assert.equal(row.mask.kind, 'ellipse')
    assert.equal(row.stops[1][3], 0.25)
    assert.equal(row.blend, 'color')
  }
  for (const v of [
    {
      stops: [
        [0, 'bad'],
        [1, '#121212'],
      ],
    },
    { type: 'tile' },
    { start: [NaN, 0] },
    { spread: '" none' },
    { blend: 'url(#x)' },
    { src: '../x' },
    { interpolation: 'script' },
  ])
    assert.throws(() => E.validate(fixture({}, v)))
  assert.equal(original.things[0].appearance.effects[0].opacity, 1)
})
test('Layered drawings carry positioned gradient overlays on curves, rotated shapes and editable labels', async () => {
  for (const [extra, v] of [
    [{}, {}],
    [{ rot: 32 }, {}],
    [
      { kind: 'ellipse', rot: 45 },
      { type: 'linear', end: [0.7, 0.3], start: [0.05, 0.14] },
    ],
    [{}, { type: 'radial', end: [0.9, 0.4], radius: 0.37 }],
    [{}, { type: 'conical' }],
  ]) {
    const { d, report, next } = await exchange(fixture(extra, v))
    const o = next.things.at(-1),
      e = o.appearance?.effects?.[0]
    assert.equal(report.liveEffects, 1)
    assert.equal(report.totals.rendered, 0)
    assert.equal(e.kind, 'gradientOverlay')
    assert.equal(e.type, v.type || 'linear')
    assert.ok(Math.abs(e.stops[1][2] - 0.8) < 1e-5)
    assert.ok(Math.abs(e.stops[1][3] - 0.25) < 1e-5)
    const diff = await delta(d, next)
    assert.ok(diff.mean < (extra.rot ? 0.25 : 0.01), JSON.stringify(diff))
  }
  for (const label of [{}, { typeset: { mode: 'frame' } }]) {
    const { raw, report, next } = await exchange(
      fixture({ kind: 'text', text: 'Good title', fs: 36, ...label }),
    )
    assert.equal(report.totals.labels, 1)
    assert.equal(next.things[0].kind, 'text')
    assert.equal(next.things[0].appearance.effects[0].kind, 'gradientOverlay')
    const matrix = raw.spreads[0].nodes[0].effects[0].paint.matrix
    assert.deepEqual(
      matrix.map((x) => Math.round(x + 1e-9)),
      [300, 0, 0, 150, 52, 160],
    )
  }
})
test('Unsupported overlays are rendered on their own layer, leaving neighboring type intact', async () => {
  for (const extra of [
    { type: 'spiral' },
    { spread: 'reflect' },
    { mask: { kind: 'ellipse' } },
    { interpolation: 'oklab' },
  ]) {
    const src = fixture({}, extra)
    src.things.push({ id: 'b', kind: 'text', text: 'Panel a', x: 20, y: 12, w: 200, h: 30 })
    const { report } = await exchange(src)
    assert.equal(report.liveEffects, 0)
    assert.equal(report.totals.rendered, 1)
    assert.equal(report.totals.labels, 1)
  }
})
test('A layered cell keeps one shared overlay, original gradients and named selections through two exchanges', async () => {
  const demo = {
    name: 'Color study',
    w: 760,
    h: 520,
    things: [
      {
        kind: 'icon',
        key: 'tc',
        x: 165,
        y: 45,
        w: 430,
        h: 430,
        id: 'cell',
        layerName: 'T cell',
        appearance: {
          effects: [
            {
              kind: 'gradientOverlay',
              type: 'radial',
              opacity: 0.8,
              blend: 'color',
              start: [0.41, 0.34],
              end: [0.91, 0.63],
              stops: [
                [0, '#ffc692', 1],
                [0.5, '#e33693', 1],
                [1, '#4038cb', 1],
              ],
            },
          ],
        },
      },
    ],
  }
  const { d, next, raw, c } = await exchange(demo)

  const layer = next.things[0]
  assert.equal(next.things.length, 1)
  assert.ok(layer.vector.paths.length > 300)
  assert.equal(layer.appearance.effects.length, 1)
  assert.equal(layer.appearance.effects[0].blend, 'color')
  assert.equal(c.pages[0].counts.parts, layer.vector.paths.length)
  assert.equal(c.pages[0].counts.artwork, 1)
  assert.ok(!c.pages[0].counts.image)
  assert.ok(layer.vector.paths.some((p) => p.fillGradient?.type === 'radial'))
  const nucleus = layer.partSets.find((s) => s.name === 'Nucleus')
  assert.ok(nucleus.slots.length > 20)
  const again = await exchange(next)
  assert.equal(again.report.totals.rendered, 0)
  assert.equal(again.report.totals.images, 0)
  assert.deepEqual(again.next.things[0].partSets, layer.partSets)
  assert.equal(again.next.things[0].vector.paths.length, layer.vector.paths.length)
  assert.ok((await delta(d, next)).mean < 0.5)
  assert.ok((await delta(next, again.next)).mean < 0.01)
  const released = E.author.edit(next, [
    { op: 'partSet', ids: [layer.id], options: { action: 'expand', keep: true, name: 'Nucleus' } },
  ])
  assert.equal(released.doc.things.length, 1 + nucleus.slots.length)
  assert.deepEqual(released.doc.things[0].appearance, layer.appearance)
  assert.ok(released.doc.things.slice(1).every((p) => p.kind === 'path' && !p.appearance?.effects?.length))
  const separate = A.convert(raw, 'Separate.af', { curves: 'layers' })
  assert.equal(separate.pages[0].layers, layer.vector.paths.length)
  const parent = raw.spreads[0].nodes[0]
  parent.children[0].locked = true
  const locked = A.convert(raw, 'Locked.af')
  assert.ok(locked.pages[0].layers > 1)
  assert.equal(locked.project.things[0].locked, true)
})
