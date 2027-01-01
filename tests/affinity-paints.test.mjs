import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { engine as E } from '../scripts/common.mjs'
import { readAffinity } from '../scripts/affinity/index.mjs'
import { encodeDocument } from '../scripts/affinity/drawing.mjs'
import { service } from '../server/api.mjs'

const A = E.author.AffinityDocuments
const G = E.graphics()
const dir = new URL('./fixtures/affinity/', import.meta.url)
async function open(data) {
  const name = 'Layers.af'
  const source = await readAffinity({ name, bytes: data.toString('base64') })
  return E.validate(A.convert(source, name, { curves: 'layers', includeHidden: true }).project)
}
async function error(a, b, width = 660) {
  const [{ pixels: x }, { pixels: y }] = await Promise.all([
    G.pixels(a, width, false),
    G.pixels(b, width, false),
  ])
  assert.equal(x.length, y.length)
  let sum = 0
  for (let i = 0; i < x.length; i++) sum += Math.abs(x[i] - y[i])
  return sum / x.length
}
const shapes = (doc) => doc.things.filter((o) => o.kind !== 'text')
const paints = (doc) => shapes(doc).flatMap((o) => o.appearance?.paints || [])
const signature = (doc) =>
  shapes(doc).map((o) => o.appearance?.paints?.map((p) => [p.kind, p.type, !!p.primary, !!p.hidden]))

test('Multiple paints and six gradients remain live over two saves of the sample drawings', async () => {
  for (const key of ['10', '08']) {
    const name = readdirSync(dir).find((x) => x.startsWith(key) && x.endsWith('.af'))
    const original = await open(readFileSync(new URL(name, dir)))
    let current = original
    for (let i = 0; i < 2; i++) {
      const { data, report } = await E.writeAffinity(current, { includeHidden: true })
      assert.equal(report.totals.rendered, 0)
      if (key === '10') {
        assert.equal(report.paintStacks, 6)
        assert.equal(report.paintEntries, 16)
        assert.equal(report.hiddenPaints, 1)
      } else assert.equal(report.gradientPaints, 6)
      current = await open(data)
      assert.deepEqual(signature(current), signature(original))
      assert.equal(await error(original, current), 0)
    }
  }
})
const fill = (type, extra = {}) => ({
  kind: 'fill',
  type,
  start: [0.28, 0.41],
  end: [0.9, 0.7],
  ...(type === 'radial' ? { radius: 0.42 } : {}),
  stops: [
    [0, '#1E4991'],
    [0.36, '#ffe056', 0.65, 0.63],
    [0.8, '#0084A5'],
    [1, '#153146'],
  ],
  ...extra,
})
const line = (side, extra = {}) => ({
  kind: 'stroke',
  type: 'solid',
  color: '#223154',
  width: 8,
  side,
  join: 'round',
  cap: 'square',
  ...extra,
})
function shape(kind, i, j, type) {
  const stack = [
    line('outside', { width: 10, primary: true }),
    fill(type, {
      primary: true,
      ...(type === 'conical' ? { reverse: true, aspect: 0.55, shear: 26 } : {}),
    }),
    { kind: 'fill', type: 'solid', color: '#FFF2B0', opacity: 0.25 },
    line('inside', { width: 4, color: '#70fbdf', dashes: [14, 8], phase: 4 }),
  ]
  const o = {
    kind,
    id: 'a' + i + j,
    x: 38 + j * 220,
    y: 30 + i * 163,
    w: 158,
    h: 95,
    rot: [0, 24, 80, -23][j],
    color: '#1E4991',
    stroke: '#223154',
    appearance: { paints: stack },
    ...(j >= 2 && kind !== 'path' ? { flipY: true } : {}),
  }
  if (kind === 'path')
    Object.assign(o, { d: 'M0 0H120V70H35Q0 57 0 25Z', matrix: [1 / 120, 0, 0, 1 / 70, 0, 0] })
  if (kind === 'rect') o.radius = 17
  return o
}
test('Rotation, reflection and nonuniform resizing keep the active paints, gradient and dash dimensions', async () => {
  for (const type of ['linear', 'radial', 'conical']) {
    const d = E.validate({
      name: 'Styles',
      w: 900,
      h: 534,
      things: ['rect', 'ellipse', 'path'].flatMap((kind, i) =>
        [0, 1, 2, 3].map((j) => shape(kind, i, j, type)),
      ),
    })
    const { data, report } = await E.writeAffinity(d)
    const next = await open(data)
    assert.equal(report.paintStacks, 12)
    assert.equal(report.gradientPaints, 12)
    assert.equal(report.totals.rendered, 0)
    assert.deepEqual(signature(next), signature(d))
    for (const o of next.things) {
      const stack = o.appearance.paints
      assert.equal(stack[0].side, 'outside')
      assert.equal(stack[3].side, 'inside')
      assert.ok(Math.abs(stack[3].phase - 4) < 0.001)
      assert.ok(Math.abs(stack[3].dashes[0] - 14) < 0.001)
      assert.ok(Math.abs(stack[1].stops[1][3] - 0.63) < 1e-5)
    }
    assert.ok((await error(d, next)) < 1.9, type)
    const back = await open((await E.writeAffinity(next)).data)
    assert.ok((await error(next, back)) < 0.01)
  }
})

