import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import { engine as E } from '../scripts/common.mjs'
import { service, handle } from '../server/api.mjs'
import { readVector } from '../scripts/affinity/vector.mjs'
import { DOMParser } from '@xmldom/xmldom'

import { pictureFile } from './affinity-input.mjs'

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

// Preserve blank paragraphs, multiple spaces and explicit paragraph formatting
// even when the words originally spanned several display lines or columns.
test('A multiline legend reopens as one reflowable column frame with distinct paragraphs and fonts', async () => {
  const T = E.author.TypeLayout
  const text =
    'Quantitative measurements\nPanel a. Paired signal Δ and reference (µm)  at 25 °C over 45 frames.\n\nPanel b. Individual traces and the mean of three wells.'
  const i = text.indexOf('\n') + 1,
    j = text.indexOf('Panel b.'),
    k = text.indexOf('reference')
  const p = {
    name: 'Frame test',
    w: 720,
    h: 460,
    things: [
      {
        id: 'caption',
        layerName: 'Legend',
        kind: 'text',
        x: 60,
        y: 70,
        w: 590,
        h: 190,
        fs: 19,
        color: '#194162',
        rot: -3,
        leading: 1.28,
        align: 'start',
        text,
        glyphWidth: 96,
        typeset: {
          mode: 'frame',
          vertical: 'top',
          font: 'sans',
          columns: 2,
          gutter: 20,
          paraGap: 8,
          marks: [
            { start: 0, end: i, style: { font: 'serif', color: '#003D41', tracking: 0.02 } },
            {
              start: i,
              end: j,
              style: {
                paragraph: {
                  em: 19,
                  values: {
                    indent: 8,
                    before: 6,
                    left: 8,
                    right: 5,
                    leading: 1.45,
                    paraGap: 4,
                    align: 'end',
                  },
                },
              },
            },
            {
              start: j,
              end: text.length,
              style: { paragraph: { em: 19, values: { align: 'middle' } }, strike: true },
            },
          ],
        },
        runs: [
          [0, i, 1],
          [i, k, 0],
          [k, k + 9, 2],
          [k + 9, text.length, 0],
        ],
      },
    ],
  }
  let doc = E.validate(p)
  const expected = T.layout(doc.things[0])
  for (let pass = 0; pass < 2; pass++) {
    const { report, data } = await E.writeAffinity(doc)
    assert.equal(report.textFrames, 1)
    assert.equal(report.lineFrames, 0)
    assert.equal(report.totals.labels, 1)
    assert.equal(report.totals.rendered, 0)
    const raw = await read(data)
    assert.deepEqual(raw.warnings, [])
    const [frame] = raw.spreads[0].nodes
    assert.equal(frame.tag, 'TxtF')
    assert.equal(frame.columns, 2)
    assert.equal(frame.runs.find((r) => r.text === 'reference').paragraph.before, 6)
    assert.equal(frame.runs.find((r) => r.text === 'reference').paragraph.left, 8)
    assert.equal(frame.runs.at(-1).paragraph.align, 'Center')
    doc = E.validate(A.convert(raw, 'Caption').project)
    assert.equal(doc.things.length, 1)
    const [o] = doc.things
    assert.equal(o.text, text)
    assert.equal(o.typeset.columns, 2)
    assert.equal(o.rot, -3)
    assert.ok(Math.abs(o.typeset.gutter - 20) < 1e-5)
    assert.equal(o.glyphWidth, 96)
    const result = T.layout(o)
    assert.equal(result.overflow, false)
    assert.equal(result.glyphs.length, expected.glyphs.length)
    result.glyphs.forEach((g, i) => {
      const h = expected.glyphs[i]
      for (const field of ['x', 'y', 'fs', 'width', 'extra'])
        assert.ok(Math.abs(g[field] - h[field]) < 1e-5, field + ' at ' + i)
      for (const field of ['c', 'font', 'bold', 'italic', 'color', 'strike'])
        assert.equal(g[field], h[field], field + ' at ' + i)
    })
  }
  doc.things[0].w += 90
  assert.ok(T.layout(doc.things[0]).rows < expected.rows)
})
test('Keep full visible paragraphs, never encode hidden overflow in a frame', async () => {
  const text = 'First row\nSecond row\nThird row'
  const box = {
    kind: 'text',
    x: 10,
    y: 15,
    w: 240,
    h: 120,
    fs: 18,
    color: '#112233',
    text,
    typeset: { mode: 'frame', padding: 8, clip: true, vertical: 'middle' },
  }
  const save = async (o) => E.writeAffinity({ ...simple, things: [{ id: 'type', ...o }] })
  const store = fileStore()
  const api = service(E, store, origin)
  const { id } = await api.execute('import_figure', {
    project: { ...simple, things: [{ id: 'type', ...box }] },
  })
  const options = { id, format: 'af' }
  const lines = await api.execute('export_figure', { ...options, textMode: 'lines' })
  assert.equal(lines.textFrames, 0)
  assert.equal(lines.lineFrames, 1)
  assert.equal(lines.totals.labels, 3)
  await assert.rejects(
    api.execute('export_figure', { ...options, textMode: 'frames', outlineType: true }),
    /single mode/,
  )
  await assert.rejects(api.execute('export_figure', { ...options, textMode: 'other' }))
  const a = await save(box)
  assert.equal(a.report.textFrames, 1)
  const doc = E.validate(A.convert(await read(a.data), 'Box').project)
  assert.equal(doc.things[0].text, text)
  assert.equal(doc.things[0].w, 224)
  assert.ok(a.report.notes.some((n) => n.includes('inner writing area')))
  const b = await save({ ...box, h: 46, typeset: { ...box.typeset, vertical: 'top' } })
  assert.equal(b.report.textFrames, 0)
  const raw = await read(b.data)
  assert.ok(!JSON.stringify(raw.spreads).includes('Third row'))
  const c = await save({ ...box, typeset: { ...box.typeset, list: 'number' } })
  assert.equal(c.report.textFrames, 0)
  assert.equal(c.report.lineFrames, 1)
  const outline = await E.writeAffinity({ ...simple, things: [box] }, { outlineType: true })
  assert.equal(outline.report.textFrames, 0)
  assert.equal(outline.report.totals.labels, 0)
  assert.ok(outline.report.totals.curves > 0)
})

