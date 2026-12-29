import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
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

  await run("openDataLab({method:'xy',view:'graph'})")
  await hold()
  await click('#lab [data-cmd=style]')
  await click('[data-fold="axisGaps"] summary')
  await click('[data-cmd="addGap:x"]')
  await fill('gap.0.from', 3.5)
  await fill('gap.0.to', 7.5)
  await p.keyboard.press('Tab')
  await click('[data-cmd="addGap:y"]')
  await set('style.breakSymbol', 'zigzag')
  await hold()
  assert.equal(await run('$("#dlPreview svg").querySelectorAll("clipPath").length'), 4)
  assert.ok((await p.locator('.dl-gap-note').textContent()).includes('4 plotted'))

  await click('[data-cmd="removeGap:1"]')
  await hold()
  await accept()
  assert.equal(await run('doc.things.at(-1).chart.style.axisBreaks.length'), 1)
  await run("openDataLab({target:doc.things.at(-1),view:'graph'})")
  await hold()
  await fill('gap.0.to', 1)
  await wait('$("#dlPreview .lab-placeholder")')
  await fill('gap.0.to', 8)
  await hold()

  await accept()
  assert.equal(await run('doc.things.at(-1).chart.style.axisBreaks[0].to'), 8)
})
