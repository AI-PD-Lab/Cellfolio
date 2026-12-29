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

  await run("openDataLab({method:'linear',view:'graph'})")
  await hold()
  await step('side:setup')
  await set('option.linearErrors', 'HAC')
  await set('option.fitChecks', 'all')
  await hold()
  assert.equal(await p.locator('[data-bind="option.linearLags"]').count(), 1)
  await accept()
  assert.equal(await run('doc.things.at(-1).chart.link.options.fitChecks'), 'all')
  await run("openDataLab({method:'fit_standard',view:'graph'})")
  await click('#labToolbar [data-cmd=example]')
  await hold()
  await step('side:setup')
  await set('option.inverseBand', 'prediction')
  await set('option.calibrationMode', 'columns')
  await fill('option.unknownScale', 5)
  await p.keyboard.press('Tab')
  await hold()

  await accept()
  assert.equal(await run('doc.things.at(-1).chart.link.options.unknownScale'), 5)
  await run("openDataLab({method:'rater_agreement',view:'graph'})")
  await click('#labToolbar [data-cmd=example]')
  await hold()
  await step('side:setup')
  assert.equal(await p.locator('[data-bind="option.ratingWeights"]').count(), 0)
  await set('option.ratingScale', 'ordinal')
  await set('option.ratingWeights', 'quadratic')
  await hold()
  await accept()
  assert.equal(await run('doc.things.at(-1).chart.link.options.ratingWeights'), 'quadratic')
})
