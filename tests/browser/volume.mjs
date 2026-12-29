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

  await step('examples')
  await p.locator('#labOverlay select').selectOption('volume')
  await click('.lab-pop [type=submit]')
  await wait('$("#labOverlay").hidden')
  await valid()
  await step('volume')
  const done = async () =>
    await wait(
      'document.querySelector(".vol-status")?.hidden||document.querySelector(".lab-pop .lab-error")?.textContent',
    )
  const view = async () => {
    await done()
    assert.equal(await p.locator('.lab-pop .lab-error').textContent(), '')
    assert.equal(await p.locator('.lab-pop [type=submit]').isEnabled(), true)
  }
  const setting = (k) => p.locator('[data-bind="vol.' + k + '"]')
  await view()

  const frame = await p.locator('.vol-screen').boundingBox()
  await p.mouse.move(frame.x + frame.width * 0.55, frame.y + frame.height * 0.29)
  await p.mouse.down()
  await p.mouse.move(frame.x + frame.width * 0.45, frame.y + frame.height * 0.5, { steps: 4 })

  await p.mouse.up()
  await view()
  const angle = await setting('azimuth').inputValue()
  assert.notEqual(angle, '25')
  await step('vol:ortho')
  await view()
  const z = await setting('z').inputValue()
  const area = await p.locator('.vol-screen').boundingBox()
  await p.mouse.click(area.x + area.width * 0.46, area.y + area.height * 0.83)
  await view()
  assert.notEqual(await setting('z').inputValue(), z)

  await step('vol:surface')
  await view()
  await setting('threshold').fill('14000')
  await setting('largest').check()
  await setting('measure').check()
  await view()
  await click('[data-fold="volMotion"] summary')
  await p.locator('[data-bind="orbit.format"]').selectOption('sheet')
  await p.locator('[data-bind="orbit.size"]').fill('116')
  await p.locator('[data-bind="orbit.frames"]').fill('3')
  const download = p.waitForEvent('download')
  await step('vol:animate')
  assert.match((await download).suggestedFilename(), /angles.*png$/)
  await view()

  await click('.lab-pop [type=submit]')
  await wait('$("#labOverlay").hidden')
  await valid()

  await step('accept')
  await wait('!$("#lab").open')
  const data = await run('doc.things.at(-1).imageLab')
  assert.equal(data.recipe.steps[0].op, 'volume.measure')
  assert.equal(data.recipe.steps[0].params.threshold, 14000)
  assert.equal(data.recipe.presentation.mode, 'surface')
  assert.equal(data.recipe.presentation.largest, true)
  assert.equal(data.recipe.presentation.azimuth, +angle)
  await run('openImageLab({target:doc.things.at(-1)})')
  await wait('$("#ilBitmap").naturalWidth>0')
  await step('volume')
  await view()
  assert.equal(await setting('threshold').inputValue(), '14000')
  await step('vol:remove')
  await wait('$("#labOverlay").hidden')
  await step('accept')
  await wait('!$("#lab").open')
  assert.equal(await run('doc.things.at(-1).imageLab.recipe.presentation'), undefined)
})
