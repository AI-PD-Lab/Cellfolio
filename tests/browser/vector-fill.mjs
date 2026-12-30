import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await p.setViewportSize({ width: 1340, height: 840 })
  const act = (k) => click('#lab [data-cmd="' + k + '"]')
  const field = (k) => p.locator('#lab [data-bind="' + k + '"]')
  const numeric = async (k, v) => {
    const f = field(k)
    await f.fill(String(v))
    await f.press('Tab')
  }
  const region = async (x, y) =>
    p.evaluate(
      ([x, y]) => {
        const svg = document.querySelector('#vfSurface svg'),
          pt = svg.createSVGPoint()
        pt.x = x
        pt.y = y
        const q = pt.matrixTransform(svg.getScreenCTM())
        return { x: q.x, y: q.y }
      },
      [x, y],
    )
  const paintAt = async (x, y) => {
    const pt = await region(x, y)
    await p.mouse.click(pt.x, pt.y)
  }
  const drag = async (x1, y1, x2, y2) => {
    const a = await region(x1, y1),
      b = await region(x2, y2)
    await p.mouse.move(a.x, a.y)
    await p.mouse.down()
    await p.mouse.move(b.x, b.y, { steps: 10 })
    await p.mouse.up()
  }
  await run(
    'doc=engine.validate({name:"Fill",w:840,h:600,things:[[265,256],[460,256],[362,408]].map(([x,y],i)=>({id:"c"+i,x:x-142,y:y-142,kind:"ellipse",w:284,h:284,noFill:true,stroke:"#233452",color:"#203658",weight:3}))});sel=doc.things.map(o=>o.id);fit();paint();inspector()',
  )
  await click('[data-a=vectorFill]')
  await wait('document.querySelectorAll("#vfHits [data-vf]").length===7')
  await act('auto')
  await wait('$("#vfCount").textContent==="7 painted"')
  await act('labels')

  await act('undo')
  await drag(195, 218, 509, 218)
  await wait('$("#vfCount").textContent==="3 painted"')
  await field('type').selectOption('linear')
  await paintAt(365, 462)
  await field('type').selectOption('hatch')
  await paintAt(366, 317)
  await field('type').selectOption('stamp')
  await paintAt(238, 354)
  await act('mode:pick')
  await paintAt(238, 354)
  await paintAt(462, 354)
  await wait('$("#vfCount").textContent==="7 painted"')
  await act('labels')

  await act('accept')
  await wait('!$("#lab").open')
  assert.ok(await run('sel.length===4 && current().every(o=>o.kind==="path")'))
  await run('acts.undo()')
  assert.equal(await run('doc.things.length'), 3)
  await run(
    'doc=engine.validate({name:"Fill",w:600,h:500,things:[{id:"rect",kind:"rect",x:100,y:100,w:400,h:300,stroke:"#151726",color:"#334455",weight:3,noFill:true},{id:"line",kind:"line",x:300,y:104,w:0,h:292,weight:3,color:"#151726"}]});sel=["rect","line"];fit();paint();acts.vectorFill()',
  )
  await wait('$("#vfTotal").textContent==="1 region"')
  await numeric('gap', 6)
  await wait('$("#vfTotal").textContent==="2 regions"')
  await act('all')
  await field('merge').uncheck()

  await act('accept')
  await wait('!$("#lab").open')
  assert.equal(await run('sel.length'), 2)
})
