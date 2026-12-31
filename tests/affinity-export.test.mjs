import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import { engine as E } from '../scripts/common.mjs'
import { service, handle } from '../server/api.mjs'
import { readVector } from '../scripts/affinity/vector.mjs'
import { DOMParser } from '@xmldom/xmldom'

const A = E.author.AffinityDocuments
const example = (key) =>
  E.validate(JSON.parse(readFileSync(new URL('../examples/' + key + '.cellfolio', import.meta.url))))
const read = async (data) => E.readAffinity({ name: 'Cellfolio.af', bytes: data.toString('base64') })
const all = (nodes) => nodes.flatMap((v) => [v, ...all(v.children || [])])
const simple = {
  name: 'Figure',
  w: 480,
  h: 300,
  printWidth: 127,
  things: [
    {
      id: 'canvas',
      kind: 'rect',
      x: 10,
      y: 15,
      w: 420,
      h: 210,
      radius: 12,
      color: '#EEFBFF',
      locked: true,
      layerName: 'Panel',
    },
    {
      id: 'signal',
      kind: 'ellipse',
      x: 55,
      y: 60,
      w: 110,
      h: 130,
      rot: 27,
      stroke: '#404B98',
      color: '#A782DF',
      weight: 5,
      opacity: 0.6,
      layerName: 'Area',
      blend: 'multiply',
      shadow: { x: -3, y: 9, blur: 2, color: '#5869D4', opacity: 0.8 },
    },
    {
      id: 'title',
      kind: 'text',
      x: 208,
      y: 74,
      w: 180,
      h: 25,
      text: 'Δ signal • 2',
      family: 'Arial',
      color: '#1B1F42',
      fs: 20,
      align: 'start',
      runs: [
        [0, 1, 1],
        [1, 12, 2],
      ],
    },
    {
      id: 'private',
      kind: 'text',
      x: 15,
      y: 125,
      w: 45,
      h: 25,
      text: 'Omitted title',
      hidden: true,
      fs: 19,
      color: '#332255',
    },
  ],
}
const bytes = (data) => inflateSync(data.subarray(76), { maxOutputLength: 5e6 })
const origin = 'http://127.0.0.1:4173'
const fileStore = () => {
  const a = new Map()
  return {
    read: async (k) => structuredClone(a.get(k)),
    write: async (r) => a.set(r.id, structuredClone(r)),
  }
}

