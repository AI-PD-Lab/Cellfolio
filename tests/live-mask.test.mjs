import test from 'node:test'
import assert from 'node:assert/strict'
import { service } from '../server/api.mjs'
import { engine as E, Appearance as A } from '../scripts/common.mjs'
const ink = (o, mask, fx) =>
  E.validate({
    name: 'Color',
    w: 320,
    h: 200,
    things: [
      {
        id: 'p',
        kind: 'rect',
        x: 20,
        y: 10,
        w: 280,
        h: 180,
        weight: 0,
        color: '#ff0000',
        radius: 0,
        appearance: { masks: mask, effects: fx || [] },
        ...o,
      },
    ],
  })
const pixels = async (doc) => {
  const out = await E.graphics().pixels(doc, doc.w, true)
  return (x, y = 96) => Array.from(out.pixels.slice((y * out.width + x) * 4, (y * out.width + x) * 4 + 4))
}
const select = { kind: 'live', range: { channel: 'hue', center: 0, radius: 12, soft: 10 } },
  edge = { kind: 'rect', x: 0, y: 0, w: 0.5, h: 1 },
  f = (x, t = 1) => ({
    ...select,
    range: {
      channel: 'red',
      curve: [
        [0, 0],
        [1, x],
      ],
    },
    opacity: t,
  })

const close = (v, n, tol = 0.01) =>
  assert.ok(Number.isFinite(v) && Math.abs(v - n) <= tol, 'got ' + v + ' expected ' + n)
