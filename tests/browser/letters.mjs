import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run('openDataLab({method:"mixed_factorial"})')
  const opt = (k) => p.locator('[data-bind="option.' + k + '"]')
  const style = (k) => p.locator('[data-bind="style.' + k + '"]')
  const ready = () =>
    wait(
      '$("#dlPreview svg")&&!$("#lab .lab-accept").disabled && !$("#dlPreview").classList.contains("is-pending")',
    )
  await ready()
  await opt('dfMethod').selectOption('kr')
  await ready()
  await opt('compareAt').selectOption('cells')
  await ready()
  assert.equal(await opt('contrastFactor').count(), 0)
  await click('#lab [data-cmd=style]')
  await style('testMode').selectOption('letters')
  await ready()

  await style('testAlphabet').selectOption('upper')
  await ready()
  await style('testOrder').selectOption('reverse')
  await ready()
  await style('horizontal').check()
  await ready()

  await click('#lab .lab-accept')
  await wait('!$("#lab").open')
  const chart = await run('doc.things.find(t=>t.chart)?.chart')
  assert.equal(chart.plot.tests.length, 15)
  assert.equal(chart.style.testMode, 'letters')
  assert.equal(chart.style.horizontal, true)
})
