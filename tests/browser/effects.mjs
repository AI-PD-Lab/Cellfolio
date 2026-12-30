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

  const gallery = async () => {
    await click('#pxToolbar [data-px=gallery]')
    await wait(
      'document.querySelector(".px-gallery footer span")?.textContent.includes("full size")||document.querySelector(".px-gallery footer span")?.textContent.includes("unavailable")',
    )
    assert.match(await p.locator('.px-gallery footer span').innerText(), /full size/)
  }
  await gallery()
  assert.ok((await p.locator('.fx-add').count()) >= 100)
  const category = await p.locator('[data-fx-group="Illustration"]').boundingBox()
  assert.ok(category.width > 130 && category.height < 65)
  await click('[data-fx-group="Illustration"]')

  await click('[data-fx-star="screen"]')
  await click('[data-fx-group=star]')
  await click('[data-fx-pick=screen]')
  await idle()
  assert.equal(await field('params.size').inputValue(), '8')
  await field('params.mode').selectOption('CMYK')
  await idle()
  await field('params.size').fill('12')
  await field('params.size').blur()
  await idle()

  await gallery()
  await click('[data-fx-group="Optics"]')

  await p.locator('.px-gallery input').fill('color vision')
  await p.keyboard.press('Enter')
  await idle()
  assert.equal(await field('params.mode').inputValue(), 'Deuteranopia')
  await field('params.mode').selectOption('Protanopia')
  await idle()
  await btn('compare')
  await idle()

  await gallery()
  await p.keyboard.press('Escape')
  await wait('!document.querySelector(".px-gallery")')
  assert.ok(!(await run('$("#labOverlay").hidden')))
  await apply()
  await closed()
  await cmd('accept')
  await wait('!$("#lab").open')
  const layers = await run('one().imageLab.recipe.layers')
  assert.equal(layers[0].effect, 'screen')
  assert.equal(layers[1].params.mode, 'Protanopia')
})
