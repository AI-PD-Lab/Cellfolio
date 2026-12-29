import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  const hold = () =>
    wait(
      '$("#dlPreview svg")&&!$("#lab .lab-accept").disabled && !$("#dlPreview").classList.contains("is-pending")',
    )
  const fill = (key, value) =>
    p
      .locator('[data-bind="' + key + '"]')
      .first()
      .fill('' + value)
  const set = (key, v) =>
    p
      .locator('[data-bind="' + key + '"]')
      .first()
      .selectOption(v)
  const accept = async () => {
    await hold()
    await click('#lab .lab-accept')
    await wait('!$("#lab").open')
  }

  const step = (action) => click('#lab [data-cmd="' + action + '"]:visible')

  await run("openDataLab({method:'kmeans'})")
  await hold()
  const metrics = () => p.locator('#dlDesign strong').allTextContents()
  const option = (k) => p.locator('[data-bind="option.' + k + '"]')
  assert.equal((await metrics())[0], '3')
  await set('option.chooseK', 'silhouette')
  await hold()
  assert.equal(await option('clusterK').count(), 0)
  assert.equal((await metrics())[0], '3')
  await set('option.centerRule', 'hartigan')
  await hold()

  await set('option.mapBasis', 'features')
  await set('option.mapY', '1')
  await hold()
  assert.equal(await option('mapX').inputValue(), '2')
  await step('view:graph')

  await set('output', 'plot:5')
  await hold()

  await accept()
  assert.equal(await run('doc.things.at(-1).chart.link.options.mapY'), 1)
  assert.equal(await run('doc.things.at(-1).chart.link.index'), 5)
  await run("openDataLab({method:'density_clusters',view:'graph'})")
  await hold()
  await set('option.densityRule', 'hdbscan')
  await hold()
  assert.equal(await option('densityRadius').count(), 0)
  assert.ok((await metrics()).length >= 2)
  await set('option.densityRule', 'optics')
  await hold()
  assert.equal(await option('densityXi').count(), 1)
  await accept()
})
