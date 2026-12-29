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

  await run("openDataLab({method:'peak_fit',view:'graph'})")
  await hold()
  await set('option.peakShape', 'voigt')
  await hold()
  await set('option.peakOffset', 'fixed')
  await fill('option.baseline', '0.3')
  await p.keyboard.press('Tab')
  await hold()

  await accept()
  assert.equal(await run('doc.things.at(-1).chart.link.options.peakShape'), 'voigt')
  assert.equal(await run('doc.things.at(-1).chart.link.options.baseline'), 0.3)
  assert.ok((await run("doc.things.at(-1).chart.plot.series.find(v=>v.name==='Observed').pointRadius")) < 2)
  const table = {
    headers: ['N', 'Weights'],
    rows: [
      [2, 1],
      [9, 1],
    ],
  }
  await run("openDataLab({method:'goodness',table:" + JSON.stringify(table) + ",view:'graph'})")
  await hold()
  assert.equal(await p.locator('[data-bind="option.iterations"]').count(), 0)
  await p.locator('[data-bind="option.gofSimulation"]').check()
  await fill('option.iterations', 499)
  await p.keyboard.press('Tab')
  await hold()
  await accept()
  assert.equal(await run('doc.things.at(-1).chart.link.options.iterations'), 499)
  const trace = {
    headers: ['Time', 'Signal'],
    rows: Array.from({ length: 35 }, (_, i) => [
      i * 0.2,
      2 + 8 * Math.exp(-0.4 * i * 0.2) + Math.sin(i) * 0.15 + (i === 5 ? 4 : 0),
    ]),
  }
  await run("openDataLab({method:'rout_curve',table:" + JSON.stringify(trace) + ",view:'graph'})")
  await hold()
  await p.locator('[data-bind="option.reviewRefit"]').check()
  await hold()
  await wait('$("#dlPreview svg")?.textContent.includes("Refit")')
  await accept()
  assert.equal(await run("doc.things.at(-1).chart.plot.series.find(v=>v.name==='Review').points.length"), 1)
})
