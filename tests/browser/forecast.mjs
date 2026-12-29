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

  await run("openDataLab({method:'holt_winters',view:'graph'})")
  await hold()
  await fill('option.seriesReserve', 12)
  await p.keyboard.press('Tab')
  await hold()
  await wait('$("#dlPreview svg")?.textContent.includes("Holdout")')
  assert.equal(await p.locator('[data-bind="option.seriesHorizon"]').count(), 0)
  await set('option.holtTrend', 'none')
  await hold()
  assert.equal(await p.locator('[data-bind="option.holtDamped"]').count(), 0)
  await accept()
  assert.equal(await run('doc.things.at(-1).chart.link.options.seriesReserve'), 12)
  assert.equal(
    await run('doc.things.at(-1).chart.plot.series.find(v=>v.name==="Holdout").points.length'),
    12,
  )
})
