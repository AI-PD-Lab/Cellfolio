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

  await run("openDataLab({method:'plan_t'})")
  await hold()
  const metrics = () => p.locator('#dlDesign strong').allTextContents()
  const design = (key) => p.locator('[data-bind="option.' + key + '"]')
  assert.deepEqual((await metrics()).slice(0, 2), ['64', '128'])
  assert.equal(await design('availableN').count(), 0)

  await set('option.planDesign', 'paired')
  await hold()
  assert.equal((await metrics())[0], '34')
  await set('option.planGoal', 'power')
  await hold()
  assert.equal((await metrics())[0], '40')
  assert.equal(await design('targetPower').count(), 0)
  await set('option.planGoal', 'effect')
  await set('option.planFamily', 'bonferroni')
  await hold()
  assert.equal(await design('planChange').count(), 0)
  assert.equal(await design('planTests').count(), 1)
  assert.ok((await metrics()).includes('80%'))

  await step('view:results')
  await step('view:graph')
  await accept()
  assert.equal(await run('doc.things.at(-1).chart.link.options.planFamily'), 'bonferroni')
  await run('openDataLab({target:doc.things.at(-1)})')
  await hold()
  assert.ok((await metrics()).includes('80%'))
  await step('side:setup')
  await step('method:plan_precision')
  await hold()
  await set('option.precisionModel', 'proportion')
  await hold()
  assert.equal(await design('planSD').count(), 0)
  assert.equal(await design('planP0').count(), 1)
  await accept()
  assert.equal(await run('doc.things.at(-1).chart.link.method'), 'plan_precision')
})
