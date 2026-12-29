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

  const preview = async () =>
    await wait('document.querySelector("[data-pal-state]")?.textContent==="Preview"')
  const map = async (k) => click('[data-lut="' + k + '"]')
  const old = await run('$("#ilBitmap").src')
  await step('palette')
  await preview()
  assert.ok(await p.locator('.lab-pop').evaluate((el) => el.scrollHeight <= el.clientHeight + 1))

  await click('.pal-option[title="Midnight mint"]')
  await wait('document.querySelector("[data-pal-name]")?.value==="Midnight mint"')
  await preview()
  await map('add')
  await p.locator('[data-pal-pos]').fill('14.5')
  await p.keyboard.press('Tab')
  await p.locator('[data-pal-name]').fill('My map')
  await p.locator('[data-pal-hex]').fill('#ae77ff')
  await p.locator('[data-pal-mode]').selectOption('linear')
  await preview()
  await map('save')
  await wait('document.querySelector(".pal-option.is-on")?.title==="My map"')

  assert.equal(await run('$("#ilBitmap").src===document.querySelector(".pal-preview img").src'), false)
  await click('.lab-pop [type=submit]')
  await valid()
  assert.notEqual(await run('$("#ilBitmap").src'), old)
  await step('accept')
  await wait('!$("#lab").open')
  const data = await run('doc.things.at(-1).imageLab')
  const palette = data.recipe.display.channels[0].palette
  assert.equal(palette.colors[1], '#ae77ff')
  assert.equal(palette.positions[1], 0.145)
  assert.equal(palette.mode, 'linear')
  assert.equal(palette.name, 'My map')
  await run('openImageLab({target:doc.things.at(-1)})')
  await wait('$("#ilBitmap").naturalWidth>0')
  await step('palette')
  await preview()
  assert.equal(await p.locator('[data-pal-name]').inputValue(), 'My map')
  await p
    .locator('[data-pal-file]')
    .setInputFiles({
      name: 'Colors.lut',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from(Array.from({ length: 768 }, (_, i) => i % 256)),
    })
  await wait('document.querySelector("[data-pal-name]")?.value==="Colors"')
  await preview()
  assert.equal(await p.locator('[data-pal-index] option').count(), 256)
  await map('reduce')
  await wait('document.querySelectorAll("[data-pal-index] option").length===5')
  assert.equal(await p.locator('[data-pal-index] option').count(), 5)
  await map('reverse')
  assert.equal(await p.locator('[data-pal-hex]').inputValue(), '#000000')
  await p.locator('.lab-pop [data-cmd=dismiss]').last().click()
  await p.locator('#lab [data-bind="channel.lut"]').selectOption('Fire')
  await valid()
  await step('accept')
  await wait('!$("#lab").open')
  const ch = await run('doc.things.at(-1).imageLab.recipe.display.channels[0]')
  assert.equal(ch.palette, undefined)
  assert.equal(ch.lut, 'Fire')
})
