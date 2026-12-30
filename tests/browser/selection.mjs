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
  await cmd('smartSelect')
  await p.waitForSelector('[data-pval="mask.method"]')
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
  await drag(box, 0.19, 0.28, 0.3, 0.34)
  await idle()
  await btn('pickTool:remove')
  await drag(box, 0.25, 0.5, 0.75, 0.6)
  await idle()

  await field('mask.method').selectOption('Connected colors')
  await field('prompt.view').selectOption('black')
  await field('prompt.show').uncheck()
  await idle()
  await btn('pickTool:keep')
  await p.mouse.click(...pt(box, 0.6, 0.4))
  await idle()

  await field('prompt.result').selectOption('saved')
  await apply()
  await closed()
  await cmd('smartSelect')
  await field('mask.kind').selectOption('lasso')
  for (const [x, y] of [
    [0.25, 0.25],
    [0.5, 0.25],
    [0.5, 0.65],
    [0.25, 0.65],
  ])
    await p.mouse.click(...pt(box, x, y))
  await field('mask.snap').fill('65')
  await field('mask.snap').blur()
  await idle()
  await drag(box, 0.25, 0.25, 0.13, 0.3)
  await idle()

  await btn('undo')
  await idle()
  assert.equal(await p.locator('[data-corner]').count(), 4)
  await field('prompt.result').selectOption('keep')
  await apply()
  await closed()
  await cmd('imageLayers')
  await btn('mask')
  await field('showMask').check()
  await field('prompt.view').selectOption('white')
  await idle()

  await apply()
  await closed()
  await cmd('accept')
  await wait('!$("#lab").open')
  const recipe = await run('one().imageLab.recipe')
  assert.equal(recipe.rois.at(-1).type, 'mask')
  assert.ok(recipe.roi.rle.length)
  assert.equal(recipe.layers.at(-1).retain, true)
  assert.equal(recipe.layers.at(-1).mask.vertices.length, 4)
})
