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
  console.log('PASS · frame linking, range scripts, text path handles, editable curves, story and revision')
})