test('Unpainted pens cannot steal the visibility flag or draw order of a later stroke', async () => {
  const red = [1, 0, 0, 1],
    blue = [0, 0, 1, 1]
  const layer = {
    type: 'rect',
    bounds: [20, 20, 160, 130],
    name: 'Stroke slots',
    paintStack: {
      fills: [[0.5, 0.5, 0.5, 1]],
      lines: [{}, { stroke: red, weight: 14 }, { stroke: blue, weight: 8 }],
      order: [3, 1, 0, 3],
      fill: 0,
      line: 1,
    },
  }
  const doc = await open(
    encodeDocument({ pages: [{ name: 'Slots', width: 220, height: 180, layers: [layer] }] }),
  )
  assert.deepEqual(signature(doc), [
    [
      ['stroke', 'solid', true, false],
      ['fill', 'solid', true, false],
      ['stroke', 'solid', false, true],
    ],
  ])
  assert.equal(paints(doc)[0].color.toLowerCase(), '#ff0000')
  assert.equal(paints(doc)[2].color.toLowerCase(), '#0000ff')
  const safe = await E.writeAffinity(doc)
  assert.equal(safe.report.hiddenPaints, 0)
  assert.equal(safe.report.paintEntries, 2)
  const next = await open(safe.data)
  assert.equal(paints(next).length, 2)
  assert.equal(await error(doc, next), 0)
})
test('The command server reports native paints, opt-in hidden content and rendered fallbacks', async () => {
  const a = new Map()
  const run = service(
    E,
    { read: async (k) => structuredClone(a.get(k)), write: async (r) => a.set(r.id, structuredClone(r)) },
    'http://127.0.0.1:4173',
  ).execute
  const o = shape('rect', 0, 0, 'conical')
  o.appearance.paints[2].hidden = true
  const d = { name: 'Ink', w: 280, h: 220, things: [o] }
  const { id } = await run('import_figure', { project: d })
  for (const includeHidden of [false, true]) {
    const out = await run('export_figure', { id, format: 'af', includeHidden })
    assert.equal(out.paintEntries, includeHidden ? 4 : 3)
    assert.equal(out.hiddenPaints, Number(includeHidden))
    assert.equal(out.paintStacks, 1)
    assert.equal(out.gradientPaints, 1)
    assert.equal(out.totals.rendered, 0)
  }
  o.appearance.paints[1].interpolation = 'oklab'
  const { report } = await E.writeAffinity(E.validate(d))
  assert.equal(report.paintEntries, 0)
  assert.equal(report.gradientPaints, 0)
  assert.equal(report.totals.rendered, 1)
})