test('Named source files are inert, relink by scope, and keep an empty frame at the missing placement', async () => {
  const { data, file, src } = await pictureFile()
  const store = fileStore(),
    run = service(E, store, origin).execute
  const raw = await read(data)
  const summary = await run('inspect_af', { file })
  assert.ok(!JSON.stringify(raw).includes('private'))
  assert.ok(!JSON.stringify(summary).includes('private'))
  const [example, target] = summary.assets
  assert.equal(example.name, 'Example.png')
  assert.equal(target.uses, 2)
  assert.equal(target.missing, 1)
  assert.equal(target.embedded, 1)
  assert.equal(target.relinked, 0)
  const open = async (opts) => {
    const result = await run('import_af', { file, dryRun: false, ...opts })
    const { doc } = await store.read(result.id)
    assert.ok(!JSON.stringify(doc).includes('private'))
    return { ...result, doc }
  }
  const original = await open({})
  const blank = original.doc.things[1]
  assert.equal(blank.kind, 'rect')
  assert.equal(blank.resource.name, 'Test.png')
  assert.equal(blank.picture.fit, 'contain')
  assert.equal(blank.src, undefined)
  assert.equal(original.pages[0].counts.missing, 1)
  const resources = [{ name: 'TEST.png', src }]
  const edited = await open({ resources })
  assert.equal(edited.assets[1].relinked, 1)
  assert.equal(edited.assets[1].embedded, 1)
  const replacement = edited.doc.things[1]
  assert.equal(replacement.kind, 'image')
  assert.equal(replacement.src, src)
  assert.equal(replacement.picture.fit, 'contain')
  for (const k of ['x', 'y', 'w', 'h', 'rot']) assert.equal(blank[k], replacement[k])
  assert.ok(edited.notes.some((n) => n.includes('different proportions')))
  const linked = await open({ resources, relink: 'linked' })
  assert.equal(linked.assets[1].relinked, 1)
  const replaced = await open({ resources, relink: 'all' })
  assert.equal(replaced.assets[1].relinked, 2)
  const other = await open({ resources: [{ name: 'Other.png', src }] })
  assert.equal(other.assets[1].missing, 1)
  assert.ok(other.notes.some((n) => n.includes('did not match')))
  for (const invalid of [
    [{ name: '../Test.png', src }],
    [{ name: 'Test.png', src: 'https://example.test/forbidden.png' }],
    [{ name: 'Test.png', src: src.replace('/png', '/jpeg') }],
    [{ name: 'Test.png', src: src.slice(0, -1) }],
    [{ name: 'Test.png', src: 'data:image/png;base64,aGVsbG8=' }],
    [{ name: 'Test.png', src, other: 1 }],
    [...resources, { name: 'test.png', src }],
  ]) {
    await assert.rejects(run('import_af', { file, resources: invalid }))
  }
  await assert.rejects(run('import_af', { file, resources, mode: 'preview' }))
  await assert.rejects(run('import_af', { file, resources, relink: 'other' }))
  const copy = structuredClone(raw)
  copy.spreads[0].nodes[2].assetLinked = true
  assert.equal(A.convert(copy, 'Fields', { resources, relink: 'linked' }).assets[1].relinked, 2)
  assert.equal(A.convert(copy, 'Fields', { resources }).assets[1].cached, 1)
})

