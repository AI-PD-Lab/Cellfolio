import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run(
    'replaceDoc(engine.validate({name:"Vector lab",w:840,h:500,things:[{kind:"rect",id:"a",x:200,y:90,w:240,h:216,radius:12,color:"#4D9BD8",stroke:"#3967B4",weight:5},{kind:"ellipse",id:"b",x:332,y:118,w:260,h:240,color:"#48CCBC"},{kind:"line",id:"l",x:60,y:260,w:405,h:80,ry:true,bend:0.5,weight:16,color:"#F1A45D"}]}))',
  )
  const go = (k) => click('#lab [data-cmd="' + k + '"]'),
    field = (k) => p.locator('#lab [data-bind="' + k + '"]')
  const open = async (ids) => {
    await run('setSelection(' + JSON.stringify(ids) + ')')
    await click('#options [data-a=pathStudio]')
    await wait('!!$("#ptTools")')
  }
  const drag = async (selector, dx, dy) => {
    const handle = p.locator('#lab ' + selector).first()
    // The preview replaces its SVG on the next animation frame. Wait for a
    // stable handle before reading its position for the drag.
    await handle.hover()
    const box = await handle.boundingBox()
    assert.ok(box, selector)
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await p.mouse.down()
    await p.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy, { steps: 10 })
    await p.mouse.up()
  }
  await open(['a', 'b'])
  await go('part:1')
  await field('part.operator').selectOption('subtract')
  await drag('[data-point=part]', -55, 35)
  assert.equal(await p.locator('#lab [data-point=part]').count(), 1)

  await go('accept')
  await wait('!$("#lab").open')
  assert.equal(await run('doc.things.length'), 2)
  assert.equal(await run('one().construction.parts[1].operator'), 'subtract')
  await open(['a'])
  await go('part:1')
  await field('part.operator').selectOption('intersect')
  await go('accept')
  assert.ok(await run('one().w<220'))
  await open(['a'])
  await go('mode:release')
  await go('accept')
  assert.equal(await run('doc.things.length'), 3)
  await run('acts.undo();acts.undo();acts.undo()')
  await open(['a', 'b'])
  await go('mode:build')
  await click('#lab [data-region="1"]')

  await go('accept')
  assert.equal(await run('sel.length'), 3)
  await run('acts.undo()')
  await open(['a'])

  await go('mode:warp')
  await field('warp').selectOption('mesh')
  await drag('[data-point="mesh-1-0"]', 85, 0)
  await drag('[data-point="mesh-1-2"]', -65, -10)

  await go('accept')
  assert.ok(await run('one().construction.settings.mesh[1][0][0]>.05'))
  await run('acts.undo()')
  // Reopen the selection as one warp, fit a mesh to the preset and
  // preserve the deformation while adding rows and moving a column.
  await run('setSelection(["a","b"]);acts.vectorWarp()')
  await wait('!!$("#ptTools")')
  assert.ok(await field('together').isChecked())
  await field('warp').selectOption('wave')
  await go('refine')
  await wait('$("#lab [data-point=mesh-4-4]")')
  assert.equal(await field('warp').inputValue(), 'smoothMesh')
  await field('cols').selectOption('7')
  await field('rows').selectOption('3')
  await field('meshDrag').selectOption('column')
  await drag('[data-point="mesh-1-2"]', 10, 17)
  assert.equal(await p.locator('#ptSurface [data-point^="mesh-"]').count(), 21)
  await go('accept')
  await wait('!$("#lab").open')
  assert.equal(await run('PathStudio.warpTools.same(current())'), true)
  const { mesh } = await run('one().construction.settings')
  assert.ok(mesh[0][2][0] > 1 / 3 && mesh[0][2][1] > 0)
  assert.equal(mesh[2][2][0], mesh[0][2][0])
  await open(['a', 'b'])
  assert.equal(await field('warp').inputValue(), 'smoothMesh')
  await field('warp').selectOption('envelope')
  await wait('$("#lab [data-point=mesh-3-3]")')
  assert.equal(await p.locator('#ptSurface [data-point^="mesh-"]').count(), 12)
  await drag('[data-point="mesh-0-1"]', -12, -42)
  await drag('[data-point="mesh-0-2"]', -10, 74)
  await go('restorePoint')
  await go('undo')
  await go('accept')
  await wait('!$("#lab").open')
  assert.ok(
    await run(
      'current().every(o=>o.construction.settings.warp==="envelope"&&o.construction.settings.mesh[0][1][1]<0&&o.construction.settings.mesh[0][2][1]>0)',
    ),
  )
  await run('acts.undo();acts.undo()')
  await open(['l'])
  await drag('[data-pressure="2"]', 10, 20)

  await go('accept')
  assert.equal(await run('one().construction.settings.action'), 'profile')
  await open(['a'])
  await go('mode:knife')
  await drag('#ptSurface svg', 300, 50)

  await go('accept')
  assert.equal(await run('sel.length'), 2)
  await run('acts.undo()')
  await open(['a'])
  await go('mode:nodes')
  await go('nodeAll')
  await field('dx').fill('37')

  await go('accept')
  assert.ok(await run('Math.abs(one().x-237)<0.001'))
  console.log(
    'PASS · Compound revisions, region picking, interactive mesh, stroke pressure, knife and node transforms',
  )
})
