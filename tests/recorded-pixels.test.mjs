import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
import { scienceService } from '../scripts/science.mjs'
test('Recordings calculate separate thresholds in previews, saved images and batch output', async (t) => {
  const sc = scienceService()
  if (!sc) return t.skip('Requires the desktop science worker')
  t.after(() => sc.close())
  const records = new Map()
  const run = service(
    E,
    {
      write(r) {
        records.set(r.id, structuredClone(r))
      },
      read(k) {
        return structuredClone(records.get(k))
      },
    },
    'cellfolio://studio',
    sc,
  ).execute
  const examples = (await run('image_macro', { limit: 1 })).examples
  const demo = examples.find((ex) => ex.name === 'Highlight bright pixels')
  const jobs = ['spots', 'stack'].map((sample) => ({ sources: [{ sample }] }))
  const recording = { source: demo.text, inputs: { 'Smooth first': true, 'Above mean (SD)': 2 } }
  const blocks = await run('image_macro', { ...recording, review: true })
  assert.equal(blocks.needsPixels, true)
  assert.ok(!blocks.recipe)
  const first = await run('image_macro', { ...recording, ...jobs[0] })
  assert.deepEqual(
    first.reads.map((r) => [r.after, r.call]),
    [
      [1, 'getRawStatistics'],
      [2, 'getThreshold'],
    ],
  )
  const [values, threshold] = first.reads
  assert.ok(Math.abs(values.mean + 2 * values.sd - threshold.lower) < 1e-8)
  const preview = await run('batch_images', { jobs, recording, checkRecording: true })
  assert.equal(preview.completed, 2)
  assert.deepEqual(preview.report[0].recording.reads, first.reads)
  assert.deepEqual(preview.report[0].recording.recipe, first.recipe)
  assert.notEqual(preview.report[1].recording.reads[1].lower, threshold.lower)
  assert.ok(!preview.archive)
  const output = await run('batch_images', { jobs, recording, includeReadings: true })
  assert.deepEqual(
    output.report.map((r) => r.recording.reads),
    preview.report.map((r) => r.recording.reads),
  )
  assert.equal(output.completed, 2)
  const readings = output.tables.find((t) => t.name === 'Recorder readings')
  assert.equal(readings.rows.length, 4)
  assert.ok(!readings.headers.includes('Samples'))
  assert.equal(readings.rows[1][readings.headers.indexOf('Lower')], threshold.lower)
  assert.equal(readings.rows[0][readings.headers.indexOf('Lower')], null)
  const saved = await run('batch_figure', { jobs, recording, includeReadings: true, includeResults: true })
  assert.equal(saved.outputs.find((s) => s.name === 'Recorder readings').rows, 4)
  await assert.rejects(run('batch_images', { jobs, includeReadings: true }))
  const added = await run('edit_image', { ...jobs[0], recording, measurements: [0] })
  const { doc } = records.get(added.id),
    who = doc.things.find((o) => o.id === added.object)
  assert.deepEqual(who.imageLab.recipe, first.recipe)
  assert.ok(!JSON.stringify(doc).includes('getRawStatistics'))
  const extra = await run('image_macro', {
    ...jobs[0],
    baseRecipe: first.recipe,
    source: 'a=getResult("Mean", nResults-1); getRawStatistics(n,m); setMinAndMax(0,m);',
  })
  assert.equal(extra.reads[1].value, extra.reads[2].mean)
  assert.equal(extra.recipe.steps.length, 0)
  const check = await run('read_image', {
    id: added.id,
    object: added.object,
    recording,
    checkRecording: true,
  })
  assert.deepEqual(check.recording.reads, first.reads)
  assert.equal(check.history.length, 0)
})
