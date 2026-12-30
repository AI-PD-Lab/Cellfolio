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
test('Camera settings follow originals, including a zero value, without aliasing the caller', () => {
  const develop = { temperature: 0, bright: false, exposure: 1, output: 'linear' }
  const image = S.imageLab({
    sources: [
      { sample: 'camera', develop },
      { name: 'still.dng', bytes: 'YQ==', develop },
    ],
    recipe: { steps: [] },
  })
  develop.temperature = 12
  for (const src of image.sources) {
    assert.equal(src.develop.temperature, 0)
    assert.equal(src.develop.bright, false)
    assert.equal(src.develop.output, 'linear')
  }
})
test('MCP camera catalog, development, read-only preview, replay and copy', async (t) => {
  const sci = scienceService()
  if (!sci) return t.skip('Requires the local science runtime')
  t.after(() => sci.close())
  const { execute } = service(E, memory(), 'http://127.0.0.1:4173', sci)
  const { camera } = await execute('science_catalog', { area: 'images', limit: 1 })
  assert.ok(camera.version.libraw)
  assert.ok(camera.formats.includes('dng'))
  const sources = [
    { sample: 'camera', develop: { temperature: -21 } },
    { sample: 'camera', develop: { scale: 'half' } },
  ]
  const data = await execute('process_image', { sources, recipe: { steps: [] } })
  assert.equal(data.sources[1].shape.x, data.sources[0].shape.x / 2)
  const first = await execute('edit_image', { sources, recipe: { steps: [{ op: 'image.flip_h' }] } })
  const read = (id, change = {}) => execute('read_image', { id, object: first.object, ...change })
  const trial = await read(first.id, { develop: { output: 'sensor' }, sourceIndex: 1 })
  assert.equal(trial.sources[1].shape.c, 1)
  assert.equal(trial.sources[0].camera.settings.temperature, -21)
  assert.equal((await read(first.id)).sources[1].shape.c, 3)
  const updated = await execute('edit_image', {
    id: first.id,
    object: first.object,
    develop: { exposure: 1 },
  })
  const after = await read(updated.id)
  assert.equal(after.sources[0].camera.settings.temperature, -21)
  assert.equal(after.sources[0].camera.settings.exposure, 1)
  assert.equal(after.history[0].op, 'image.flip_h')
  assert.equal((await read(first.id)).sources[0].camera.settings.exposure, 0)
  await assert.rejects(read(first.id, { sourceIndex: 3, develop: { output: 'srgb16' } }), /source/)
  await assert.rejects(read(first.id, { develop: { exposure: 8 } }), /exposure/)
})
