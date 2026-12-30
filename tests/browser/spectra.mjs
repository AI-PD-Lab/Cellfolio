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

  await run("openDataLab({method:'spectrogram',view:'graph'})")
  await hold()
  await p.locator('[data-bind="option.signalLog"]').check()
  await fill('option.signalOverlap', 75)
  await p.keyboard.press('Tab')
  await hold()
  await step('side:style')
  await set('style.heat', 'viridis')
  await click('#lab details:has([data-bind="style.heatStepY"]):not([open]) > summary')
  await fill('style.heatStepY', 4)
  await p.keyboard.press('Tab')
  await hold()

  await accept()
  assert.equal(await run('doc.things.at(-1).chart.plot.continuousGrid'), true)
  assert.equal(await run('doc.things.at(-1).chart.style.heat'), 'viridis')
  assert.equal(await run('doc.things.at(-1).chart.style.heatStepY'), 4)
  assert.equal(await run('doc.things.at(-1).chart.link.options.signalOverlap'), 75)
  const table = {
    headers: ['Time', 'Signal'],
    rows: Array.from({ length: 192 }, (_, i) => [i / 32, Math.sin((i / 32) * 4 * Math.PI)]),
  }
  await run("openDataLab({method:'spectrum',table:" + JSON.stringify(table) + ",view:'graph'})")
  await hold()
  assert.equal(await p.locator('[data-bind="option.signalSegment"]').count(), 0)
  await set('option.signalMode', 'welch')
  await fill('option.signalSegment', 64)
  await p.keyboard.press('Tab')
  await hold()
  await wait('$("#dlPreview svg")?.textContent.includes("Welch spectrum")')
  await accept()
  assert.equal(await run('doc.things.at(-1).chart.link.options.signalSegment'), 64)
})
