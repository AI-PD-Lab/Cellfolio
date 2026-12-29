import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run(
    'replaceDoc(engine.validate({name:"Appearance",w:820,h:510,things:[{kind:"rect",id:"a",x:164,y:66,w:415,h:322,radius:36,rot:-9,color:"#238D97",stroke:"#145292",weight:3},{id:"b",kind:"ellipse",x:233,y:68,w:360,h:350,color:"#ca7757"}]}))',
  )
  await wait('doc.name==="Appearance"')
  await run('setSelection(["a"])')
  const go = (k) => click('#lab [data-cmd="' + k + '"]'),
    field = (k) => p.locator('#lab [data-bind="' + k + '"]')
  const dragHandle = async (k, dx, dy) => {
    const box = await p.locator('#lab [data-handle="' + k + '"]').boundingBox()
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await p.mouse.down()
    await p.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy, { steps: 10 })
    await p.mouse.up()
  }
  await click('#options [data-a=appearance]')
  await wait('!!$("#apStack .ap-item")')
  await go('pick:paints:0')
  await field('v.type').selectOption('linear')
  await go('plusStop')
  await field('stop.color').fill('#8df5c8')
  await dragHandle('start', 112, -89)

  await go('add:paints:stroke')
  await field('v.side').selectOption('outside')
  await field('v.width').fill('12')
  await field('v.type').selectOption('dots')
  await field('v.thickness').press('ArrowRight')
  await field('add:effects').selectOption('bevel')
  await field('add:effects').selectOption('shadow')
  await field('v.y').fill('16')
  await field('v.x').fill('13')
  await field('v.color').fill('#234762')

  await field('add:masks').selectOption('ellipse')
  await dragHandle('size', -55, -72)
  await dragHandle('center', 30, 20)
  await go('compare')
  await go('compare')

  await go('duplicate')
  await go('undo')
  await go('scope:page')

  await go('copy')
  await p.locator('#labOverlay input').fill('Sea glass')
  await click('#labOverlay button[type=submit]')
  await go('accept')
  await wait('!$("#lab").open')
  assert.equal(await run('one().appearance.paints[0].stops[1][1]'), '#8df5c8')
  assert.ok(await run('one().appearance.paints[0].start[0]>.05'))
  assert.equal(await run('one().appearance.paints[2].width'), 12)
  assert.equal(await run('one().appearance.effects[1].y'), 16)
  assert.equal(await run('one().appearance.masks.length'), 1)
  assert.ok(await run('one().appearance.masks[0].w<1'))
  await run('setSelection(["b"]);acts.appearance()')
  await go('styles')
  await click('#labOverlay button[type=submit]')
  await go('accept')
  assert.equal(await run('one().appearance.effects[0].kind'), 'bevel')
  await run('setSelection(["a","b"]);acts.shapeMask()')

  assert.ok(await run('doc.things[1].hidden'))
  assert.equal(await run('one().appearance.masks[1].kind'), 'path')
  await run('acts.undo()')
  assert.ok(await run('!doc.things[1].hidden'))
  console.log('PASS · Multi-stop gradients, painted outlines, mask handles, effects, styles and clip undo')
})
