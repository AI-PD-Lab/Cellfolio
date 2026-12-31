import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  await run(
    'replaceDoc(engine.validate({name:"Signal transducer",w:840,h:530,things:[{kind:"rect",id:"a",x:166,y:90,w:490,h:264,radius:12,color:"#8bd3cb",stroke:"#145b60",weight:5},{kind:"path",id:"b",x:230,y:130,w:384,h:200,d:"M0 0 L152 0 L182 45 C215 65 235 58 262 45L292 0H384V160L292 160 L262 200H0 Z",matrix:[0.00260416666667,0,0,0.005,0,0],color:"#8abbdc",stroke:"#224a89",weight:4}]}))',
  )
  const go = (k) => click('#lab [data-cmd="' + k + '"]'),
    field = (k) => p.locator('#ptInspector [data-bind="' + k + '"]'),
    pt = (k) => p.locator('#ptSurface [data-point="' + k + '"]')
  const open = async (id) => {
    await run('setSelection(["' + id + '"]);acts.pathCorners()')
    await wait('!!$("#ptTools")')
  }
  const size = async (n) => {
    await field('radius').fill(String(n))
    await field('radius').press('Tab')
  }
  const corner = async (k, shift = false) => {
    await pt('node-' + k).click({ modifiers: shift ? ['Shift'] : [] })
  }
  const move = async (k, x, y) => {
    const a = pt(k)
    await a.hover()
    const box = await a.boundingBox()
    const u = box.x + box.width / 2,
      v = box.y + box.height / 2
    await p.mouse.move(u, v)
    await p.mouse.down()
    await p.mouse.move(u + x, v + y, { steps: 10 })
    await p.mouse.up()
  }
  const before = await run('JSON.stringify(doc)')
  await open('a')
  assert.equal(await pt('node-0').count(), 1)
  await corner(1)
  await size(70)
  await move('corner-1', 21, 22)
  const dragged = Number(await field('radius').inputValue())
  assert.ok(dragged > 70)
  await go('undo')
  assert.equal(+(await field('radius').inputValue()), 70)
  await go('redo')
  assert.equal(+(await field('radius').inputValue()), dragged)
  await corner(2)
  await go('cornerType:chamfer')
  await size(43)
  await corner(3)
  await go('sharpCorners')
  await corner(0)
  await go('cornerType:notch')
  await corner(1, true)
  assert.equal(await field('radius').getAttribute('placeholder'), 'Mixed')
  assert.equal(await field('radius').inputValue(), '')
  await size(39)
  await go('accept')
  const mixed = await run('PathStudio.inspect(one(),{corners:true}).corners')
  assert.deepEqual(
    mixed.map((v) => v.corner),
    ['notch', 'round', 'chamfer', 'round'],
  )
  assert.deepEqual(
    mixed.map((v) => Math.round(v.radius)),
    [39, 39, 43, 0],
  )
  assert.equal(
    await run('engine.validate(JSON.parse(JSON.stringify(doc))).things[0].construction.settings.action'),
    'corners',
  )
  const saved = await run('JSON.stringify(doc)')
  await open('a')
  await corner(2)
  await go('matchCorners')
  assert.equal(+(await field('radius').inputValue()), 43)
  await go('allCorners')
  await size(400)
  await wait('$("#pcResult")?.textContent.includes("limited")')
  await click('#lab .lab-cancel')
  await click('#lab form button[type=submit]')
  await wait('!$("#lab").open')
  assert.equal(await run('JSON.stringify(doc)'), saved)
  await run('acts.undo()')
  assert.equal(await run('JSON.stringify(doc)'), before)
  await open('b')
  await corner(3)
  await size(55)
  await p.setViewportSize({ width: 1120, height: 750 })
  assert.equal(await run('$("#ptInspector").scrollWidth<=$("#ptInspector").clientWidth+1'), true)
  await go('accept')
  const v = await run('PathStudio.inspect(one(),{corners:true}).corners[3]')
  assert.equal(v.curved, true)
  assert.ok(v.radius > 0)
  console.log(
    '✓ Mixed live corner handles, partial edits, selection, clipping, reopening, cancellation and undo',
  )
})
