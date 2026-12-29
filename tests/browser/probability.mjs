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

  await run("openDataLab({method:'distribution_calc'})")
  await hold()
  await set('option.law', 'binom')
  await hold()
  assert.equal(await p.locator('[data-bind="option.lawSD"]').count(), 0)
  await fill('option.lawTrials', 32)
  await p.keyboard.press('Tab')
  await set('option.lawTail', 'between')
  await fill('option.lawAt', 12)
  await fill('option.lawTo', 18)
  await p.keyboard.press('Tab')
  await hold()
  await wait('$("#dlPreview svg")?.textContent.includes("Binomial")')

  await accept()
  assert.equal(await run('doc.things.at(-1).chart.link.options.lawTrials'), 32)
  assert.equal(await run('doc.things.at(-1).chart.link.options.lawAt'), 12)
  await run('openDataLab({target:doc.things.at(-1)})')
  await hold()
  await step('side:setup')
  await set('option.law', 'hypergeom')
  await set('option.lawTail', 'central')
  await hold()
  await wait('$("#dlPreview svg")?.textContent.includes("Hypergeometric")')
  await accept()
  assert.equal(await run('doc.things.at(-1).chart.link.options.law'), 'hypergeom')
})
