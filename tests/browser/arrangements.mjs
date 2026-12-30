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
  const drag = async (selector, x, y) => {
    const q = await p.locator(selector).first().boundingBox()
    const x0 = q.x + q.width / 2,
      y0 = q.y + q.height / 2
    await p.mouse.move(x0, y0)
    await p.mouse.down()
    await p.mouse.move(x0 + x, y0 + y, { steps: 10 })
    await p.mouse.up()
  }
  const ok = async () => {
    assert.ok(!(await p.locator('#lab .lab-accept').isDisabled()), await run('$("#labStatus").textContent'))
    await act('accept')
    await wait('!$("#lab").open')
  }
  await run(
    'doc=engine.validate({name:"Linked arrangements",w:940,h:590,things:[{id:"a",x:120,y:190,w:59,h:60,kind:"rect",radius:6,color:"#5042bb"},{id:"b",kind:"ellipse",x:444,y:53,w:100,h:102,color:"#208fb1"},{id:"c",kind:"rect",radius:17,x:706,y:220,w:120,h:106,color:"#18a987"},{id:"guide",kind:"line",x:100,y:370,w:600,h:38,bend:-0.4,color:"#535778",weight:3},{id:"cell",kind:"icon",x:126,y:390,w:58,h:58,key:"bio_animal"}]});sel=["a","b","c"];fit();paint();inspector()',
  )
  await click('[data-a=sequences]')
  await wait('!!$("#sqSurface [data-seq-source]")')
  await numeric('steps', 4)
  await field('stage').selectOption('0')
  await numeric('bend', -55)
  await numeric('steps', 3)
  await wait('$("#sqCount").textContent==="7 generated"')

  await drag('[data-seq-source="a"] rect', 10, 35)
  await ok()
  assert.equal(await run('doc.things.filter(o=>o.sequence).length'), 7)
  assert.ok(await run('doc.things.find(o=>o.id==="a").y>190'))
  await run('sel=["a"];change(()=>{one().color="#e29838"})')
  assert.equal(await run('doc.things.filter(o=>o.sequence).length'), 7)
  await run('sel=["cell","guide"];acts.sequences()')
  await wait('!!$("#sqSurface [data-seq-source]")')
  await numeric('count', 8)
  await field('follow').check()
  await act('snap')

  await act('mode:ring')
  await act('mode:field')
  await numeric('count', 18)
  await field('avoid').check()
  await numeric('dx', 470)
  await numeric('dy', 420)
  await wait('$("#sqCount").textContent==="17 generated"')

  await act('mode:ring')
  await numeric('count', 13)
  await numeric('radius', 147)
  await wait('$("#sqCount").textContent==="12 generated"')

  await ok()
  assert.equal(await run('Sequences.plans(doc.things).length'), 2)
  await run('sel=[one().id];acts.sequences()')
  await wait('!!$("#sqSurface [data-seq-source]")')
  await act('mode:grid')
  await numeric('columns', 3)
  await numeric('count', 9)
  await numeric('stagger', 50)

  await ok()
  assert.equal(await run('sel.length'), 8)
  await run('sel=[one().id];acts.detachSequence()')
  assert.equal(await run('!!one().sequence'), false)
  await run('acts.undo()')
  assert.equal(await run('Sequences.plans(doc.things,"cell")[0].steps.length'), 8)
})
