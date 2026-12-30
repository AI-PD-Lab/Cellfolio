import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readAffinity } from '../scripts/affinity/index.mjs'

const file = (name) => ({
  name,
  bytes: readFileSync(new URL('./fixtures/affinity/' + name, import.meta.url)).toString('base64'),
})
const all = (nodes) => nodes.flatMap((v) => [v, ...all(v.children || [])])
test('The built-in Affinity reader cannot import any host capabilities', async () => {
  const code = await WebAssembly.compile(
    readFileSync(new URL('../scripts/affinity/reader.wasm', import.meta.url)),
  )
  assert.deepEqual(WebAssembly.Module.imports(code), [])
  const module = await WebAssembly.instantiate(code)
  assert.equal(module.exports.reserve(49 * 1024 ** 2), 0)
  assert.throws(() => module.exports.memory.grow(8192), RangeError)
})
test('Affinity 3 drawings decode into curves, fills, type runs and pixel layers', async () => {
  const gradient = await readAffinity(file('08-gradients.af'))
  assert.equal(gradient.version, 12)
  assert.equal(gradient.savedBy, 'Affinity 3.1.0')
  assert.equal(gradient.spreads.length, 1)
  const nodes = all(gradient.spreads[0].nodes)
  assert.equal(nodes.filter((n) => n.kind === 'path').length, 7)
  assert.ok(nodes.some((n) => n.fills?.some((f) => f.type === 'Linear' && f.stops.length > 1)))
  assert.ok(nodes.some((n) => n.kind === 'text' && n.runs[0].text === 'Gradients'))
  assert.deepEqual(gradient.spreads[0].bounds, [0, 0, 1200, 800])
  const brush = await readAffinity(file('03-brush-strokes.af'))
  const images = all(brush.spreads[0].nodes).filter((n) => n.image)
  assert.equal(images.length, 2)
  for (const image of images) assert.match(image.image.data, /^iVBOR/)
  const t = await readAffinity(file('11-text.af'))
  const frame = all(t.spreads[0].nodes).find((v) => v.tag === 'TxtF')
  assert.equal(frame.runs[0].font, 'Fira Sans')
  assert.match(frame.runs[0].text, /^PhotoCraft reads Affinit/)
  assert.equal(frame.box.length, 4)
  assert.ok(frame.box[2] > 0)
  assert.ok(t.warnings.length)
})
test('Master pages and the optional embedded preview stay separate', async () => {
  const f = file('04-master-page.af')
  const d = await readAffinity(f)
  assert.equal(d.spreads.length, 3)
  assert.equal(d.masters.length, 1)
  assert.equal(d.dpi, 300)
  assert.ok(d.spreads.every((p) => p.nodes.some((v) => v.kind === 'master')))
  const preview = await readAffinity(f, { preview: true })
  assert.deepEqual(preview.spreads, [])
  assert.match(preview.preview.data, /^iVBOR/)
  assert.equal(preview.preview.height, 512)
})
test('Documents cannot choose a path, executable or web address', async () => {
  const f = file('04-master-page.af')
  for (const wrong of [
    { name: '../test.af' },
    { name: 'file.html' },
    { bytes: 'YWJj' },
    { path: 'whatever' },
    { name: 'https://example.org/a.af' },
    { bytes: f.bytes.slice(0, 128) },
    { bytes: f.bytes.replace('Q', ' ') },
  ])
    await assert.rejects(readAffinity({ ...f, ...wrong }))
  const ac = new AbortController()
  const job = readAffinity(f, { signal: ac.signal })
  ac.abort()
  await assert.rejects(job, /cancelled/i)
  await assert.rejects(readAffinity(f, { signal: ac.signal }), /cancelled/i)
})
