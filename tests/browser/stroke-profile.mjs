import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  await run(
    'replaceDoc(engine.validate({name:"Signal flow",w:840,h:530,things:[{kind:"line",id:"l",x:120,y:310,w:530,h:115,ry:true,bend:0.72,weight:38,color:"#217f88"}]}))',
  )
  const go = (k) => click('#lab [data-cmd="' + k + '"]'),
    field = (k) => p.locator('#ptInspector [data-bind="' + k + '"]'),
    pt = (k) => p.locator('#ptSurface [data-point="width-' + k + '"]')
  const open = async () => {
    await run('setSelection(["l"]);acts.pressure()')
    await wait('!!$("#ptPressure")&&!!$("#ptSurface [data-point=width-left-1]")')
  }
  const drag = async (k, x, y, shift = false) => {
    const a = pt(k)
    await a.hover()
    const box = await a.boundingBox()
    const u = box.x + box.width / 2,
      v = box.y + box.height / 2
    await p.mouse.move(u, v)
    if (shift) await p.keyboard.down('Shift')
    await p.mouse.down()
    await p.mouse.move(u + x, v + y, { steps: 10 })
    await p.mouse.up()
    if (shift) await p.keyboard.up('Shift')
  }
  const set = async (k, n) => {
    await field(k).fill(String(n))
    await field(k).press('Tab')
  }

  const near = (a, b, t = 0.01) => assert.ok(Math.abs(a - b) < t, a + ' vs ' + b)
  const src = await run('JSON.stringify(doc)')
  await open()
  await drag('left-2', -12, -56, true)
  const left = +(await field('edgeLeft').inputValue())
  assert.ok(left > 40)
  near(+(await field('edgeRight').inputValue()), 25.65)
  await drag('at-2', 56, -5)
  const pos = +(await field('pressureX').inputValue())
  assert.ok(pos > 50 && pos < 85)
  await set('edgeRight', 13)
  await go('pressureSwap')
  near(+(await field('edgeLeft').inputValue()), 13)
  near(+(await field('edgeRight').inputValue()), left)
  await go('pressureCenter')
  near(+(await field('edgeLeft').inputValue()), (left + 13) / 2)
  await go('undo')
  near(+(await field('edgeLeft').inputValue()), 13)
  await go('accept')
  const view = () => run('PathStudio.inspect(one(),{pressure:true}).pressure')
  const h = (await view()).handles[2]
  near(h.left, 13)
  near(h.right, left)
  near(h.at * 100, pos)
  const original = await run('JSON.stringify(doc)')
  await open()
  const ptxy = await pt('path').evaluate((path) => {
    const point = path.getPointAtLength(path.getTotalLength() * 0.72).matrixTransform(path.getScreenCTM())
    return [point.x, point.y]
  })
  await p.mouse.click(...ptxy)
  await wait('$("#ptPressure").querySelectorAll("circle").length===6')
  await pt('at-3').click({ modifiers: ['Alt'] })
  await wait('$("#ptPressure").querySelectorAll("circle").length===5')
  await go('accept')
  const next = (await view()).handles
  near(next[2].left, 13)
  assert.equal(next.length, 5)
  near(next[2].at * 100, pos)
  if ((await run('JSON.stringify(doc)')) !== original) await run('acts.undo()')
  await run('acts.undo()')
  assert.equal(await run('JSON.stringify(doc)'), src)
  await run(
    'replaceDoc(engine.validate({name:"Signal flow",w:840,h:530,things:[{kind:"line",id:"l",x:120,y:255,w:530,h:115,ry:true,bend:0.72,weight:38,color:"#217f88",layerName:"Transport"},{kind:"line",id:"b",x:115,y:425,w:530,h:115,ry:true,bend:0.72,weight:23,color:"#5754BA",layerName:"Secondary path"}]}))',
  )
  const multi = async (ids) => {
    await run('setSelection(' + JSON.stringify(ids) + ');acts.pressure()')
    await wait('!!$("#ptPressure")')
  }
  await multi(['l'])
  assert.equal(await p.locator('.pt-width-shapes button').count(), 20)
  await go('widthShape:arrow')
  assert.equal(await field('smooth').isChecked(), false)
  await go('accept')
  await wait('!$("#lab").open')
  await multi(['l', 'b'])
  await go('widthShape:spindle')
  assert.equal(await field('sameWidth').isChecked(), false)
  await go('accept')
  await wait('!$("#lab").open')
  assert.deepEqual(await run('doc.things.map(o=>o.construction.settings.width).map(Math.round)'), [38, 23])
  await multi(['l', 'b'])
  await field('sameWidth').check()
  await field('width').fill('40')
  await field('width').press('Tab')
  await go('widthShape:scallop')
  await go('mirrorProfile')
  await go('accept')
  await wait('!$("#lab").open')
  assert.ok(
    await run(
      'doc.things.every(o=>o.construction.settings.profile.length===9&&o.construction.settings.width===40)',
    ),
  )
  await multi(['l', 'b'])
  await go('centerProfile')
  await go('accept')
  await wait('!$("#lab").open')
  assert.ok(await run('doc.things.every(o=>o.construction.settings.profile.every(p=>p[2]===0))'))
  console.log('✓ Independent sides, preset gallery, relative widths, joint editing and source preservation')
})
