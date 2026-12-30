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
