import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run(
    'replaceDoc(engine.validate({name:"Color and light",w:840,h:530,things:[{kind:"ellipse",id:"a",x:90,y:102,w:321,h:304,color:"#597dc1"},{kind:"rect",id:"b",x:463,y:108,w:303,h:303,radius:36,color:"#4b709c"}]}))',
  )
  await run('setSelection(["a"])')
  const go = (k) => click('#lab [data-cmd="' + k + '"]')
  const field = (k) => p.locator('#lab [data-bind="' + k + '"]')
  const handle = (k) => p.locator('#lab [data-handle="' + k + '"]')
  const drag = async (selector, x, y) => {
    const box = await selector.boundingBox()
    const a = box.x + box.width / 2,
      b = box.y + box.height / 2
    await p.mouse.move(a, b)
    await p.mouse.down()
    await p.mouse.move(a + x, b + y, { steps: 8 })
    await p.mouse.up()
  }
  const choose = (k) => field('v.type').selectOption(k)
  const show = async () => {
    await click('#options [data-a=appearance]')
    await wait('!!$("#apPanel select")')
  }
  const apply = async () => {
    await go('accept')
    await wait('!$("#lab").open')
  }
  await show()

  await choose('tile')
  await field('tile.stamp').selectOption('chevron')
  await field('v.tiling').selectOption('mirror')
  await drag(handle('tileTurn'), -13, 25)
  await drag(handle('tileMove'), -10, 15)
  await field('tile.scale').check()

  await go('tile:icon')
  await p.locator('#tileSearch').fill('flask')
  await click('#tileResults button')
  await click('#labOverlay button[type=submit]')
  await wait('$("#labOverlay").hidden&&!!$("#apPreview image")')
  assert.ok(await run('Number($("#apPreview image").getAttribute("height"))>1'))

  await apply()
  assert.equal(await run('one().appearance.paints[0].source.kind'), 'icon')
  assert.ok(await run('one().appearance.paints[0].scaleWith'))
  assert.ok(await run('one().appearance.paints[0].angle>0'))
  assert.ok(await run('one().appearance.paints[0].shift[0]<0'))
  await run("setSelection(['b'])")
  await show()
  await choose('tile')
  await go('tile:layer')
  await click('#labOverlay button[type=submit]')
  await wait('$("#labOverlay").hidden&&!!$("#apPreview pattern")')
  await field('v.tiling').selectOption('brick')
  await field('tile.w').fill('42')
  await field('tile.h').fill('42')
  await go('tile:square')
  await apply()
  assert.equal(await run('one().appearance.paints[0].source.kind'), 'vector')

  await show()
  const upload = p.waitForEvent('filechooser')
  await go('tile:upload')
  const files = await upload
  const png = await p.locator('#apPreview svg').screenshot()
  await files.setFiles({ name: 'repeat.png', mimeType: 'image/png', buffer: png })
  await wait('!!$("#apPreview image")')
  await apply()
  assert.ok(await run('one().appearance.paints[0].source.src.startsWith("data:image/png;base64,")'))
  await click('[data-a=undo]')
  assert.equal(await run('doc.things[1].appearance.paints[0].source.kind'), 'vector')
})