test('Keeping original pictures is explicit and preserves bytes and editable vector crops over two writes', async () => {
  const { src, buffer } = await pictureFile()
  const o = {
    id: 'img',
    kind: 'image',
    layerName: 'Panel A',
    resource: { name: 'Cell field.png' },
    src,
    x: 34,
    y: 40,
    w: 176,
    h: 156,
    rot: 23,
    flip: true,
    crop: { shape: 'oval', x: 0, y: 0.07, w: 0.75, h: 0.88 },
  }
  const second = {
    ...o,
    id: 'img2',
    x: 248,
    rot: 0,
    flip: false,
    crop: undefined,
    picture: { shape: 'round', fit: 'cover', zoom: 1.04 },
  }
  const original = E.validate({ ...simple, things: [o, second] })
  const safe = await E.writeAffinity(original)
  assert.equal(safe.report.embeddedImages, 0)
  assert.ok(!safe.data.includes(buffer))
  await assert.rejects(E.writeAffinity(original, { embedImages: true, flatten: true }), /editable/)
  await assert.rejects(E.writeAffinity(original, { embedImages: 'true' }))
  const g = E.graphics()
  const expected = await g.pixels(original, 480, true)
  let doc = original
  for (let iteration = 0; iteration < 2; iteration++) {
    const { report, data } = await E.writeAffinity(doc, { embedImages: true })
    assert.equal(report.embeddedImages, 2)
    assert.equal(report.totals.images, 2)
    assert.ok(report.totals.masks >= 2)
    assert.ok(report.notes.some((n) => n.includes('metadata')))
    const result = A.convert(await read(data), 'Returned')
    assert.equal(result.assets.length, 1)
    assert.equal(result.assets[0].name, 'Cell field.png')
    assert.equal(result.assets[0].embedded, 2)
    doc = E.validate(result.project)
    assert.equal(doc.things.length, 2)
    for (const image of doc.things) {
      assert.equal(image.src, src)
      assert.equal(image.resource.name, 'Cell field.png')
      assert.ok(image.appearance.masks.length)
    }
    const actual = await g.pixels(doc, 480, true)
    let sum = 0
    assert.equal(actual.pixels.length, expected.pixels.length)
    for (let i = 0; i < actual.pixels.length; i++) sum += Math.abs(expected.pixels[i] - actual.pixels[i])
    assert.ok(sum / actual.pixels.length < 0.05)
  }
  const run = service(E, fileStore(), origin).execute
  const { id } = await run('import_figure', { project: original })
  const report = await run('export_figure', { id, format: 'af', embedImages: true })
  assert.equal(report.embeddedImages, 2)
  await assert.rejects(run('export_figure', { id, format: 'png', embedImages: true }))
})