test('The independent transparency sample keeps editable ramps and exactly the same colors on repeated saves', async () => {
  const name = readdirSync(dir).find((x) => x.startsWith('07') && x.endsWith('.af'))
  const sample = await open(readFileSync(new URL(name, dir)))
  sample.things = sample.things.filter((v) => v.appearance?.masks?.length)
  assert.equal(sample.things.length, 2)
  let d = sample
  for (let i = 0; i < 3; i++) {
    const { report, data } = await E.writeAffinity(d)
    assert.equal(report.transparencies, 2)
    assert.equal(report.transparencyStops, 4)
    assert.equal(report.totals.images, 0)
    d = await open(data)
    for (const o of d.things) {
      const m = o.appearance.masks[0]
      assert.equal(m.kind, 'radial')
      assert.equal(m.extend, true)
      assert.deepEqual(m.levels, [
        [0, 1, 0.5],
        [1, 0, 0.5],
      ])
    }
    assert.equal(await error(sample, d), 0)
  }
})

test('Fades follow rotation, flips, strength, bias, paint stacks, external strokes and intersecting paths', async () => {
  const things = ['rect', 'ellipse', 'path'].flatMap((kind, i) =>
    [0, 1, 2, 3].map((j) => {
      const v = shape(kind, i, j, 'linear')
      const m = {
        kind: j % 2 ? 'radial' : 'linear',
        start: [0.13, 0.28],
        end: [0.73, 0.79],
        levels: [
          [0, 0.96, 0.29],
          [0.3, 0.52, 0.62],
          [1, 0],
        ],
        opacity: j === 0 ? 1 : 0.76,
        invert: j >= 2,
        extend: true,
      }
      if (j % 2) m.radius = 0.82
      const clip = { kind: 'ellipse', x: 0.04, y: 0.05, w: 0.7, h: 0.86, angle: 18 }
      v.appearance.masks = j === 2 ? [clip, m] : j === 3 ? [m, clip] : [m]
      return v
    }),
  )
  const d = E.validate({ name: 'Visibility', w: 900, h: 548, things })
  const original = JSON.stringify(d)
  const { data, report } = await E.writeAffinity(d)
  assert.equal(JSON.stringify(d), original)
  assert.equal(report.transparencies, 12)
  assert.equal(report.transparencyStops, 36)
  assert.equal(report.totals.masks, 6)
  assert.equal(report.paintStacks, 12)
  assert.equal(report.totals.rendered, 0)
  const a = await open(data)
  assert.ok((await error(d, a, 900)) < 0.45)
  for (const [i, o] of a.things.entries()) {
    const real = o.appearance.masks.find((m) => m.levels)
    const source = things[i].appearance.masks.find((m) => m.levels)
    assert.equal(real.kind, source.kind)
    assert.equal(real.extend, true)
    for (const [j, [pos, visible, bias]] of real.levels.entries()) {
      const [x, y, t = 0.5] = source.levels[j]
      assert.ok(
        Math.abs(pos - x) < 1e-6 &&
          Math.abs(visible - (1 - source.opacity + source.opacity * (source.invert ? 1 - y : y))) < 1e-5,
      )
      assert.ok(Math.abs(bias - t) < 1e-5)
    }
  }
  const b = await E.writeAffinity(a)
  assert.equal(b.report.transparencies, 12)
  assert.equal(b.report.totals.rendered, 0)
  assert.ok((await error(a, await open(b.data), 900)) < 0.01)
})

test('MCP distinguishes bounded fades and layered contours from compositing fallbacks', async () => {
  const saved = new Map()
  const run = service(
    E,
    {
      write(r) {
        saved.set(r.id, structuredClone(r))
      },
      read(k) {
        return structuredClone(saved.get(k))
      },
    },
    'cellfolio://studio',
  ).execute
  const o = shape('rect', 0, 0, 'linear')
  const write = async (masks) => {
    const item = structuredClone(o)
    item.appearance.masks = masks
    const { id } = await run('import_figure', {
      project: { w: 360, h: 270, name: 'Visibility', things: [item] },
    })
    return run('export_figure', { id, format: 'af' })
  }
  const fade = { kind: 'linear' }
  const a = await write([fade])
  assert.equal(a.transparencies, 1)
  assert.equal(a.transparencyStops, 2)
  assert.equal(a.totals.rendered, 0)
  assert.equal(a.totals.masks, 1)
  const b = await write([{ ...fade, extend: true, opacity: 0.6, invert: true }])
  assert.equal(b.transparencies, 1)
  assert.equal(b.totals.masks, 0)
  for (const masks of [
    [{ ...fade, opacity: 0.8 }],
    [{ ...fade, feather: 4 }],
    [{ ...fade, interpolation: 'step' }],
    [{ kind: 'radial', spread: 'reflect' }],
    ...['diamond', 'square', 'mirror', 'spiral'].map((kind) => [{ kind, resolution: 86 }]),
    [fade, fade],
    [fade, { kind: 'ellipse', combine: 'subtract' }],
  ]) {
    const c = await write(masks)
    assert.equal(c.transparencies, 0)
    assert.match(c.notes.join(' '), /fade uses rendered pixels/)
    assert.equal(c.totals.rendered, 1)
  }
})

