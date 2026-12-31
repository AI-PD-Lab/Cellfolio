import test from 'node:test'
import assert from 'node:assert/strict'
import { ScienceData as S } from '../scripts/common.mjs'
import { scienceCall } from '../scripts/laboratory.mjs'
import { scienceService } from '../scripts/science.mjs'
const enabled = scienceService()
enabled?.close()

test(
  'Examples follow the image catalog, are independent, and run from simulated data alone',
  { skip: !enabled },
  async (t) => {
    const service = scienceService()
    t.after(() => service.close())
    const { commands, layers } = await service.run('image_catalog')
    const ids = [...commands.map((c) => c.id), ...layers.effects.map((e) => 'effect:' + e.id)]
    const example = (id) => scienceCall(service, 'image_example', { id })
    await assert.rejects(example('absent.operation'), /image operation/)
    await assert.rejects(example('constructor'), /image operation/)
    await assert.rejects(
      scienceCall(service, 'image_example', { id: 'filters.mean', sources: [] }),
      /Provide/,
    )
    const reset = await example('image:scan.profile')
    reset.recipe.steps[0].op = 'changed'
    assert.equal((await example('scan.profile')).recipe.steps[0].op, 'overlay.add')
    assert.deepEqual(await example('classic.gaussian'), await example('fiji.gaussian'))
    for (const id of ids) {
      const raw = await example(id)
      assert.deepEqual(Object.keys(raw).sort(), ['recipe', 'sources'], id)
      const { sources, recipe } = S.imageLab(raw)
      assert.ok(sources.length && sources.every((s) => s.sample && !s.bytes), id)
      const image = !id.startsWith('effect:')
      if (image) assert.equal(recipe.steps.at(-1).op, id)
      else assert.equal('effect:' + recipe.layers.at(-1).effect, id)
      try {
        const r = await service.run('image', { sources, recipe, maxSide: 160 })
        if (image) assert.equal(r.history.at(-1).op, id)
        const png = Buffer.from(r.preview.split(',')[1], 'base64')
        assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a', id)
        assert.equal(png.toString('ascii', 12, 16), 'IHDR', id)
        assert.ok(png.readUInt32BE(16) > 0 && png.readUInt32BE(20) > 0, id)
        assert.equal(png.toString('ascii', png.length - 8, png.length - 4), 'IEND', id)
      } catch (error) {
        throw new Error(id + ' failed: ' + error.message, { cause: error })
      }
    }
  },
)
