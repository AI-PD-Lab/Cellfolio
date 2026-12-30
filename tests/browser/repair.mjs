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

  await more('add-repair')
  await drag(box, 0.65, 0.6, 0.7, 0.5)
  await idle()
  await btn('edit')
  await field('params.method').selectOption('Heal patch')
  await btn('patchTool')
  await drag(box, 0.65, 0.6, 0.3, 0.2)
  await idle()
  assert.ok(Math.abs(+(await field('params.dx').inputValue()) + 140) < 2)

  await field('params.method').selectOption('Texture')
  await field('params.search').fill('96')
  await field('params.search').blur()
  await idle()

  await btn('compare')
  await idle()
  await apply()
  await closed()
  await cmd('accept')
  await wait('!$("#lab").open')
  const layer = await run('one().imageLab.recipe.layers.at(-1)')
  assert.equal(layer.kind, 'repair')
  assert.equal(layer.params.method, 'Texture')
  assert.ok(layer.mask.strokes[0].points.length > 2)
})
