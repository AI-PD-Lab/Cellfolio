import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run('acts.imageLab()')
  await wait('!$("#lab .lab-accept").disabled && $("#ilBitmap").naturalWidth>0')
  const cmd = (k) => click('#lab [data-cmd="' + k + '"]:visible'),
    apply = () => click('#labOverlay [type=submit]'),
    closed = () => wait('$("#labOverlay").hidden')
  const btn = (k) => click('[data-px="' + k + '"]:visible'),
    field = (k) => p.locator('[data-pval="' + k + '"]').first(),
    fx = (k) => p.locator('#pxAdd').selectOption(k)
  const idle = async () => {
    await wait('$("#pxState")&&!$("#pxState").classList.contains("lab-busy")')
    const m = await run('$("#labOverlay .lab-error").textContent')
    assert.equal(m, '')
  }
  await cmd('examples')
  await p.locator('#labOverlay select').selectOption('rgb')
  await apply()
  await closed()
  await cmd('imageLayers')
  await p.waitForSelector('#pxAdd')
  const pt = (box, x, y) => [box.x + x * box.width, box.y + y * box.height]
  const drag = async (box, x, y, xx, yy) => {
    await p.mouse.move(...pt(box, x, y))
    await p.mouse.down()
    await p.mouse.move(...pt(box, xx, yy), { steps: 8 })
    await p.mouse.up()
  }
  const box = await p.locator('#pxFrame').boundingBox()
  const more = async (k) => {
    await click('#pxMore summary')
    await btn(k)
    await idle()
  }

  await idle()
  const sample = async () => Buffer.from(await run('$("#pxImage").src.split(",")[1]'), 'base64')
  const before = await sample()
  await fx('color_lut')
  await idle()
  const gr = (k) => p.locator('[data-gr="' + k + '"]'),
    act = (k) => click('[data-grade="' + k + '"]')
  await click('.gr-presets summary')
  await click('[data-look=Cyanotype]')
  await idle()

  const after = await sample()
  assert.notDeepEqual(before, after)
  await click('.gr-presets summary')
  await click('.px-grade details:has([data-gr=before]) summary')
  await gr('before').setInputFiles({ name: 'original.png', mimeType: 'image/png', buffer: before })
  await gr('after').setInputFiles({ name: 'Cool grade.png', mimeType: 'image/png', buffer: after })
  await act('infer')
  await wait('$(".px-grade .gr-fit")')
  await idle()
  assert.match(await run('$(".gr-fit").textContent'), /RMSE/)

  await click('.px-grade details:has([data-gr=format]) summary')
  await gr('source').selectOption('all')
  await gr('size').selectOption('17')
  const event = p.waitForEvent('download')
  await act('save')
  const dl = await event
  assert.match(dl.suggestedFilename(), /\.cube$/)
  const nodeFs = await import('node:fs/promises')
  const buffer = await nodeFs.readFile(await dl.path())
  assert.match(buffer.toString(), /LUT_3D_SIZE 17/)
  await idle()
  const opening = p.waitForEvent('filechooser')
  await act('open')
  await (await opening).setFiles({ name: 'test.cube', mimeType: 'text/plain', buffer })
  await wait('$(".gr-presets summary").textContent.includes("Color adjustments")')
  await idle()
  await btn('undo')
  await idle()
  assert.match(await run('$(".gr-presets summary").textContent'), /Cool grade/)
  await btn('redo')
  await idle()
  await apply()
  await closed()
  await cmd('imageLayers')
  await p.waitForSelector('.gr-presets summary')
  assert.match(await run('$(".gr-presets summary").textContent'), /Color adjustments/)
  await idle()
  console.log(
    '✓ Compare a color grade, estimate a LUT from two images, export, reimport, undo, redo and reopen',
  )
})
