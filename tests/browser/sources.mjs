import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run('acts.imageLab()')
  await wait('!$("#lab .lab-accept").disabled && $("#ilBitmap").naturalWidth>0')
  const cmd = (k) => click('#lab [data-cmd="' + k + '"]:visible'),
    apply = () => click('#labOverlay [type=submit]'),
    closed = () => wait('$("#labOverlay").hidden')
  const v = (k) => p.locator('#labOverlay [data-bind="new.' + k + '"]')
  await cmd('newImage')
  await v('name').fill('Drawing')
  await v('x').fill('640')
  await v('y').fill('480')
  await v('alpha').check()

  await apply()
  await closed()
  await cmd('imageLayers')
  await click('[data-px=add-paint]')
  const box = await p.locator('#pxFrame').boundingBox()
  await p.mouse.click(box.x + 0.4 * box.width, box.y + 0.5 * box.height)
  await wait('!$("#pxState").classList.contains("lab-busy")')
  await apply()
  await closed()
  await cmd('accept')
  await wait('!$("#lab").open')
  assert.equal(await run('one().imageLab.sources[0].canvas.transparent'), true)
  await run('acts.editImageLab()')
  await wait('!$("#lab .lab-accept").disabled && $("#ilBitmap").naturalWidth>0')
  await p
    .locator('#ilFile')
    .setInputFiles({
      name: 'raw-file.raw',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from(Array.from({ length: 2048 }, (_, i) => i % 256)),
    })
  await p.waitForSelector('.isource')
  await apply()
  await closed()
  await cmd('accept')
  await wait('!$("#lab").open')
  assert.equal(await run('one().imageLab.sources[0].raw.width'), 32)
  assert.equal(await run('one().imageLab.sources[0].raw.height'), 32)
})
