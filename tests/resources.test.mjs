import test from 'node:test'
import assert from 'node:assert/strict'
import { service } from '../server/api.mjs'
import { unzipSync, strFromU8 } from 'fflate'
import { Resvg } from '@resvg/resvg-js'
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
import { engine as E, Artboards as B } from '../scripts/common.mjs'
import fs from 'node:fs/promises'
const A = E.author,
  R = A.FigureResources,
  read = async (n) => E.validate(JSON.parse(await fs.readFile('examples/' + n + '.cellfolio', 'utf8')))
const d = await read('linked-report'),
  images = await read('cell-pair')
const cmd = (action, ids, opt = {}) => ({ op: 'resource', options: { action, placements: ids, ...opt } })
const Pack = A.ProjectPackage,
  Elt = (d, id) => B.items(d).find((o) => o.id === id)
const update = (doc, ...commands) => A.edit(doc, commands).doc
const image = (w, h, fill = '#027687') =>
  'data:image/png;base64,' +
  new Resvg(
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
      w +
      '" height="' +
      h +
      '"><rect width="100%" height="100%" fill="' +
      fill +
      '"/></svg>',
  )
    .render()
    .asPng()
    .toString('base64')
const img = image(600, 300)
const rectangle = { id: 'a', kind: 'image', src: img, x: 140, y: 150, w: 300, h: 150, iconName: 'A.png' }
const sample = E.validate({
  name: 'High resolution',
  w: 1000,
  h: 700,
  printWidth: 254,
  things: [rectangle, { ...rectangle, id: 'b', x: 500, hidden: true }],
})
const serviceFor = () => service(E, memory(), 'http://127.0.0.1:4173')

