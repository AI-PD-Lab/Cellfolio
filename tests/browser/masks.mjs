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

  await fx('light')
  await idle()
  await btn('mask')
  await field('mask.kind').selectOption('hue')
  await idle()
  await field('mask.hue').fill('240')
  await field('mask.hue').blur()
  await idle()
  await field('showMask').check()
  await idle()

  await btn('maskAdd')
  await field('mask.kind').selectOption('curve')
  await idle()
  const curve = await p.locator('.px-curve > svg').boundingBox()
  await drag(curve, 0.53, 0.45, 0.71, 0.13)
  await idle()
  assert.equal(await p.locator('.px-curve > svg circle').count(), 3)

  await btn('maskAdd')
  await field('mask.combine').selectOption('add')
  await field('mask.kind').selectOption('frequency')
  await field('mask.coarse').fill('4')
  await field('mask.coarse').blur()
  await idle()

  await btn('maskMove:-1')
  await idle()
  await btn('hide')
  await drag(box, 0.5, 0.5, 0.35, 0.3)
  await idle()
  await btn('maskToggle:2')
  await idle()
  await btn('maskCopy')
  await idle()
  await btn('clearMask')
  await idle()
  await btn('maskChoose:2')
  assert.equal(await field('mask.kind').inputValue(), 'curve')
  await field('showMask').uncheck()
  await idle()
  await apply()
  await closed()
  await cmd('accept')
  await wait('!$("#lab").open')
  const layers = await run('one().imageLab.recipe.layers')
  assert.equal(layers[0].mask.hue, 240)
  assert.equal(layers[0].masks[0].strokes[0].mode, 'hide')
  assert.equal(layers[0].masks[1].knots.length, 3)
  assert.equal(layers[0].masks[1].visible, false)
  await run('acts.editImageLab()')
  await wait('!$("#lab .lab-accept").disabled && $("#ilBitmap").naturalWidth>0')
  await cmd('imageLayers')
  await idle()
  await btn('msk:0')
  assert.equal(await p.locator('.px-mselect').count(), 3)
  await btn('maskChoose:1')
  assert.equal(await field('mask.coarse').inputValue(), '4')
})
