import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run('openDataLab({method:"mixed_factorial"})')
  const opt = (k) => p.locator('[data-bind="option.' + k + '"]')
  const ready = () =>
    wait(
      '$("#dlPreview svg")&&!$("#lab .lab-accept").disabled && !$("#dlPreview").classList.contains("is-pending")',
    )
  await ready()
  await opt('dfMethod').selectOption('kr')
  await ready()

  await opt('estimateMethod').selectOption('ml')
  await ready()
  assert.equal(await opt('dfMethod').count(), 0)
  await opt('estimateMethod').selectOption('reml')
  await ready()
  assert.equal(await opt('dfMethod').inputValue(), 'kr')
  await opt('dfMethod').selectOption('sat')
  await ready()
  await click('#lab .lab-accept')
  await wait('!$("#lab").open')
  assert.equal(await run('doc.things.find(t=>t.chart)?.chart.link.options.dfMethod'), 'sat')
})
