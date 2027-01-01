import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  await run(
    'replaceDoc(engine.validate({name:"Signal pathways", w:960,h:660,things:[{id:"sample",kind:"text",x:140,y:150,w:680,h:375,fs:41,text:"Transfer of energy",color:"#17475a",align:"middle",bold:true,typeset:{mode:"arc",sweep:172,font:"inter",marks:[{start:12,end:18,style:{color:"#5b47aa"}}]}}]}))',
  )
  await run('setSelection(["sample"])')
  const go = (k) => click('#lab [data-cmd="' + k + '"]'),
    field = (k) => p.locator('#tySettings [data-bind="' + k + '"]'),
    knob = (k) => p.locator('#tyCanvas [data-knob="' + k + '"]')
  const open = async () => {
    await run('acts.typeStudio()')
    await go('curve:edit')
  }
  const drag = async (k, dx, dy, alt = false, cancel = false) => {
    const dot = knob(k)
    const box = await dot.boundingBox(),
      x = box.x + box.width / 2,
      y = box.y + box.height / 2
    await p.mouse.move(x, y)
    if (alt) await p.keyboard.down('Alt')
    await p.mouse.down()
    await p.mouse.move(x + dx, y + dy, { steps: 10 })
    if (cancel) await p.keyboard.press('Escape')
    await p.mouse.up()
    if (alt) await p.keyboard.up('Alt')
  }
  await open()

  const count = () => p.locator('#tyCanvas .ty-anchor').count()
  const near = (a, b, tol = 0.001) => assert.ok(Math.abs(a - b) < tol, a + ' vs ' + b)
  const at = async (k) => Number(await field('point.' + k).inputValue())
  assert.equal(await count(), 5)
  assert.equal(await at('index'), 2)
  near(await at('x'), 50)
  await knob('pt-2-anchor').click()
  assert.ok(await p.locator('#lab [data-cmd=undo]').isDisabled())
  const y = await at('y')
  await drag('pt-2-anchor', -20, 28, false, true)
  near(await at('y'), y)
  assert.ok(await p.locator('#lab [data-cmd=undo]').isDisabled())
  await drag('pt-2-anchor', -20, 28)
  assert.ok((await at('y')) > y)
  const moved = await at('y')
  await p.keyboard.press('Shift+ArrowUp')
  near((moved - (await at('y'))) * 3.75, 10)
  await go('undo')
  near(await at('y'), moved)
  await go('undo')
  await go('curve:done')
  assert.equal(await field('t.mode').inputValue(), 'arc')
  await go('redo')
  assert.equal(await field('t.mode').inputValue(), 'path')
  await go('curve:edit')
  await go('part:in')
  const incoming = [await at('x'), await at('y')]
  await drag('pt-2-out', 32, 43, true)
  await go('part:in')
  assert.deepEqual([await at('x'), await at('y')], incoming)
  await drag('pt-2-out', -6, -37)
  await go('part:in')
  assert.notDeepEqual([await at('x'), await at('y')], incoming)
  await go('curve:corner')
  assert.equal(await knob('pt-2-out').count(), 0)
  await go('curve:smooth')
  assert.equal(await knob('pt-2-out').count(), 1)
  await go('curve:split')
  assert.equal(await count(), 6)
  assert.equal(await at('index'), 3)
  await go('curve:delete')
  assert.equal(await count(), 5)
  const [u, v] = await run(
    '(()=>{const path=$("#tyCanvas .ty-add"),dot=path.getPointAtLength(path.getTotalLength()*.17).matrixTransform(path.getScreenCTM());return [dot.x,dot.y]})()',
  )
  await p.mouse.dblclick(u, v)
  assert.equal(await count(), 6)
  assert.equal(await at('index'), 1)
  await field('point.x').fill('24')
  await field('point.x').press('Enter')
  await field('point.x').blur()
  near(await at('x'), 24)
  await go('curve:done')
  await field('t.reverse').check()
  await go('accept')
  await wait('!$("#lab").open')
  assert.equal(await run('one().typeset.pathNodes.length'), 6)
  assert.equal(await run('one().typeset.reverse'), true)
  near(await run('one().typeset.pathNodes[1][0]'), 0.24)
  const points = await run('one().typeset.pathNodes')
  await open()
  await p.locator('#tyText').fill('Transport and energy')
  await go('accept')
  await wait('!$("#lab").open')
  assert.deepEqual(await run('one().typeset.pathNodes'), points)
  assert.equal(await run('one().text'), 'Transport and energy')
  await run(
    'replaceDoc(engine.validate({name:"Dense",w:840,h:530,things:[{id:"old",kind:"text",x:40,y:40,w:690,h:360,fs:44,text:"Samples",color:"#103364",typeset:{mode:"path",points:Array.from({length:1600},(_,i)=>[i/1599,.6+.24*Math.cos(i/145)])}}]}))',
  )
  await run('setSelection(["old"])')
  await open()
  assert.equal(await count(), 0)
  await go('curve:simplify')
  assert.equal(await count(), 48)
  await go('undo')
  assert.equal(await count(), 0)
  await go('redo')
  await go('accept')
  assert.equal(await run('one().typeset.pathNodes.length'), 48)
  await wait('!$("#lab").open')
  await run(
    'replaceDoc(engine.validate({name:"Pick labels",w:560,h:320,things:[{id:"under",kind:"ellipse",x:185,y:116,w:190,h:94,color:"#73bbbc"},{id:"above",kind:"text",x:10,y:15,w:540,h:290,fs:44,align:"middle",text:"A label",color:"#103364",typeset:{mode:"arc",sweep:200}}]}))',
  )
  await run('setSelection([]);fit()')
  const point = async (spot) =>
    run(
      '(()=>{const o=doc.things[1],q=TypeLayout.hitRegions(o)[0],p=' +
        spot +
        ',v=new DOMPoint(...p).matrixTransform($("#paper [data-id=above]").getScreenCTM());return [v.x,v.y]})()',
    )
  await p.mouse.click(...(await point('[270,145]')))
  assert.equal(await run('one().id'), 'under')
  await p.mouse.dblclick(...(await point('[(q[0][0]+q[2][0])/2,(q[0][1]+q[2][1])/2]')))
  await wait('$("#lab").open')
  assert.equal(await p.locator('#tyText').inputValue(), 'A label')
  await go('accept')
  await wait('!$("#lab").open')
  console.log('PASS · baseline handles, range, history, dense samples and clicks inside a curved label')
})
