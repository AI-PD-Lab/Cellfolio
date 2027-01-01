import test from 'node:test'
import { service } from '../server/api.mjs'
import { engine as E } from '../scripts/common.mjs'
import assert from 'node:assert/strict'
const A = E.author,
  V = A.VectorArtwork
const page = { name: 'Dense artwork', w: 600, h: 400, things: [] },
  initial = E.validate({
    ...page,
    things: Array.from({ length: 6 }, (_, i) => ({
      id: 's' + i,
      kind: ['path', 'rect', 'ellipse'][i % 3],
      x: 20 + 92 * i,
      y: 100 + 18 * i,
      w: 82,
      h: 132,
      rot: -42 + 13 * i,
      opacity: 0.87,
      layerName: 'Part ' + (i + 1),
      color: i % 2 ? '#ee8c22' : '#7563d4',
      stroke: '#27324c',
      weight: 3,
      cap: 'round',
      join: 'round',
      d: 'M0 0L45 40 L82 132 L0 68Z',
      matrix: [1 / 82, 0, 0, 1 / 132, 0, 0],
    })),
  })
const action = (doc, options, ids) =>
  A.edit(doc, [{ op: 'partSet', ids: ids ?? doc.things.map((o) => o.id), options }]).doc

const render = async (d) => (await E.graphics().pixels(d, 1200, false)).pixels
const checkPixels = async (first, ...others) => {
  const base = await render(first)
  for (const d of others) {
    const pixels = await render(d)
    assert.equal(base.length, pixels.length)
    let sum = 0,
      peak = 0
    // A native path recalculates its transform relative to a new bounding
    // box. Account for rounding at subpixel edges after that conversion.
    for (let i = 0; i < base.length; i++) {
      const delta = Math.abs(base[i] - pixels[i])
      sum += delta
      peak = Math.max(peak, delta)
    }
    assert.ok(
      sum / base.length < 0.001 && peak <= 15,
      'Mean and peak channel change ' + [sum / base.length, peak].join(', '),
    )
  }
}
const file = async (d) => {
  const { data, report } = await E.writeAffinity(d)
  assert.equal(report.totals.rendered, 0)
  return { name: 'Curves.af', bytes: data.toString('base64') }
}
const read = async (doc, curves = 'auto') => {
  const raw = await E.readAffinity(await file(doc))
  const out = A.AffinityDocuments.convert(raw, 'Test.af', { curves })
  return E.validate(out.project)
}
test('Shapes and rotated paths keep their drawing order and pixels when combined, expanded or separated in place', async () => {
  const packed = action(initial, { action: 'combine', name: 'Overlap' }),
    o = packed.things[0]
  assert.equal(o.vector.paths.length, 6)
  assert.equal(o.layerName, 'Overlap')
  assert.equal(o.id, 's0')
  assert.equal(o.src, undefined)
  const fully = action(packed, { action: 'expand' }),
    some = action(packed, { action: 'expand', slots: [1, 3] })
  assert.ok(fully.things.every((o) => o.kind === 'path'))
  assert.deepEqual(
    fully.things.map((o) => o.layerName),
    initial.things.map((o) => o.layerName),
  )
  assert.deepEqual(
    some.things.map((o) => o.vector?.paths.length || o.kind),
    [1, 'path', 1, 'path', 2],
  )
  await checkPixels(initial, packed, fully, some, E.validate(JSON.parse(JSON.stringify(packed))))
  const copy = action(initial, { action: 'combine', keep: true })
  assert.equal(copy.things.length, 7)
  assert.deepEqual(copy.things.slice(0, 6), initial.things)
  const selected = action(copy, { action: 'expand', keep: true, slots: [0] }, [copy.things.at(-1).id])
  assert.equal(selected.things.length, 8)
  assert.equal(selected.things.at(-1).layerName, 'Part 1')
})
test('Part overrides, reflections, rotation and nonuniform resizing survive release to native paths', async () => {
  const packed = action(initial, { action: 'combine' })
  const o = packed.things[0]
  Object.assign(o, {
    x: 40,
    y: 40,
    w: 418,
    h: 286,
    flip: true,
    flipY: true,
    rot: 14,
    parts: {
      0: { stroke: '#137b85', weight: 5, opacity: 0.78, matrix: [1.2, 0, 0, 0.8, -1, 5] },
      1: { name: 'Filled', fill: '#236a98', hidden: true },
      2: { dash: 'dash', stroke: '#c83047' },
      3: { d: 'M45 42L72 112 L48 76Z', locked: true },
      4: { weight: 7, stroke: 'none' },
      5: { fill: 'none' },
    },
  })
  const doc = E.validate(packed)
  const released = action(doc, { action: 'expand' })
  assert.equal(released.things[1].layerName, 'Filled')
  assert.equal(released.things[1].hidden, true)
  assert.equal(released.things[3].locked, true)
  assert.equal(released.things[2].appearance.paints.at(-1).dashes.length, 2)
  assert.equal(released.things[5].noFill, true)
  const partial = action(doc, { action: 'expand', slots: [0, 1] })
  assert.equal(partial.things[2].parts[1].locked, true)
  await checkPixels(doc, released, partial)
})
test('A converted image can be unpacked to separate editable curves', async () => {
  const vector = {
    w: 100,
    h: 100,
    ink: '#222222',
    outline: 1,
    layers: [
      ['#11aa88', 'M5 5L98 5L92 40Z'],
      ['#ffee88', 'M50 50L80 50L30 90Z'],
    ],
  }
  const src = 'data:image/png;base64,AAAA'
  const doc = E.validate({
    ...page,
    things: [{ id: 'sample', x: 10, y: 15, w: 200, h: 200, kind: 'image', src, vector }],
  })
  const released = action(doc, { action: 'expand' })
  assert.equal(released.things.length, 2)
  assert.equal(released.things[0].stroke, vector.ink)
  assert.equal(released.things[1].color, '#ffee88')
  await checkPixels(doc, released)
})
test('The automatic policy leaves small drawings alone and folds only neighboring compatible paths', () => {
  const rows = Array.from({ length: 1960 }, (_, i) => ({ ...initial.things[0], id: 'l' + i }))
  rows[100] = { ...rows[100], appearance: { effects: [{ kind: 'invert' }] } }
  rows[512] = { ...rows[512], kind: 'text', text: 'Title' }
  for (let i = 910; i < rows.length; i++) rows[i].group = 'second'
  const { things, parts, layers } = V.compact(rows)
  assert.equal(parts, 1958)
  assert.equal(layers, 4)
  assert.equal(things[1].appearance.effects[0].kind, 'invert')
  assert.equal(things[3].text, 'Title')
  assert.equal(things.at(-1).group, 'second')
  assert.equal(V.compact(rows, 'layers').things.length, 1960)
  assert.equal(V.compact(rows.slice(0, 100)).things.length, 100)
  assert.equal(V.compact(rows.slice(0, 100), 'parts').things.length, 1)
  assert.throws(() => V.compact(rows, 'change'))
  assert.throws(() => action(initial, { action: 'combine' }, ['s0', 's3']), /adjacent/)
  const live = structuredClone(initial)
  live.things[1].appearance = { effects: [{ kind: 'invert' }] }
  assert.throws(() => action(live, { action: 'combine' }), /solid paint/)
  const extra = action(initial, { action: 'combine' })
  extra.things[0].partSets = [{ name: 'Test', slots: [0, 1] }]
  assert.throws(() => action(extra, { action: 'expand' }), /saved part sets/)
  assert.equal(action(extra, { action: 'expand', name: 'Test', keep: true }).things.length, 3)
})
test('Vector asset geometry, transforms, paints and names cannot inject markup or exceed drawing limits', () => {
  const sample = action(initial, { action: 'combine' })
  for (const bad of [
    { matrix: [1, 0, 0, 1, 1e12, 0] },
    { matrix: [1, 0, 0, 1, NaN, 0] },
    { fill: 'url(bad)' },
    { stroke: '"></path>' },
    { cap: '" loop="x' },
    { d: 'M0 0"/> <script>' },
    { width: -3 },
    { dashes: [0, 0] },
    { name: 'x\nx' },
  ]) {
    const copy = structuredClone(sample)
    Object.assign(copy.things[0].vector.paths[0], bad)
    assert.throws(() => E.validate(copy))
  }
  const safe = structuredClone(sample)
  safe.things[0].vector.paths[1].name = '"/><image>'
  assert.doesNotMatch(V.markup(E.validate(safe).things[0].vector), /<image>/)
  const mixed = structuredClone(sample)
  mixed.things[0].src = 'data:image/png;base64,AAAA'
  assert.throws(() => E.validate(mixed))
})
test('Layered files preserve all nine cap and join combinations and mixed line styles', async () => {
  const shape = (i, cap, join) => ({
    ...initial.things[0],
    id: 'C' + i,
    opacity: 1,
    rot: 0,
    x: 40 + (i % 3) * 130,
    y: 20 + Math.floor(i / 3) * 118,
    h: 100,
    d: 'M5 15L30 86L80 12',
    matrix: [1 / 82, 0, 0, 0.01, 0, 0],
    weight: 6,
    cap,
    join,
    noFill: true,
    layerName: 'Ends ' + i,
    ...(i % 2 ? { dashes: [8, 3] } : {}),
  })
  const rows = ['butt', 'square', 'round'].flatMap((cap, i) =>
    ['round', 'miter', 'bevel'].map((join, j) => shape(i * 3 + j, cap, join)),
  )
  const doc = E.validate({ ...page, things: rows })
  const packed = await read(doc, 'parts')
  assert.equal(packed.things.length, 1)
  const reopened = await read(packed, 'layers')
  assert.equal(reopened.things.length, 9)
  for (const [i, t] of reopened.things.entries()) {
    const p = t.appearance.paints.at(-1)
    assert.equal(p.cap, rows[i].cap)
    assert.equal(p.join, rows[i].join)
    assert.equal(!!p.dashes, !!rows[i].dashes)
  }
})
test('MCP imports a dense example without pixel conversion and can release part ranges, inspect and edit them', async () => {
  const records = new Map()
  const run = service(
    E,
    { write: (r) => records.set(r.id, structuredClone(r)), read: (k) => structuredClone(records.get(k)) },
    'http://127.0.0.1:4173',
  ).execute
  const source = await E.readExample('volume-views')
  const payload = await file(source)
  await assert.rejects(run('import_af', { file: payload, curves: 'layers' }), /1,500 layers/)
  assert.equal(records.size, 0)
  const out = await run('import_af', { file: payload, curves: 'auto' })
  assert.ok(out.pages[0].counts.parts > 1500)
  const doc = records.get(out.id).doc
  assert.equal(doc.things.filter((o) => o.kind === 'text').length, 14)
  const o = doc.things.find((o) => o.vector?.paths.length > 500)
  const inspect = await run('inspect_artwork', { id: out.id, object: o.id, limit: 2, paths: true })
  assert.equal(inspect.total, o.vector.paths.length)
  const changed = await run('edit_figure', {
    id: out.id,
    commands: [
      { op: 'parts', ids: [o.id], options: { edits: { 1: { stroke: '#a15c21' } } } },
      { op: 'partSet', ids: [o.id], options: { action: 'expand', slots: [1, 2, 3] } },
    ],
  })
  assert.equal(changed.selection.length, 3)
  assert.equal(
    records.get(changed.id).doc.things.find((o) => o.id === changed.selection[0]).stroke,
    '#a15c21',
  )
  const exported = await read(records.get(changed.id).doc)
  assert.equal(exported.things.filter((o) => o.kind === 'text').length, 14)
  assert.ok(exported.things.every((o) => !o.src))
})
test('Packed vector gradients use layer-local identifiers, survive edits and recover original stops', async () => {
  const inputs = structuredClone(initial)
  for (const [i, o] of inputs.things.entries()) {
    o.appearance = {
      paints: [
        {
          kind: 'fill',
          type: i % 2 ? 'linear' : 'radial',
          radius: 0.65,
          interpolation: 'oklab',
          stops: [
            [0, '#dfa345', 1, 0.29],
            [0.5, '#feb9a4', 0.8],
            [1, '#625def'],
          ],
        },
        {
          kind: 'stroke',
          type: 'linear',
          width: 4,
          opacity: 0.8,
          cap: 'square',
          stops: [
            [0, '#8baa39'],
            [1, '#e9003d'],
          ],
        },
      ],
    }
  }
  const plain = E.validate(inputs),
    packed = action(plain, { action: 'combine' })
  const o = packed.things[0]
  assert.equal(o.vector.paths[0].fillGradient.stops[0][3], 0.29)
  assert.equal(o.vector.paths[0].strokeGradient.type, 'linear')
  assert.equal(o.vector.paths[1].fillGradient.type, 'linear')
  const restored = action(packed, { action: 'expand' })
  assert.equal(restored.things[0].appearance.paints[0].interpolation, 'oklab')
  // Separate fill and stroke groups have an extra alpha rounding step
  // compared to the same paints on one path.
  const ref = await render(plain)
  await checkPixels(plain, restored)
  {
    const pixels = await render(packed)
    let max = 0,
      total = 0
    for (let i = 0; i < ref.length; i++) {
      const change = Math.abs(ref[i] - pixels[i])
      max = Math.max(max, change)
      total += change
    }
    assert.ok(total / ref.length < 0.02 && max <= 8, [total / ref.length, max].join(', '))
  }
  const dual = structuredClone(packed)
  dual.things.push({
    ...structuredClone(o),
    id: 'copy',
    parts: { 0: { fill: '#112233' }, 1: { stroke: '#332211' } },
  })
  const svg = await E.graphics().svg(E.validate(dual), true)
  const ids = [...svg.matchAll(/<(?:linear|radial)Gradient id="([^"]+)"/g)].map((t) => t[1])
  assert.equal(ids.length, 24)
  assert.equal(ids.length, new Set(ids).size)
  const revised = action(dual, { action: 'expand' }, ['copy'])
  assert.equal(revised.things[1].appearance.paints[0].type, 'solid')
  assert.equal(revised.things[1].appearance.paints[0].color, '#112233')
  assert.equal(revised.things[1].appearance.paints[1].type, 'linear')
  assert.equal(revised.things[2].appearance.paints[1].type, 'solid')
  for (const bad of [
    { type: 'tile' },
    { start: [1, Infinity] },
    { name: '<image>' },
    {
      stops: [
        [0, 'url(#id)'],
        [1, '#345678'],
      ],
    },
  ]) {
    const copy = structuredClone(packed)
    Object.assign(copy.things[0].vector.paths[0].fillGradient, bad)
    assert.throws(() => E.validate(copy))
  }
})
