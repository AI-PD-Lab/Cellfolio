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

  await run("openDataLab({method:'meta_binary',view:'graph'})")
  await hold()
  await set('option.poolBinary', 'or')
  await hold()
  await wait('$("#dlPreview svg")?.textContent.includes("Odds ratio")')
  await step('side:style')
  await fill('style.forestHeading', 'Odds ratio (CI)')
  await p.keyboard.press('Tab')
  await wait('$("#dlPreview svg")?.textContent.includes("Odds ratio (CI)")')

  await p.locator('[data-bind="style.forestWeights"]').uncheck()
  await wait('!$("#dlPreview svg")?.textContent.includes("Weight")')
  await step('side:setup')
  await set('option.poolKind', 'common')
  await hold()
  assert.equal(await p.locator('[data-bind="option.poolTest"]').count(), 0)
  assert.equal(await p.locator('[data-bind="option.poolPrediction"]').count(), 0)

  await accept()
  assert.equal(await run('doc.things.at(-1).chart.style.forestWeights'), false)
  assert.equal(await run('doc.things.at(-1).chart.link.options.poolKind'), 'common')
  await run('openDataLab({target:doc.things.at(-1)})')
  await hold()
  await wait('$("#dlPreview svg")?.textContent.includes("Odds ratio (CI)")')
  assert.equal(await run('$("#dlPreview svg")?.textContent.includes("Weight")'), false)
  await step('side:setup')
  await set('option.poolKind', 'pm')
  await hold()
  await wait('$("#dlPreview svg")?.textContent.includes("Prediction interval")')
  await accept()
  assert.equal(await run('doc.things.at(-1).chart.link.options.poolKind'), 'pm')
})
