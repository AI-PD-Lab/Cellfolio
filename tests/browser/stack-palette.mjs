import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
import { packed, palette } from '../packed-fixture.mjs'

await inStudio(async ({ page: p, run, click, wait }) => {
  const step = (cmd) => click('#lab [data-cmd="' + cmd + '"]:visible')
  const submit = () => click('.lab-pop [type=submit]')
  const open = async (options) => {
    await p.setInputFiles('#ilRangeFile', {
      name: 'Labels.tif',
      mimeType: 'image/tiff',
      buffer: packed(options),
    })
    await wait('!!$("#swPlane")&&!$("#swPlane").hidden&&!$("#swViewMessage").textContent')
    return run('Array.from($("#swPlane canvas").getContext("2d").getImageData(0,0,2,1).data)')
  }
  await run('openImageLab()')
  await wait('$("#ilBitmap").naturalWidth>0')
  assert.deepEqual(await open({ bits: 1, mask: true }), [0, 0, 0, 255, 255, 255, 255, 255])
  await p.keyboard.press('Escape')
  await wait('$("#labOverlay").hidden')
  assert.deepEqual(
    await open({ bits: 2, colors: palette, le: false, compression: 8 }),
    [251, 251, 251, 255, 25, 85, 154, 255],
  )
  assert.match(await p.locator('#swValues').textContent(), /4 colors · indices 0 to 3/)
  await submit()
  await wait('!!$(".il-range-detail")')
  assert.match(await p.locator('.il-range-detail').textContent(), /4 colors · 2-bit/)
  const preview = () => wait('document.querySelector("[data-pal-state]")?.textContent==="Preview"')
  await step('palette')
  await preview()
  assert.equal(await p.locator('[data-pal-index] option').count(), 4)
  assert.equal(await p.locator('[data-pal-mode]').inputValue(), 'steps')
  assert.equal(await p.locator('[data-pal-name]').inputValue(), 'TIFF palette')
  await p.locator('[data-pal-hex]').fill('#ae77ff')
  await p.locator('[data-pal-hex]').blur()
  await preview()
  await submit()
  await p.waitForTimeout(330)
  await wait('!$("#labStatus").classList.contains("lab-busy")')
  await step('accept')
  await wait('!$("#lab").open')
  const data = await run('doc.things.at(-1).imageLab')
  assert.ok(data.recipe.display.channels[0].palette.colors.includes('#ae77ff'))
  const src = data.sources[0]
  assert.equal(src.raw.window.sampleBits, 2)
  assert.equal(src.raw.window.palette16.length, 48)
  assert.deepEqual([...Buffer.from(src.bytes, 'base64').subarray(0, 5)], [0, 1, 2, 3, 0])
  await run('openImageLab({target:doc.things.at(-1)})')
  await wait('!!$(".il-range-detail")')
  await step('palette')
  await preview()
  assert.equal(await p.locator('[data-pal-index] option').count(), 4)
})