test('Straight alpha in rendered tiles prevents darkening when a layered file is reopened', async () => {
  const opacity = [0.1, 0.3, 0.5, 0.75, 1]
  const d = E.validate({
    name: 'Coverage',
    w: 640,
    h: 480,
    things: opacity.map((value, i) => ({
      id: 'fill' + i,
      kind: 'rect',
      x: 10 + i * 120,
      y: 20,
      w: 104,
      h: 270,
      color: '#ee8800',
      opacity: value,
    })),
  })
  const sample = async (doc) => {
    const { pixels: p } = await G.pixels(doc, 640, true)
    return opacity.map((_, i) => [...p.slice((20 + i * 120 + 640 * 60) * 4, (21 + i * 120 + 640 * 60) * 4)])
  }
  const original = await sample(d)
  let current = d
  for (let i = 0; i < 3; i++) {
    const { data } = await E.writeAffinity(current, { flatten: true, transparent: true, ratio: 1 })
    current = await open(data)
    assert.deepEqual(await sample(current), original)
  }
})
test('Conical transparency keeps its slanted second axis and opacity through two layered saves', async () => {
  const things = Array.from({ length: 4 }, (_, j) => {
    const o = shape('rect', 0, j, 'linear')
    o.appearance.masks = [
      {
        kind: 'conical',
        start: [0.44, 0.36],
        end: [0.69, 0.75],
        aspect: 0.93 + j * 0.13,
        shear: j * 14 - 17,
        reverse: !!(j % 2),
        extend: true,
        invert: j >= 2,
        opacity: 0.8,
        levels: [
          [0, 0.96, 0.29],
          [0.3, 0.52, 0.62],
          [1, 0],
        ],
      },
    ]
    return o
  })
  const d = E.validate({ name: 'Fan', w: 900, h: 290, things })
  let copy = d
  for (let step = 0; step < 2; step++) {
    const { data, report } = await E.writeAffinity(copy)
    assert.equal(report.totals.rendered, 0)
    assert.equal(report.transparencies, 4)
    assert.equal(report.transparencyStops, 12)
    copy = await open(data)
    for (const [i, o] of copy.things.entries()) {
      const m = o.appearance.masks[0],
        src = things[i].appearance.masks[0]
      assert.equal(m.kind, 'conical')
      // A transformed shape can reopen as a curve with new bounds. Compare
      // all three handles on the page rather than in the old local box.
      const handles = (item, field) => {
        const a = (item.rot * Math.PI) / 180
        return [
          field.start,
          field.end,
          E.author.Appearance.FieldPaint.crossAxis({ ...field, type: field.kind }),
        ].flatMap(([s, t]) => {
          const x = (s - 0.5) * item.w,
            y = (t - 0.5) * item.h * (item.flipY ? -1 : 1)
          return [
            item.x + item.w / 2 + x * Math.cos(a) - y * Math.sin(a),
            item.y + item.h / 2 + x * Math.sin(a) + y * Math.cos(a),
          ]
        })
      }
      const expected = handles(things[i], src)
      for (const [j, coord] of handles(o, m).entries()) assert.ok(Math.abs(coord - expected[j]) < 0.0001)
    }
    assert.ok((await error(d, copy, 900)) < 0.7)
  }
})