test('The inventory finds identical artwork, masks and hidden placements across pages without returning image bytes', () => {
  const list = A.inspectResources(d, { type: 'icon', query: 'fab', condition: 'repeat' })
  assert.ok(list.placements.every((r) => r.type === 'icon' && r.uses >= 2))
  const group = A.inspectResources(d, { source: list.placements[0].source })
  assert.equal(group.matches, 2)
  assert.equal(new Set(group.placements.map((v) => v.board)).size, 2)
  const result = A.inspectResources(sample, { minPpi: 300 })
  assert.equal(result.summary.hidden, 1)
  assert.equal(result.summary.low, 2)
  assert.equal(result.summary.unique, 1)
  assert.equal(result.summary.embeddedBytes, R.countBytes(img) * 2)
  assert.equal(result.placements[0].ppi, 200)
  assert.equal(result.placements[1].widthMM, 76.2)
  assert.equal(A.inspectResources(sample, { condition: 'hidden' }).placements[0].id, 'b')
  assert.equal(A.inspectResources(sample, { condition: 'low', minPpi: 200 }).matches, 0)
  assert.equal(A.inspectResources(sample, { limit: 1 }).nextOffset, 1)
  assert.throws(() => A.inspectResources(d, { board: 'unknown' }))
  assert.throws(() => A.inspectResources(sample, { sort: 'unknown' }))
  assert.throws(() => A.inspectResources(sample, { minPpi: -1 }))
  const { placements } = A.inspectResources(images, { condition: 'protected' })
  assert.equal(placements[0].name, 'Simulated cell pair.tif')
  assert.equal(placements[0].dependencies.length, 1)
  assert.equal(
    placements[0].original[0].bytes,
    Buffer.from(Elt(images, 'stack').imageLab.sources[0].bytes, 'base64').length,
  )
  assert.ok(!JSON.stringify(placements).includes('base64'))
  assert.ok(JSON.stringify(placements).length < 3000)
})
test('Credits supplement the original library source and alternative text is escaped', async () => {
  const changed = update(
    d,
    cmd('describe', ['fragment'], {
      values: {
        name: 'Example',
        author: 'A & B',
        license: 'Teaching',
        description: 'Fab <X>',
        source: 'doi:10.1000/test',
      },
      allCopies: true,
    }),
  )
  const asset = Elt(changed, 'fragment')
  assert.equal(B.items(changed).filter((o) => o.resource?.author === 'A & B').length, 2)
  assert.equal(Elt(d, 'fragment').resource, undefined)
  assert.equal(asset.resource.license, 'Teaching')
  const svg = await E.graphics().svg(changed)
  assert.match(svg, /<title>Fab &lt;X&gt;<\/title>/)
  assert.match(svg, /A &amp; B/)
  assert.match(svg, /Cellfolio original artwork/i)
  const clear = update(changed, cmd('describe', ['fragment'], { values: { description: '', author: '' } }))
  assert.equal(Elt(clear, 'fragment').resource.description, undefined)
  assert.equal(Elt(clear, 'fragment').resource.license, 'Teaching')
  assert.throws(() => R.metadata({ filename: 'file' }))
  assert.throws(() => R.metadata({ name: 'x'.repeat(181) }))
  assert.equal(R.metadata({ name: '/separate/folder/Untitled.png' }).name, 'Untitled.png')
})
test('Resource replacements retain artboard geometry, framing and existing crop, reject invalid inputs and honor locks', () => {
  const cropped = structuredClone(sample)
  Elt(cropped, 'a').crop = { x: 0.25, y: 0.25, w: 0.5, h: 0.5, shape: 'rect' }
  const framed = update(
    cropped,
    cmd('fit', ['a'], { fit: 'cover', values: { shape: 'oval', zoom: 1.75, angle: 15 } }),
  )
  const original = Elt(framed, 'a')
  const asset = { src: image(26, 41), iconName: 'Test.png' }
  const changed = update(framed, cmd('replace', ['a'], { image: asset, allCopies: true }))
  for (const o of changed.things) assert.equal(o.src, asset.src)
  const one = Elt(changed, 'a')
  assert.deepEqual(one.picture, original.picture)
  assert.deepEqual(one.crop, original.crop)
  assert.equal(
    Elt(update(framed, cmd('replace', ['a'], { image: asset, keepCrop: false })), 'a').crop,
    undefined,
  )
  for (const key of ['w', 'h', 'x', 'y', 'rot', 'opacity', 'id']) assert.equal(one[key], original[key])
  const icons = update(sample, cmd('replace', ['a'], { key: 'tc', fit: 'contain' }))
  assert.equal(Elt(icons, 'a').key, 'tc')
  assert.equal(Elt(icons, 'a').picture.fit, 'contain')
  assert.equal(Elt(icons, 'a').src, undefined)
  const copy = update(icons, cmd('replace', ['a'], { source: 'b' }))
  assert.equal(Elt(copy, 'a').src, img)
  assert.equal(Elt(copy, 'a').hidden, undefined)
  const locked = structuredClone(sample)
  Elt(locked, 'b').locked = true
  assert.throws(() => update(locked, cmd('replace', ['a'], { key: 'tc', allCopies: true })), /Unlock/)
  assert.equal(Elt(locked, 'a').src, img)
  assert.throws(() => update(locked, cmd('replace', ['a'], { source: 'a' })), /source/)
  assert.throws(() => update(sample, cmd('replace', ['a'], { image: { src: 'https://example.test/a' } })))
  assert.throws(() =>
    update(sample, cmd('replace', ['a'], { image: { src: 'data:image/png;base64,YQ==' } })),
  )
  assert.throws(() => update(sample, cmd('replace', ['a'], { source: 'b', key: 'tc' })))
})
test('A measured stack can only be replaced after explicit detachment and the old readings remain available', () => {
  const original = images.sheets[0]
  assert.ok(original.imageResult)
  assert.throws(() => update(images, cmd('replace', ['stack'], { key: 'tc' })), /Measurements/)
  const changed = update(images, cmd('replace', ['stack'], { key: 'tc', detach: true }))
  assert.equal(changed.sheets[0].imageResult, undefined)
  assert.deepEqual(changed.sheets[0].rows, original.rows)
  assert.equal(original.imageResult.image, 'stack')
  assert.equal(Elt(changed, 'stack').imageLab, undefined)
  assert.equal(Elt(changed, 'stack').metric, undefined)
})
test('Resolution resizing uses the unrounded placed value including crops and zoom and never resamples pixels', () => {
  const frame = update(sample, cmd('fit', ['a'], { fit: 'cover', values: { zoom: 2 } }))
  const before = Elt(frame, 'a')
  assert.equal(A.inspectResources(frame, {}).placements[0].ppi, 100)
  assert.equal(A.Preflight.analyze(frame).images[0].ppi, 100)
  const revised = update(frame, cmd('resolution', ['a'], { ppi: 300 }))
  const after = Elt(revised, 'a')
  assert.equal(after.src, before.src)
  assert.equal(after.x + after.w / 2, before.x + before.w / 2)
  assert.equal(after.w, 100)
  assert.equal(A.Preflight.analyze(revised).images[0].ppi, 300)
  assert.equal(A.inspectResources(revised, { condition: 'low' }).matches, 1)
  const stack = update(images, cmd('resolution', ['stack'], { ppi: 300 }))
  assert.equal(A.inspectResources(stack, { type: 'lab' }).placements[0].ppi, 300)
  assert.deepEqual(stack.sheets[0], images.sheets[0])
  assert.throws(() => update(d, cmd('resolution', ['fragment'], { ppi: 300 })))
})
test('Packages reopen all worksheets, source images, vectors and links with independent reference copies', async () => {
  for (const project of [images, d]) {
    const { data, report } = await Pack.collect(project, A, E.graphics(), { includeSources: true })
    const files = unzipSync(data)
    assert.equal(Object.keys(files).length, report.files)
    const reopened = E.validate(Pack.read(data))
    assert.deepEqual(reopened, project)
    const m = JSON.parse(strFromU8(files['Manifest.json']))
    assert.equal(m.artboards.length, B.records(project).length)
    for (const p of m.artboards) assert.ok(files[p.preview].byteLength > 1000)
    assert.match(strFromU8(files['Credits.txt']), /Cellfolio/)
    assert.ok(report.illustrations > 0)
    for (const layer of m.placements.filter((v) => v.artwork)) {
      assert.match(strFromU8(files[layer.artwork]), /^<svg/)
    }
    for (const name of Object.keys(files)) assert.ok(!name.includes('..') && !name.startsWith('/'))
    if (project === images) {
      const key = Object.keys(files).find((k) => k.startsWith('Originals/'))
      const source = Elt(images, 'stack').imageLab.sources[0].bytes
      assert.deepEqual(files[key], Pack.bytes(source))
      assert.match(strFromU8(files[m.sheets[0].path]), /Frame/)
    }
  }
})
test('A package requires explicit original-data consent and corrupt or oversized streams stop before opening', async () => {
  await assert.rejects(Pack.collect(sample, A, E.graphics()), /includeSources/)
  const { data } = await Pack.collect(sample, A, E.graphics(), { includeSources: true, previews: false })
  const fields = unzipSync(data)
  assert.equal(Object.keys(fields).filter((k) => k.startsWith('Pictures/')).length, 1)
  assert.equal(
    Object.keys(fields).some((k) => k.startsWith('Previews/')),
    false,
  )
  assert.throws(() => Pack.read(data.slice(0, -4)))
  for (const offset of [0, 6, 8, 14, 18, 22, 30, 73]) {
    const edited = data.slice()
    edited[offset] ^= 0xff
    assert.throws(() => Pack.read(edited))
  }
  assert.throws(() => Pack.read('ABCD'))
})
test('The same inventory, updates and package round trip are available over MCP', async () => {
  const { execute: call } = serviceFor()
  const { id } = await call('import_figure', { project: sample })
  const config = await call('editor_guide', { command: 'resource' })
  assert.ok(config.actions.includes('resolution'))
  const report = await call('inspect_resources', { id, condition: 'low', limit: 1 })
  assert.equal(report.matches, 2)
  const edited = await call('edit_figure', {
    id,
    commands: [cmd('resolution', ['a'], { ppi: 600, allCopies: true })],
  })
  assert.equal((await call('inspect_resources', { id: edited.id, condition: 'low' })).matches, 0)
  const out = await call('export_figure', { id: edited.id, format: 'package', includeSources: true })
  assert.match(out.name, /\.cfpack$/)
  const imported = await call('import_figure', { package: out.resource.blob })
  assert.notEqual(imported.id, edited.id)
  assert.equal((await call('inspect_resources', { id: imported.id })).placements[0].ppi, 600)
  await assert.rejects(call('export_figure', { id, format: 'package' }), /includeSources/)
  await assert.rejects(
    call('export_figure', { id, format: 'package', includeSources: true, board: 'board-1' }),
    /entire document/,
  )
  await assert.rejects(
    call('import_figure', { package: out.resource.blob, project: sample }),
    /one project/,
  )
})
