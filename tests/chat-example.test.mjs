import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { engine as E } from '../scripts/common.mjs'
import { scienceService } from '../scripts/science.mjs'
import { service } from '../server/api.mjs'

const project = JSON.parse(
  await readFile(new URL('../examples/measuring-simulated-spots.cellfolio', import.meta.url), 'utf8'),
)
const api = (sc) => {
  const store = new Map()
  return {
    service: service(
      E,
      {
        write: async (r) => store.set(r.id, structuredClone(r)),
        read: async (k) => structuredClone(store.get(k)),
      },
      'http://127.0.0.1:4173',
      sc,
    ),
    doc: (id) => store.get(id).doc,
  }
}

test('The one-chat walkthrough builds the same labels, title, icons and colors from the four prompts', async () => {
  const client = api()
  const questions = [
    'Build Image input → Segmentation mask → Data table → Histogram',
    'Use the teal palette',
    'Rename the third step to Spot area',
    'Change the title to ‘Measuring simulated spots’',
  ]
  let draft
  for (const question of questions) {
    const reply = await client.service.execute('assist_figure', {
      question,
      ...(draft ? { previousFigure: draft } : {}),
      useModel: false,
    })
    assert.equal(reply.saved, false)
    assert.ok(reply.figure, question)
    draft = reply.figure
  }
  const doc = E.validate(project)
  assert.equal(draft.name, doc.name)
  assert.equal(draft.palette, 'teal')
  const labels = doc.things.filter((o) => o.kind === 'text').map((o) => o.text)
  assert.deepEqual(labels.slice(0, 5), [draft.name, ...draft.steps.map((v) => v.label)])
  assert.deepEqual(
    doc.things.filter((o) => o.kind === 'icon').map((o) => o.key),
    draft.steps.map((v) => v.icon),
  )
})

test('Changing the threshold in the chat example updates the measurements and all eight counts', async (t) => {
  const sc = scienceService()
  if (!sc) return t.skip('Requires the local science runtime')
  t.after(() => sc.close())
  const client = api(sc)
  const { id } = await client.service.execute('import_figure', { project })
  function check(d, area, counts) {
    const im = d.things.find((o) => o.imageLab)
    const sheet = d.sheets[0],
      chart = d.things.find((o) => o.chart).chart
    assert.deepEqual(im.imageLab.sources, [{ sample: 'spots' }])
    assert.equal(im.metric.unit, 'µm')
    assert.equal(im.metric.width / im.metric.columns, 0.35)
    assert.equal(im.metric.height / im.metric.rows, 0.35)
    assert.equal(sheet.example, true)
    assert.equal(sheet.imageResult.image, im.id)
    assert.equal(sheet.id, chart.link.sheet)
    assert.equal(sheet.revision, chart.link.revision)
    assert.equal(sheet.rows.length, 30)
    assert.equal(sheet.headers[1], 'Area')
    assert.ok(Math.abs(sheet.rows[0][1] - area) < 1e-8)
    assert.deepEqual(chart.link.options.columns, [1])
    const bars = chart.plot.series[0].points
    assert.deepEqual(
      bars.map((v) => v[1]),
      counts,
    )
    for (const [i, [, height, lo, hi]] of bars.entries()) {
      // The final bin includes the upper edge.
      const objects = sheet.rows.filter(
        ([, a]) => a >= lo && (a < hi || (a === hi && i === bars.length - 1)),
      )
      assert.equal(height, objects.length)
    }
    return im
  }
  const before = client.doc(id)
  const image = check(before, 26.0925, [7, 3, 3, 6, 5, 3, 1, 2])
  const recipe = structuredClone(image.imageLab.recipe)
  recipe.steps[0].params.method = 'Li'
  const result = await client.service.execute('edit_image', { id, object: image.id, recipe })
  const after = client.doc(result.id)
  check(after, 41.0375, [7, 2, 3, 5, 5, 3, 3, 2])
  assert.deepEqual(after.things.slice(2), before.things.slice(2))
})
