import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await p.setViewportSize({ width: 1410, height: 871 })
  await run('openDataLab({method:"global_fit",view:"graph"})')
  const ready = () =>
    wait(
      '$("#dlPreview svg")&&!$("#lab .lab-accept").disabled && !$("#dlPreview").classList.contains("is-pending")',
    )
  const step = (k) => click('[data-cmd="' + k + '"]')
  const btn = (k) => click('[data-reading="' + k + '"]')
  const field = (i, k) => p.locator('[data-cv="' + i + '"] [data-cv-field="' + k + '"]')
  const apply = async () => {
    await click('#labOverlay button[type=submit]')
    await wait('$("#labOverlay").hidden')
    await ready()
  }
  const close = async () => {
    await click('#lab .lab-accept')
    await wait('!$("#lab").open')
  }
  await ready()
  await step('side:setup')
  await step('fitEdit')
  await p.locator('[data-coeff=shared]').last().uncheck()
  await apply()
  await step('curveSummary')
  await btn('half')
  await btn('level')
  await field(1, 'value').fill('75')
  await btn('area')
  await field(2, 'to').fill('4')
  await p.locator('[data-comparison=compare]').selectOption('first')
  await p.locator('[data-comparison=contrast]').selectOption('ratio')
  await wait('document.querySelectorAll(".cvReport table").length===6')

  await apply()
  await close()
  assert.equal(await run('one().chart.link.options.curveReadings.targets.length'), 3)
  await run('acts.editChart()')
  await ready()
  await step('side:setup')
  await step('curveSummary')
  await wait('document.querySelectorAll(".cvReport table").length===6')
  assert.equal(await field(1, 'value').inputValue(), '75')
  await btn('response')
  await field(3, 'value').fill('55')
  await wait('$("#cvResults").textContent.includes("Outside observed")')
  await field(3, 'value').fill('5')
  await apply()
  await close()
  assert.equal(await run('one().chart.link.options.curveReadings.targets[3].value'), 5)
})
