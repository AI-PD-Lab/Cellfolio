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
  await choose('diffusion')
  await wait('!!$("#apPreview image")')
  await drag(handle('source-0-1'), 65, 80)
  await go('field:pick:2')
  await field('field.color').fill('#36cdca')
  await field('field.tool').selectOption('polyline')
  await go('field:draw')
  await drag(p.locator('#apPreview svg'), 95, 100)
  await wait('!!$("#apPreview [data-handle=source-3-0]")')
  await field('field.color').fill('#b35a9a')

  await go('undo')
  await go('redo')
  await apply()
  assert.equal(await run('one().appearance.paints[0].sources.length'), 4)
  assert.ok(await run('one().appearance.paints[0].sources[3].points.length>4'))
  await run("setSelection(['b'])")
  await show()
  await choose('mesh')
  await drag(handle('mesh-4'), 81, -90)
  await field('field.color').fill('#ffde6b')

  await apply()
  assert.ok(await run('one().appearance.paints[0].nodes[4].x > .6'))
  assert.equal(await run('one().appearance.paints[0].nodes[4].color.toLowerCase()'), '#ffde6b')

  await show()
  await field('field.rows').selectOption('4')
  assert.equal(await p.locator('#apPreview [data-handle]').count(), 12)
  await choose('conical')
  await go('plusStop')
  await field('stop.color').fill('#cc3784')
  await field('v.interpolation').selectOption('linear')
  await field('stop.mid').press('ArrowRight')
  await drag(handle('ramp-1'), 35, -15)
  await drag(p.locator('#apPanel [data-stop="1"]'), -12, 0)
  await p.locator('#apPanel .ap-track').click({ position: { x: 46, y: 7 } })

  await apply()
  assert.equal(await run('one().appearance.paints[0].stops.length'), 4)
  assert.equal(await run('one().appearance.paints[0].interpolation'), 'linear')
  await click('[data-a=undo]')
  assert.equal(await run('doc.things[1].appearance.paints[0].type'), 'mesh')
})
