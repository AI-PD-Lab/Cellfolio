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

  await more('add-fill')
  await field('name').fill('Nuclei α')
  await field('name').blur()
  await field('opacity').fill('40')
  await field('opacity').blur()
  await btn('mask')
  await field('mask.kind').selectOption('ellipse')
  await idle()
  await apply()
  await closed()
  const exportLayers = async (fmt) => {
    await cmd('downloads')
    await p.locator('#labOverlay select').selectOption(fmt)
    const got = p.waitForEvent('download')
    await apply()
    const f = await got
    assert.ok(f.suggestedFilename().endsWith('.' + fmt))
    const b = []
    for await (const part of await f.createReadStream()) b.push(part)
    await closed()
    return { name: 'image.' + fmt, mimeType: 'application/octet-stream', buffer: Buffer.concat(b) }
  }
  const file = await exportLayers('psd')
  const ora = await exportLayers('ora')
  await p.locator('#ilFile').setInputFiles(file)
  await p.waitForSelector('[data-bind="importLayer"]')

  await apply()
  await closed()
  await cmd('imageLayers')
  await p.waitForSelector('#pxAdd')
  assert.equal(await p.locator('.px-item').count(), 2)
  assert.equal(await field('part').inputValue(), '1')
  assert.ok(await field('usePartMask').isChecked())
  await field('usePartMask').uncheck()
  await idle()
  await btn('eye:0')
  await idle()
  await btn('baseVisible')
  await idle()
  await btn('undo')
  await idle()
  await btn('sel:1')

  await apply()
  await closed()
  await p.locator('#ilFile').setInputFiles(ora)
  await p.waitForSelector('[data-bind="importLayer"]')
  await p.locator('[data-bind="importLayer"]').selectOption('1')
  await apply()
  await closed()
  await cmd('accept')
  await wait('!$("#lab").open')
  const lab = await run('one().imageLab')
  assert.equal(lab.sources[0].part, 1)
  assert.ok(!lab.recipe.layers?.length)
})