test('Standalone Affinity file carries independent named shapes, text, transforms and explicit credits', async () => {
  const p = { ...simple, importCredit: 'A. Artist & B. Maker <original>' }
  const { data, report } = await E.writeAffinity(p)
  assert.equal(data.readUInt32BE(), 0x00ff4b41)
  assert.equal(data.readUInt16LE(4), 12)
  assert.equal(bytes(data).readUInt32BE(), 0x00ff4b53)
  assert.ok(!bytes(data).includes('Omitted title'))
  assert.deepEqual(report.totals, {
    shapes: 2,
    curves: 0,
    labels: 1,
    groups: 0,
    images: 0,
    masks: 0,
    rendered: 0,
  })
  const r = await read(data)
  assert.equal(r.dpi, 96)
  assert.deepEqual(r.warnings, [])
  assert.equal(r.artworkCredits, p.importCredit)
  assert.equal(r.spreads[0].name, p.name)
  assert.ok(r.preview.data.startsWith('iVBOR'))
  const [rect, oval, label] = r.spreads[0].nodes
  assert.equal(rect.tag, 'ShpN')
  assert.equal(rect.name, 'Panel')
  assert.equal(rect.locked, true)
  assert.equal(rect.path[0].curves.length, 8)
  assert.equal(oval.drawing.type, 'ShpE')
  assert.equal(oval.blend, 'Multiply')
  assert.equal(oval.effects[0].type, 'shadow')
  assert.equal(oval.effects[0].radius, 4)
  assert.ok(Math.abs(oval.opacity - 0.6) < 1e-6)
  assert.equal(label.tag, 'TxtA')
  assert.deepEqual(
    label.runs.map((r) => [r.text, r.italic, r.weight]),
    [
      ['Δ', false, 700],
      [' signal • 2', true, 400],
    ],
  )
  const restored = E.validate(A.convert(r, 'Saved.af').project)
  assert.equal(restored.importCredit, p.importCredit)
  assert.equal(restored.things.length, 3)
  assert.equal(restored.things[2].family, 'Arial')
  assert.equal(restored.artboards[0].name, p.name)
  const hidden = await read((await E.writeAffinity(simple, { includeHidden: true })).data)
  assert.equal(hidden.spreads[0].nodes.at(-1).visible, false)
  const flat = await read((await E.writeAffinity(simple, { flatten: true, ratio: 0.5 })).data)
  assert.equal(flat.spreads[0].nodes.length, 1)
  assert.equal(flat.spreads[0].nodes[0].image.width, 240)
})
test('Scientific samples retain editable plots, icon parts and brush marks with separate pixel layers', async () => {
  const renderer = E.graphics()
  for (const key of [
    'figure-assembly',
    'cell-pair',
    'dna-brushes',
    'antibody-parts',
    'icon-parts',
    'solid-blocks',
    'vesicle',
  ]) {
    const p = example(key)
    const { data, report } = await E.writeAffinity(p)
    assert.equal(report.totals.rendered, 0, key)
    assert.equal(report.totals.images, key === 'cell-pair' ? 1 : 0)
    assert.ok(report.totals.labels >= 2)
    assert.ok(report.totals.curves > 10)
    const raw = await read(data)
    assert.deepEqual(raw.warnings, [])
    const list = all(raw.spreads[0].nodes)
    assert.equal(list.filter((o) => o.kind === 'text').length, report.totals.labels)
    if (key === 'cell-pair') {
      assert.equal(report.totals.masks, 1)
      assert.ok(list.some((v) => v.mask))
      assert.equal(list.filter((n) => n.kind === 'image').length, 1)
    }
    const doc = E.validate(A.convert(raw, key).project)
    const [a, b] = await Promise.all([renderer.pixels(p, 660, false), renderer.pixels(doc, 660, false)])
    assert.equal(a.width, b.width)
    assert.equal(a.height, b.height)
    let delta = 0
    for (let i = 0; i < a.pixels.length; i++) delta += Math.abs(a.pixels[i] - b.pixels[i])
    assert.ok(delta / a.pixels.length < 1.6, key + ' changed more than expected.')
  }
})
test('Local MCP and the desktop endpoint return the same native format and reject unsupported inputs', async () => {
  const store = fileStore(),
    api = service(E, store, origin)
  const added = await api.execute('import_figure', { project: simple })
  const request = {
    name: 'export_figure',
    arguments: { id: added.id, format: 'af', selection: ['title'], padding: 5 },
  }
  const result = (await api.rpc({ id: 1, method: 'tools/call', params: request })).result
  assert.ok(!result.isError, JSON.stringify(result.content[0]).slice(0, 320))
  const cf = result.content.find((c) => c.type === 'resource').resource
  assert.match(cf.uri, /\.af$/)
  assert.equal(cf.mimeType, 'application/x-affinity')
  const item = (await read(Buffer.from(cf.blob, 'base64'))).spreads[0]
  assert.deepEqual(item.bounds, [0, 0, 190, 35])
  assert.equal(item.nodes.length, 1)
  assert.equal(item.nodes[0].kind, 'text')
  const submit = (body, from = origin) =>
    handle(
      new Request(origin + '/api/affinity-document', {
        method: 'POST',
        headers: { origin: from, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
      E,
      store,
      origin,
    )
  const arg = { op: 'export', project: simple, options: { transparent: true, ratio: 1 } }
  const response = await submit(arg)
  assert.equal(response.status, 200)
  const full = await response.json()
  const raw = await read(Buffer.from(full.bytes, 'base64'))
  assert.equal(raw.spreads[0].transparent, true)
  assert.equal((await submit({ ...arg, path: '/tmp/file' })).status, 400)
  assert.equal((await submit(arg, 'https://example.com')).status, 403)
  await assert.rejects(E.writeAffinity(simple, {}, AbortSignal.abort()), /cancelled/)
  for (const options of [
    { selection: [] },
    { selection: ['no-such-object'] },
    { board: 'not-real' },
    { flatten: true, includeHidden: true },
    { ratio: 0 },
    { ratio: 12 },
    { path: '/tmp/test' },
    { boards: ['other'], board: 'one' },
  ]) {
    await assert.rejects(E.writeAffinity(simple, options))
  }
  const scope = E.author.PathStudio.scope()
  for (const bad of [
    '<!DOCTYPE svg><svg/>',
    '<svg><use href="https://invalid.example"/></svg>',
    '<svg><g id="a"><use href="#a"/></g></svg>',
    '<svg><image href="file:///tmp/invalid"/></svg>',
  ]) {
    assert.throws(() => readVector(bad, DOMParser, scope, 60, 60))
  }
})

test('Keep editable shadows, glows, outlines, overlays and lighting in order through a second export', async () => {
  const effects = [
    { kind: 'shadow', x: 10, y: -7 },
    { kind: 'glow', blur: 4.1 },
    { kind: 'innerGlow' },
    { kind: 'innerShadow', y: 7 },
    { kind: 'outline', width: 3.3, side: 'inside' },
    { kind: 'blur' },
    { kind: 'color', blend: 'multiply' },
    { kind: 'bevel', depth: 6, lightOpacity: 0.9, angle: 21 },
    { kind: 'emboss', light: '#673bd1', angle: -19 },
  ].map((e) => ({ ...e, name: e.kind, color: '#d09832', opacity: 0.67 }))
  let doc = E.validate({
    name: 'Trial',
    w: 880,
    h: 560,
    things: [
      ...[...effects, null].map((e, i) => ({
        id: 's' + i,
        kind: 'ellipse',
        layerName: 'Layer' + i,
        x: 35 + (i % 5) * 168,
        y: 45 + Math.floor(i / 5) * 218,
        w: 114,
        h: 123,
        color: '#71b7bd',
        appearance: { effects: e ? [e] : effects.slice(0, 4) },
      })),
      {
        ...simple.things[2],
        y: 498,
        layerName: 'Caption',
        appearance: {
          effects: [effects[0], { ...effects[1], hidden: true }, { ...effects[2], opacity: 0 }],
        },
      },
    ],
  })
  for (let round = 0; round < 2; round++) {
    const { data, report } = await E.writeAffinity(doc)
    assert.equal(report.liveEffects, 14)
    assert.equal(report.totals.images, 0)
    assert.equal(report.totals.labels, 1)
    const source = await read(data)
    assert.deepEqual(source.warnings, [])
    doc = E.validate(A.convert(source, 'back.af').project)
    const layer = (i) => doc.things.find((o) => o.layerName === 'Layer' + i).appearance.effects
    for (const [i, e] of effects.entries()) {
      const [v] = layer(i)
      assert.equal(v.kind, e.kind)
      assert.ok(Math.abs(v.opacity - e.opacity) < 1e-6)
      if (e.kind !== 'blur') assert.equal(v.color.toLowerCase(), e.color)
      for (const k of ['angle', 'x', 'y', 'width', 'blur', 'lightOpacity', 'depth'])
        if (e[k] != null) assert.ok(Math.abs(v[k] - e[k]) < 1e-6, e.kind + ' ' + k)
      if (e.blend) assert.equal(v.blend, e.blend)
      if (e.light) assert.equal(v.light.toLowerCase(), e.light)
      if (e.side) assert.equal(v.side, e.side)
    }
    assert.deepEqual(
      layer(9).map((v) => v.kind),
      ['shadow', 'glow', 'innerGlow', 'innerShadow'],
    )
    assert.equal(doc.things.find((o) => o.kind === 'text').appearance.effects.length, 1)
  }
})
test('Keep a mixed stack together, count toolbar effects only on exported layers and honor flatten', async () => {
  const doc = E.validate({
    ...simple,
    things: [
      {
        ...simple.things[0],
        appearance: { effects: [{ kind: 'glow' }, { kind: 'shadow', spread: 5 }, { kind: 'bevel' }] },
      },
      simple.things[1],
    ],
  })
  const { report, data } = await E.writeAffinity(doc)
  assert.equal(report.liveEffects, 1)
  assert.equal(report.totals.rendered, 1)
  assert.ok(report.notes.some((n) => n.includes('effect stack')))
  const next = E.validate(A.convert(await read(data), 'back.af').project)
  assert.ok(next.things.some((o) => o.kind === 'image' && !o.appearance?.effects?.length))
  assert.equal((await E.writeAffinity(doc, { flatten: true })).report.liveEffects, 0)
})

test('Export keeps the full rendered result of a range-limited adjustment', async () => {
  const doc = E.validate({
    ...simple,
    things: [
      {
        ...simple.things[0],
        appearance: { effects: [{ kind: 'curves', range: { channel: 'red', low: 0.4 } }] },
      },
    ],
  })
  const { report, data } = await E.writeAffinity(doc)
  assert.equal(report.totals.rendered, 1)
  assert.ok(report.notes.some((t) => t.includes('effect stack')))
  const next = E.validate(A.convert(await read(data), 'back.af').project)
  assert.equal(next.things[0].kind, 'image')
  assert.ok(!next.things[0].appearance?.effects)
})