const cmd = (action, options = {}) => ({
  op: 'appearance',
  ids: ['p'],
  options: { action, section: 'masks', ...options },
})
const edit = (doc, ...commands) => E.author.edit(doc, commands).doc
const layer = (d) => d.things[0].appearance
test('Live masks take coverage from the same unmasked input and combine before affecting source alpha', async () => {
  const gate = async (...masks) => (await pixels(ink({}, masks)))(142)[3] / 255
  close(await gate(select), 1)
  close(await gate({ ...select, invert: true }), 0)
  close(await gate({ ...select, invert: true, opacity: 0.2 }), 0.8)
  close(await gate(f(0.4), f(0.7)), 0.4 * 0.7)
  close(await gate(f(0.4), { ...f(0.7), combine: 'xor' }), 0.4 * 0.3 + 0.6 * 0.7)
  close(await gate(f(0.4), { ...f(0.7), combine: 'add' }), 0.4 + 0.7 * 0.6)
  close(await gate(f(0.4), { ...f(0.7), combine: 'subtract' }), 0.4 * 0.3)
  close(await gate(f(0.4), { ...f(0.7, 0.5), combine: 'replace' }), 0.55)
  close(await gate(f(0.4), { ...f(0.7), combine: 'add', hidden: true }), 0.4)
  close(await gate(f(0.4), { kind: 'live', range: { channel: 'alpha', low: 0.99, high: 1 } }), 0.4)
  for (const masks of [
    [f(0.4), edge],
    [edge, f(0.4)],
  ]) {
    const read = await pixels(ink({}, masks))
    close(read(44)[3] / 255, 0.4)
    close(read(275)[3], 0)
  }
  const rotated = await pixels(ink({ rot: 180 }, [edge, f(0.4)]))
  close(rotated(275)[3] / 255, 0.4)
  close(rotated(44)[3], 0)
  const reversed = await pixels(ink({ color: '#0320aa' }, [select]))
  assert.equal(reversed(172)[3], 0)
})
test('Effects use incoming or original colors, multiply their range and can carry a copy of the live mask', async () => {
  const from = ink(
    {},
    [f(0.6)],
    [{ kind: 'invert', range: { channel: 'red', low: 0.5, high: 0.95, soft: 0.1 } }],
  )
  const d = edit(from, cmd('moveMask', { index: 0, toSection: 'effects', to: 0 }))
  assert.equal(layer(d).masks, undefined)
  assert.equal(layer(from).masks[0].range.curve.length, 2)
  const mid = (await pixels(d))(125)
  close(mid[0] / 255, 0.7)
  close(mid[1] / 255, 0.3)
  const moved = edit(
    d,
    cmd('copyMask', { section: 'effects', index: 0, toSection: 'masks' }),
    cmd('updateMask', { index: 0, values: { range: { channel: 'green', low: 0.4, high: 0.8 } } }),
  )
  assert.equal(layer(moved).effects[0].mask.range.channel, 'red')
  assert.equal(layer(moved).masks[0].range.channel, 'green')
  assert.equal((await pixels(moved))(150)[3], 0)
  for (const source of ['input', 'original']) {
    const doc = ink(
      {},
      [],
      [{ kind: 'invert' }, { kind: 'invert', mask: { ...select, range: { ...select.range, source } } }],
    )
    const pix = (await pixels(doc))(143)
    assert.deepEqual(pix, source === 'original' ? [255, 0, 0, 255] : [0, 255, 255, 255])
  }
  assert.throws(() => edit(from, cmd('shiftMask', { index: 0, values: { dx: 4 } })), /follows/)
})
test('Two blur radii suppress thin stripes while retaining broader edges', async () => {
  const read = async (period, innerBlur) => {
    const mask = {
      kind: 'live',
      range: {
        channel: 'detail',
        innerBlur,
        blur: 15,
        curve: [
          [0, 0],
          [0.5, 1],
          [1, 1],
        ],
        interpolation: 'linear',
      },
    }
    const paints = [
      {
        kind: 'fill',
        type: 'hatch',
        spacing: period,
        thickness: period / 2,
        angle: 0,
        color: '#ffffff',
        background: '#000000',
      },
    ]
    const sample = await pixels(ink({ appearance: { masks: [mask], paints } }, []))
    const row = Array.from({ length: 80 }, (_, i) => sample(147, i + 56)[3])
    return row.reduce((a, b) => a + b) / row.length / 255
  }
  assert((await read(4, 0)) > 0.9)
  assert((await read(4, 4)) < 0.025)
  assert((await read(48, 4)) > 0.45)
})
test('Curve coordinates, hue intervals and radii are bounded and apply to both kinds of mask', () => {
  const curve = [
    [0, 0],
    [0.3, 0.8],
    [0.8, 0.1],
    [1, 1],
  ]
  const points = A.mask({ kind: 'live', range: { channel: 'hue', minimum: 0.2, curve } }).range
  assert.notEqual(curve, points.curve)
  close(A.range.value(points, 0.3), 0.8)
  close(A.range.value(points, 0.3, 0.1), 0)
  close(A.range.value({ ...points, invert: true }, 0.3), 0.2)
  close(A.range.value({ ...points, interpolation: 'linear' }, 0.55), 0.45)
  for (const bad of [
    { curve: [] },
    {
      curve: [
        [0, 0],
        [0.5, 1],
      ],
    },
    {
      curve: [
        [0, 0],
        [0.5, 0.4],
        [0.5, 0.3],
        [1, 1],
      ],
    },
    {
      curve: [
        [0, 0],
        [1, 2],
      ],
    },
    { curve, interpolation: 'free' },
    { curve, extraneous: true },
    { channel: 'detail', innerBlur: 5, blur: 5 },
    { channel: 'detail', innerBlur: 8, blur: 2 },
    { channel: 'red', innerBlur: 1 },
    { channel: 'detail', innerBlur: -2 },
  ]) {
    assert.throws(() => A.mask({ kind: 'live', range: bad }))
    assert.throws(() => A.effect({ kind: 'invert', range: bad }))
  }
  assert.throws(() => A.mask({ kind: 'live', range: { channel: 'hue' }, src: 'bad' }))
  const p = A.mask({ kind: 'live', range: { channel: 'luminance', invert: true } })
  assert.equal(p.range.invert, false)
  assert.equal(p.invert, true)
  assert.deepEqual(A.mask(p), p)
})
test('MCP can preview layer, individual and effect coverage on a saved document and preserve non-image layers on export', async () => {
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
  const source = ink(
    {},
    [f(0.4), edge, { ...f(0.8), hidden: true }],
    [{ kind: 'invert', mask: select, range: { channel: 'red', low: 0, high: 0.95, soft: 0.1 } }],
  )
  source.things.push({
    id: 'lab',
    kind: 'text',
    x: 10,
    y: 15,
    w: 102,
    h: 28,
    text: 'A',
    fs: 16,
    color: '#000000',
  })
  const { id } = await run('import_figure', { project: source })
  const snapshot = JSON.stringify(records.get(id))
  const check = async (opt) =>
    (
      await run('inspect_figure', {
        id,
        coverage: {
          layer: 'p',
          samples: [
            [60, 70],
            [250, 60],
            [0, 20],
          ],
          ...opt,
        },
      })
    ).coverage
  const gate = await check({ bins: true, preview: true })
  close(gate.mean, 0.2)
  assert.equal(gate.bins.length, 256)
  assert.deepEqual(gate.samples, [0.4, 0, null])
  assert.match(gate.preview, /^data:image\/png;base64,iVBOR/)
  close((await check({ index: 0 })).mean, 0.4)
  close((await check({ index: 1 })).mean, 0.5)
  const fx = await check({ section: 'effects', index: 0 })
  close(fx.mean, 0.5, 0.025)
  assert.equal(fx.samples[1], null)
  assert.equal(fx.preview, undefined)
  for (const bad of [
    { index: 2 },
    { index: 3 },
    { index: -1 },
    { section: 'effects' },
    { section: 'unknown' },
    { samples: [[1]] },
    { samples: Array(129).fill([0, 0]) },
  ])
    await assert.rejects(check(bad))
  const file = await run('export_figure', { id, format: 'package', includeSources: true })
  const copy = await run('import_figure', { package: file.resource.blob })
  const gray = await run('inspect_figure', { id: copy.id, coverage: { layer: 'p' } })
  assert.equal(gray.coverage.mean, gate.mean)
  assert.deepEqual(layer(records.get(copy.id).doc), layer(source))
  const press = await E.press().publish(records.get(id).doc, { format: 'pdf' })
  assert.equal(press.report.rasterLayers, 1)
  assert.equal(press.report.rasterPages, 0)
  const svg = await E.graphics().svg(records.get(id).doc)
  assert.match(svg, /feComponentTransfer/)
  assert.equal(JSON.stringify(records.get(id)), snapshot)
})