test('Keep editable live blur between corrections and preserve source picture data, opacity and order', async () => {
  const { src } = await pictureFile()
  const effects = [
    { kind: 'invert' },
    { kind: 'blur', blur: 4.7, preserveAlpha: true, name: 'Edge softening', opacity: 0.68 },
    { kind: 'exposure', stopsEV: 1.75, workingGamma: 2.2, opacity: 0.9 },
    { kind: 'blur', blur: 2.6, preserveAlpha: false },
    { kind: 'shadow', blur: 5, color: '#381267' },
  ]
  let doc = E.validate({
    ...simple,
    things: [{ id: 'p', kind: 'image', src, x: 34, y: 40, w: 316, h: 225, appearance: { effects } }],
  })
  const g = E.graphics()
  const expected = await g.pixels(doc, 480, true)
  for (let i = 0; i < 2; i++) {
    const { report, data } = await E.writeAffinity(doc, { embedImages: true })
    assert.equal(report.embeddedImages, 1)
    assert.equal(report.liveAdjustments, 2)
    assert.equal(report.liveFilters, 2)
    assert.equal(report.liveEffects, 1)
    assert.equal(report.totals.rendered, 0)
    const raw = await read(data)
    assert.deepEqual(raw.warnings, [])
    const a = A.overview(raw)
    assert.equal(a.pages[0].counts.filter, 2)
    assert.equal(a.pages[0].counts.adjustment, 2)
    const c = A.convert(raw, 'Test.af')
    assert.equal(c.pages[0].counts.filter, 2)
    doc = E.validate(c.project)
    assert.equal(doc.things[0].src, src)
    const r = doc.things[0].appearance.effects
    assert.deepEqual(
      Array.from(r, (e) => e.kind),
      effects.map((e) => e.kind),
    )
    assert.equal(r[1].name, 'Edge softening')
    assert.equal(r[1].preserveAlpha, true)
    assert.equal(r[3].preserveAlpha, false)
    assert.equal(r[2].workingGamma, 2.2)
    assert.ok(Math.abs(r[2].stopsEV - 1.75) < 1e-6)
    for (const k of [1, 3]) assert.ok(Math.abs(r[k].blur - effects[k].blur) < 1e-5)
    for (const k of [1, 2]) assert.ok(Math.abs(r[k].opacity - effects[k].opacity) < 1e-6)
    const actual = await g.pixels(doc, 480, true)
    let sum = 0
    for (let j = 0; j < expected.pixels.length; j++) sum += Math.abs(expected.pixels[j] - actual.pixels[j])
    assert.ok(sum / expected.pixels.length < 0.05)
  }
  const run = service(E, fileStore(), origin).execute
  const { id } = await run('import_figure', { project: doc })
  const result = await run('export_figure', { id, format: 'af', embedImages: true })
  assert.equal(result.liveFilters, 2)
  for (const changed of [
    [{ kind: 'exposure', offset: 0.2 }],
    [{ kind: 'exposure', gamma: 1.2 }],
    [{ kind: 'glow' }, { kind: 'blur', preserveAlpha: true }],
  ]) {
    const { report } = await E.writeAffinity({
      ...simple,
      things: [{ ...simple.things[0], appearance: { effects: changed } }],
    })
    assert.equal(report.liveFilters, 0)
    assert.equal(report.liveEffects, 0)
    assert.equal(report.liveAdjustments, 0)
    assert.equal(report.totals.rendered, 1)
  }
})
test('Unsupported live filters do not become blurs and clipped children never leak into a visible layer', async () => {
  const raw = await read((await E.writeAffinity({ ...simple, things: [simple.things[0]] })).data)
  const page = raw.spreads[0],
    node = page.nodes[0]
  const data = { tag: 'FlRN', name: 'Soften', visible: true, opacity: 0.75, values: { Radi: [12] } }
  page.nodes.push({
    kind: 'adjustment',
    name: 'Filter',
    visible: true,
    adjustments: [data],
    children: [{ ...node, name: 'Clipped' }],
  })
  const first = A.convert(raw, 'Layers.af')
  assert.equal(first.project.things.length, 1)
  assert.equal(first.project.things[0].appearance.effects[0].blur, 4)
  assert.ok(first.notes.some((n) => n.includes('clipped to an adjustment')))
  const all = E.validate(A.convert(raw, 'Layers.af', { includeHidden: true }).project)
  assert.equal(all.things.length, 2)
  assert.equal(all.things[1].hidden, true)
  data.values = {}
  const unsupported = A.convert(raw, 'Layers.af')
  assert.ok(!unsupported.project.things[0].appearance?.effects?.length)
  assert.ok(unsupported.notes.some((n) => n.includes('unsupported live filter')))
})

