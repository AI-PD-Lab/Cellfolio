import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run('openImageLab()')
  const step = (cmd) => click('#lab [data-cmd="' + cmd + '"]:visible')
  const valid = async () => {
    await p.waitForTimeout(330)
    await wait('!$("#labStatus").classList.contains("lab-busy")')
    const err = await run('$("#labStatus").textContent')
    assert(!(await run('$("#labStatus").classList.contains("lab-error")')), err)
  }
  await wait('$("#ilBitmap").naturalWidth>0')

  await p.locator('#ilSearch').fill('calculated channel')
  await step('op:pixels.channel')
  await valid()
  await step('pixelGuide')
  assert.match(await p.locator('.il-pixel-guide').textContent(), /percentile/)
  await click('.lab-pop [type=submit]')
  await p.locator('[data-bind=pixelExample]').selectOption({ label: 'Normalized channel difference' })
  await valid()
  await p.locator('[data-bind="arg.label"]').fill('Contrast')
  await p.keyboard.press('Tab')
  await valid()

  await step('apply')
  await valid()
  assert.equal(await p.locator('#ilOutputs [data-bind=image]').inputValue(), '1')
  await step('accept')
  await wait('!$("#lab").open')
  const data = await run('doc.things.at(-1).imageLab')
  assert.equal(data.recipe.steps[0].op, 'pixels.channel')
  assert.equal(data.recipe.steps[0].params.label, 'Contrast')
  assert.match(data.recipe.steps[0].params.formula, /channel\(2\)/)
  await run('openImageLab({target:doc.things.at(-1)})')
  await wait('$("#ilBitmap").naturalWidth>0')
  assert.equal(await p.locator('#ilOutputs [data-bind=image]').inputValue(), '1')
})
