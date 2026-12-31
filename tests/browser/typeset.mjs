import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run('replaceDoc(engine.validate({name:"Cellular geometry",w:840,h:530,things:[]}))')
  await click('[data-a=panel-text]')
  await click('[data-a=typeArc]')
  const go = (k) => click('#lab [data-cmd="' + k + '"]'),
    field = (k) => p.locator('#tySettings [data-bind="' + k + '"]')
  const text = 'Calcium flux · Ca2+ in β cells'
  await p.locator('#tyText').fill(text)
  await run('$("#tyText").setSelectionRange(17,19)')
  await go('mark:super')
  await run('$("#tyText").setSelectionRange(0,12)')
  await go('mark:bold')
  await field('t.mode').selectOption('wave')
  await go('tab:paint')
  await field('on.background').check()
  await go('tab:layout')

  await field('t.mode').selectOption('arc')
  const handle = await p.locator('#tyCanvas [data-knob=start]').boundingBox()
  assert.ok(handle)
  await p.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2)
  await p.mouse.down()
  await p.mouse.move(handle.x + 54, handle.y - 90, { steps: 10 })
  await p.mouse.up()

  await go('page')

  await go('accept')
  assert.ok(
    await run('one().typeset.mode==="arc" && one().typeset.start>0 && one().runs.some(r=>r[2]===8)'),
  )
  await click('#options [data-a=typeStudio]')
  await go('outlines')
  await click('#labOverlay [type=submit]')
  assert.ok(await run('one().kind==="path" && doc.things[0].kind==="text"'))
  await run(
    'replaceDoc(engine.validate({name:"Reading order",w:930,h:520,things:[{kind:"text",x:40,y:40,w:390,h:115,fs:19,text:"The same caption can flow across several frames. The first frame holds the beginning of the paragraph, while the second shows the rest. Resize a frame later to redistribute the words without typing anything twice.",id:"first"},{kind:"text",x:485,y:40,w:400,h:176,fs:19,text:"Continue with a second paragraph.",id:"second"}]}))',
  )
  await run('sel=["first","second"];paint()')
  await run('acts.typeFlow()')

  await go('accept')
  assert.ok(await run('doc.things[1].flow.from>0 && doc.things[1].text.includes("typing anything twice")'))
  await run('editText(doc.things[1])')
  await p.locator('#tyText').fill('Revised figure caption. ' + (await p.locator('#tyText').inputValue()))
  await go('accept')
  assert.ok(await run('doc.things[0].text.startsWith("Revised")'))
  await run('acts.typeFlow()')
  await go('unlink')
  await click('#labOverlay [type=submit]')
  assert.ok(await run('doc.things.every(o=>!o.flow) && doc.things[1].text.endsWith("paragraph.")'))
  {
    await run(
      'replaceDoc(engine.validate({name:"Editable lettering",w:840,h:500,things:[{id:"sample",kind:"text",x:60,y:120,w:720,h:250,fs:78,text:"Calcium influx",color:"#125c68",align:"middle",bold:true,typeset:{font:"inter",marks:[{start:8,end:14,style:{color:"#5b47aa"}}]}}]}))',
    )
    await run('setSelection(["sample"])')
    const go = (k) => click('#lab [data-cmd="' + k + '"]'),
      field = (k) => p.locator('#tySettings [data-bind="warp.' + k + '"]')
    const open = async () => {
      await run('acts.typeWarp()')
      await wait('!!$("#tySettings [data-bind=\\\"warp.type\\\"]")')
    }
    const pick = (k, s) => field(k).selectOption(String(s))
    const drag = async (selector, x, y) => {
      const dot = p.locator('#tyCanvas ' + selector).first()
      await dot.hover()
      const rect = await dot.boundingBox()
      const a = rect.x + rect.width / 2,
        b = rect.y + rect.height / 2
      await p.mouse.move(a, b)
      await p.mouse.down()
      await p.mouse.move(a + x, b + y, { steps: 10 })
      await p.mouse.up()
    }
    await open()
    await pick('type', 'wave')
    await field('amount').evaluate((e) => {
      e.value = '-0.31'
      e.dispatchEvent(new Event('input', { bubbles: true }))
      e.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await go('warpFit')
    assert.equal(await field('type').inputValue(), 'smoothMesh')
    assert.equal(await p.locator('#tyCanvas [data-knob^=grid]').count(), 25)
    await pick('rows', 3)
    await pick('cols', 7)
    await drag('[data-knob="grid-2-3"]', 12, 33)
    await p.locator('#tyText').fill('Calcium signal')
    assert.equal(await p.locator('#tyCanvas [data-knob^=grid]').count(), 21)
    await go('accept')
    await wait('!$("#lab").open')
    assert.equal(await run('one().typeset.warp.mesh[0].length'), 7)
    assert.equal(await run('one().text'), 'Calcium signal')
    await open()
    assert.equal(await field('type').inputValue(), 'smoothMesh')
    await pick('type', 'envelope')
    await drag('[data-knob="grid-0-1"]', -23, -45)
    await drag('[data-knob="grid-3-1"]', 17, 39)
    await go('warpClear')
    assert.equal(await field('type').inputValue(), 'none')
    await go('undo')
    assert.equal(await field('type').inputValue(), 'envelope')
    await go('accept')
    await wait('!$("#lab").open')

    assert.equal(await run('one().typeset.warp.type'), 'envelope')
    assert.equal(await run('one().kind'), 'text')
  }
  console.log(
    'PASS · editable warp, frame linking, range scripts, text path handles, editable curves, story and revision',
  )
})