test('Scientific labels keep subscripts, superscripts and emphasis in plain labels and reflowable frames', async () => {
  const text = 'CO2 + Ca2+ → Δx'
  const runs = [
    [0, 2, 0],
    [2, 3, 16],
    [3, 8, 0],
    [8, 10, 8],
    [10, 13, 0],
    [13, 15, 2],
  ]
  const label = {
    kind: 'text',
    x: 10,
    y: 15,
    w: 452,
    h: 90,
    fs: 19,
    align: 'start',
    color: '#173259',
    text,
    runs,
  }
  let doc = E.validate({
    ...simple,
    things: [
      { ...label, id: 'plain' },
      { ...label, y: 135, id: 'frame', typeset: { mode: 'frame', kern: false } },
    ],
  })
  for (let i = 0; i < 2; i++) {
    const { data, report } = await E.writeAffinity(doc)
    assert.equal(report.textFrames, 1)
    assert.equal(report.totals.images, 0)
    assert.equal(report.totals.labels, 2)
    const raw = await read(data)
    assert.deepEqual(raw.warnings, [])
    doc = E.validate(A.convert(raw, 'Chemical notation.af').project)
    assert.equal(doc.things.length, 2)
    for (const t of doc.things) {
      assert.equal(t.text, text)
      assert.deepEqual(t.runs, runs)
    }
    assert.equal(doc.things[0].typeset, undefined)
    assert.equal(doc.things[1].typeset.kern, false)
    const glyphs = E.author.TypeLayout.layout(doc.things[1]).glyphs
    assert.equal(glyphs.filter((g) => g.baseline < 0).length, 1)
    assert.equal(glyphs.filter((g) => g.baseline > 0).length, 2)
  }
})
test('Keep the author spelling when one letter displays as two capitals or a font lacks an outline', async () => {
  const text = 'Straße / Écart type / Δσ ◉ x² 🥼'
  const marks = [
    { start: 0, end: 6, style: { case: 'uppercase' } },
    { start: 9, end: 19, style: { case: 'smallCaps' } },
  ]
  let doc = E.validate({
    ...simple,
    things: [
      {
        kind: 'text',
        id: 'styled',
        x: 10,
        y: 15,
        w: 452,
        h: 196,
        fs: 17,
        align: 'start',
        color: '#154f48',
        text,
        typeset: { mode: 'frame', marks },
      },
    ],
  })
  const glyphs = (d) =>
    E.author.TypeLayout.layout(d.things[0]).glyphs.map((g) => [g.c, Math.round(g.fs * 100), g.missing])
  const expected = glyphs(doc)
  assert.equal(
    expected
      .slice(0, 7)
      .map((g) => g[0])
      .join(''),
    'STRASSE',
  )
  for (let i = 0; i < 2; i++) {
    const { data, report } = await E.writeAffinity(doc)
    assert.equal(report.textFrames, 1)
    assert.equal(report.totals.images, 0)
    assert.equal(report.totals.labels, 1)
    assert.ok(report.notes.some((n) => n.includes('without local outlines')))
    const raw = await read(data)
    assert.deepEqual(raw.warnings, [])
    doc = E.validate(A.convert(raw, 'Capitalization.af').project)
    assert.equal(doc.things[0].text, text)
    assert.deepEqual(doc.things[0].typeset.marks, marks)
    assert.deepEqual(glyphs(doc), expected)
  }
})
