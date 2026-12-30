import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E, ScienceData as S } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
import { scienceService } from '../scripts/science.mjs'
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
function project(t) {
  const sci = scienceService()
  if (!sci) {
    t.skip('Requires the local science runtime')
    return null
  }
  t.after(() => sci.close())
  return service(E, memory(), 'http://127.0.0.1:4173', sci).execute
}
test('An EV offset of zero keeps an exposure separate from the linear target', () => {
  const sources = [{ sample: 'hdr' }, { sample: 'hdr', bracket: 0 }]
  assert.deepEqual(S.imageLab({ sources, recipe: { steps: [] } }).sources, sources)
  assert.throws(() => S.imageLab({ sources: [{ sample: 'hdr', bracket: 30 }] }), /exposure/)
})
test('Read EXR and Radiance over MCP from a stored project, then open both files', async (t) => {
  const call = project(t)
  if (!call) return
  const initial = await call('edit_image', { sources: [{ sample: 'hdr' }] })
  for (const ext of ['hdr', 'exr']) {
    const { file } = await call('read_image', {
      id: initial.id,
      object: initial.object,
      export: ext,
      returnPreview: false,
    })
    assert.equal(file.ext, ext)
    const { sources, images } = await call('process_image', {
      sources: [{ name: 'roundtrip.' + ext, bytes: file.bytes }],
    })
    assert.equal(sources[0].dtype, 'float32')
    assert.equal(images[0].linear, 'lin_rec709_scene')
    assert.equal(images[0].shape.x, 640)
  }
})

test('Tone parameters travel with the display while pixel probes and the source remain linear', async (t) => {
  const call = project(t)
  if (!call) return
  const { tone } = await call('science_catalog', { area: 'images', id: 'light.tonemap' })
  const view = tone.examples.find((e) => e.name === 'Backlit').params
  const src = await call('edit_image', { sources: [{ sample: 'hdr' }] })
  const args = { id: src.id, object: src.object }
  const probe = [[620, 345]]
  const plain = await call('read_image', { ...args, probe })
  const preview = await call('read_image', { ...args, tone: view, probe })
  assert.deepEqual(plain.pixels, preview.pixels)
  assert.notEqual(plain.preview, preview.preview)
  const next = await call('edit_image', { ...args, tone: view })
  const mirror = await call('edit_image', { ...args, id: next.id, append: [{ op: 'image.flip_h' }] })
  const current = await call('read_image', { ...args, id: mirror.id })
  assert.equal(current.tone.settings.curve, view.curve)
  const cleared = await call('read_image', { ...args, id: mirror.id, tone: false })
  assert.ok(!cleared.tone)
  const baked = await call('read_image', {
    ...args,
    id: mirror.id,
    append: [{ op: 'light.tonemap', params: view }],
  })
  assert.ok(!baked.tone)
  assert.equal(baked.images[baked.image].dtype, 'uint16')
})

test('Merge, inspect frame metadata and project through MCP without changing the stack cursor', async (t) => {
  const call = project(t)
  if (!call) return
  const { command } = await call('science_catalog', { area: 'images', id: 'light.merge' })
  const result = await call('edit_image', { ...command.stackGuide.example, measurements: [0] })
  assert.equal(result.image.shape.c, 3)
  assert.equal(result.image.tables[0].rows, 3)
  assert.equal(result.outputs[0].kind, 'worksheet')
  const { images, tone, tables } = await call('read_image', { id: result.id, object: result.object })
  assert.equal(images[3].dtype, 'float32')
  assert.equal(tone.settings.curve, 'Photographic')
  assert.deepEqual(
    tables[0].rows.map((r) => r[5]),
    [-4, 0, 4],
  )
  const inputs = [{ sample: 'stack' }]
  const plain = await call('process_image', {
    sources: inputs,
    recipe: { position: { z: 3 } },
    maxSide: 220,
  })
  const frames = await call('process_image', {
    sources: inputs,
    recipe: { position: { z: 3 } },
    maxSide: 220,
    thumbnails: [{ z: 1 }, { image: 0, z: 7 }, 0],
  })
  assert.deepEqual(
    frames.thumbnails.map((v) => v.z),
    [1, 7, 3],
  )
  assert.notEqual(frames.thumbnails[0].preview, frames.thumbnails[1].preview)
  assert.equal(frames.preview, plain.preview)
  const stack = await call('process_image', {
    sources: inputs,
    recipe: { steps: [{ op: 'light.stack', params: { method: 'Maximum index', images: '3-6' } }] },
  })
  assert.equal(stack.images[1].shape.z, 1)
  assert.equal(stack.tables[0].rows.length, 4)
  await assert.rejects(call('process_image', { sources: inputs, thumbnails: [{ z: 1000 }] }), /z/)
})
