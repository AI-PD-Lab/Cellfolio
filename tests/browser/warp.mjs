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

  await btn('warp')
  await idle()
  const handles = () => p.locator('#pxCanvas circle[data-pin]:first-of-type')
  assert.equal(await field('wa.columns').inputValue(), '4')
  await drag(box, 1 / 3, 1 / 3, 0.48, 0.18)
  await idle()
  assert.equal(await field('wp.active').inputValue(), '5')
  const old = +(await field('wp.x').inputValue())
  await p.keyboard.press('ArrowRight')
  assert.ok(Math.abs(+(await field('wp.x').inputValue()) - old - 1) < 0.02)
  await field('wa.columns').selectOption('6')
  await idle()
  await drag(box, 0.8, 2 / 3, 0.69, 0.79)
  await idle()

  await more('warpAdd:perspective')
  await drag(box, 0, 0, 0.1, 0.09)
  await drag(box, 0.999, 0, 0.95, 0.02)
  await idle()

  await field('wa.inverse').check()
  await idle()
  await more('warpAdd:pins')
  await p.mouse.click(...pt(box, 0.6, 0.35))
  await drag(box, 0.56, 0.58, 0.67, 0.47)
  await idle()
  assert.equal(await field('wp.active').inputValue(), '1')

  await more('warpAdd:liquify')
  await btn('warpMode:freeze')
  await drag(box, 0.25, 0.5, 0.75, 0.5)
  await idle()

  assert.ok(await field('wb.preview').isChecked())
  await btn('warpMode:expand')
  await p.mouse.click(...pt(box, 0.33, 0.2))
  await idle()
  await btn('warpMode:clockwise')
  await drag(box, 0.63, 0.7, 0.84, 0.83)
  await idle()
  await btn('undo')
  await idle()
  await btn('redo')
  await idle()
  await btn('compare')
  await idle()

  await apply()
  await closed()
  await cmd('accept')
  await wait('!$("#lab").open')
  const layers = await run('one().imageLab.recipe.layers')
  assert.equal(layers.length, 4)
  assert.equal(layers[0].params.points.length, 24)
  assert.equal(layers[1].params.inverse, true)
  assert.equal(layers[2].params.points.length, 2)
  assert.ok(layers[2].params.points[1][2] > 0.65)
  assert.deepEqual(
    layers[3].strokes.map((v) => v.mode),
    ['freeze', 'expand', 'clockwise'],
  )
  await run('acts.editImageLab()')
  await wait('!$("#lab .lab-accept").disabled && $("#ilBitmap").naturalWidth>0')
  await cmd('imageLayers')
  await idle()
  assert.equal(await p.locator('.px-item').count(), 4)
  await btn('sel:0')
  assert.equal(await field('wa.columns').inputValue(), '6')
})
