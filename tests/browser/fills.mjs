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
  assert.equal(await field('opacity').inputValue(), '100')
  await field('gradient').selectOption('ellipse')
  await btn('grAdd')
  await field('stop.opacity').fill('40')
  await field('stop.opacity').blur()
  await field('mode').selectOption('oklab')
  await field('stop.preset').selectOption('Alpine')
  await idle()
  assert.equal(await p.locator('#pxTrack button').count(), 4)
  const track = await p.locator('#pxTrack').boundingBox()
  await drag(track, 0.3333, 0.5, 0.18, 0.5)
  assert.ok(+(await field('stop.position').inputValue()) < 22)
  await btn('axes')
  await drag(box, 0.5, 0.5, 0.35, 0.3)
  assert.ok(Math.abs(+(await field('cx').inputValue()) - 35) < 2)
  await field('span').fill('52')
  await field('span').blur()
  const gr = (k) => p.locator('[data-axis="' + k + '"]').boundingBox()
  const pt0 = await gr('aspect')
  await p.mouse.move(pt0.x + pt0.width * 0.5, pt0.y + pt0.height * 0.5)
  await p.mouse.down()
  await p.mouse.move(...pt(box, 0.35, 0.49), { steps: 8 })
  await p.mouse.up()
  await idle()
  assert.ok(+(await field('aspect').inputValue()) < 99)

  await field('pattern').selectOption('honeycomb')
  await field('weight').fill('30')
  await field('paper').fill('85')
  await field('paper').blur()
  await idle()

  await btn('hand')
  await btn('color:patternColor')
  await idle()
  await p.mouse.click(...pt(box, 0.6, 0.4))
  await idle()
  assert.notEqual(await field('patternColor').inputValue(), '#343752')
  await btn('mask')
  await field('mask.kind').selectOption('spiral')
  await btn('axes')
  await p.mouse.click(...pt(box, 0.75, 0.35))
  await field('mask.turns').fill('2')
  await field('mask.turns').blur()
  await idle()

  await fx('focus')
  await btn('axes')
  await p.mouse.click(...pt(box, 0.4, 0.32))
  await idle()

  await btn('undo')
  await btn('redo')
  await idle()
  await apply()
  await closed()
  await cmd('accept')
  await wait('!$("#lab").open')
  const layers = await run('one().imageLab.recipe.layers')
  assert.equal(layers[0].stops.length, 4)
  assert.equal(layers[0].mask.kind, 'spiral')
  assert.ok(Math.abs(layers[0].mask.cx - 75) < 1)
  assert.ok(Math.abs(layers[1].params.x - 40) < 1)
})
