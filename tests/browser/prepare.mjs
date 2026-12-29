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
  await run("openDataLab({method:'calculate',view:'graph'})")
  await hold()

  const expr = p.locator('#dlMath')
  await expr.fill('Response = ')
  await expr.press('End')
  await step('insertHeading:1')
  assert.equal(await expr.inputValue(), 'Response = col("After")')
  await expr.evaluate((input) => input.setSelectionRange(11, input.value.length))
  await set('insertFunc', 'mean')
  assert.equal(await expr.inputValue(), 'Response = mean(col("After"))')
  await expr.fill('Response = B - A\nScaled = col("Response") * 10')
  await expr.press('Tab')
  await hold()
  await step('view:results')

  await step('useResult')
  await wait('!!$("[data-rc=\\"0,4\\"]")')
  assert.equal(await p.locator('[data-rc="0,4"]').inputValue(), '40')
  await step('mode:plot')
  await step('method:xy')
  await step('view:graph')
  if (!(await p.locator('[data-cmd="clearColumns"]').first().isVisible()))
    await click('[data-fold="columns"] summary')
  await step('clearColumns')
  for (const i of [0, 4]) await click('[data-bind="col.' + i + '"]')
  await hold()
  await accept()
  assert.equal(await run('doc.sheets.at(-1).source.method'), 'calculate')
  assert.equal(await run('doc.sheets.at(-1).rows[2][4]'), 70)
  assert.equal(await run('doc.things.at(-1).chart.link.method'), 'xy')
})
