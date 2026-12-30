import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  let sent = 0
  await p.route('**/api/assistant*', async (route) => {
    sent++
    await route.abort()
  })
  await run(
    'replaceDoc(engine.validate({name:"Cell recognition",w:960,h:610,things:[{id:"heading",kind:"text",x:45,y:34,w:830,h:75,fs:44,bold:true,text:"A  Lymphocyte recognition of tumor cells",color:"#20314c"},pic("tc",217,310,293),pic("tum",704,310,316),{id:"caption",kind:"text",x:81,y:518,w:279,h:55,fs:38,bold:true,text:"T lymphocyte",color:"#167a83"},{id:"cap2",kind:"text",x:595,y:505,w:269,h:55,fs:38,bold:true,text:"Tumor cell",color:"#b73b63"},{id:"notes",kind:"text",text:"hidden private info",x:100,y:300,w:500,h:20,fs:16,color:"#111122",hidden:true}]}))',
  )
  await wait('doc.name==="Cell recognition"')
  await run('sel=["caption","cap2"];openPanel("assistant")')
  await wait('$("#prompt")&&modelId==="built-in"')

  const message = async (text) => {
    const n = await run('messages.length')
    await p.locator('#prompt').fill(text)
    await p.keyboard.press('Enter')
    await wait('!chatBusy&&messages.length>=' + String(n + 2))
  }
  const original = await run('JSON.stringify(doc)')
  assert.equal(await run('$("#chatMode").value'), 'chat')
  await message('What am I editing?')
  assert.match(await run('messages.at(-1).text'), /2 selected layers/)
  assert.doesNotMatch(await run('messages.at(-1).text'), /hidden|recognition of/)
  await message('Align the selected labels along the top')
  assert.equal(await run('JSON.stringify(doc)'), original)

  await click('.ar-review')
  await wait('$("#arPreview1")?.naturalWidth>0')

  await click('[data-ar=apply]')
  await wait('!$("#assistantReview")')
  assert.equal(await run('doc.things.find(o=>o.id==="caption").y'), 505)
  await run('acts.undo()')
  assert.equal(await run('JSON.stringify(doc)'), original)
  await click('[data-a=clearChat]')
  await message('How do I edit one DNA strand?')
  assert.ok(await run('messages.at(-1).actions.includes("panel:brushes")'))

  await click('.bubble .chatGuide')
  await wait('$("#cfGuide")?.open&&$("#cfGuide .cg-content").textContent.includes("base pairs")')
  await p.keyboard.press('Escape')
  await wait('!$("#cfGuide")')
  await click('.chatTool')
  await wait('panel==="brushes"')
  await run('openPanel("assistant")')
  await click('[data-a=clearChat]')
  await message('Draft DNA → RNA → protein')
  assert.deepEqual(await run('messages.at(-1).plan.steps.map(s=>s.label)'), ['DNA', 'RNA', 'protein'])
  await click('.bubble button')
  await wait('!!$("#steps .step")')
  await p.keyboard.press('Escape')
  await wait('!$("dialog[open]")')
  await run('openPanel("assistant");resetChat()')
  await p.locator('#chatMode').selectOption('edit')
  await message('Add a 24 base pair DNA brush')
  await click('.ar-review')
  await wait('$("#arPreview1")?.naturalWidth>0')
  await click('[data-ar=apply]')
  await wait('!$("#assistantReview")')
  assert.equal(await run('doc.things.at(-1).duplex.sites'), 24)
  await run('acts.undo()')
  assert.equal(await run('JSON.stringify(doc)'), original)
  await p.setViewportSize({ width: 1150, height: 710 })
  await run('openPanel("assistant");resetChat()')
  await message('How do I measure a region?')

  assert.ok(
    await run(
      '$("#composer").getBoundingClientRect().bottom<innerHeight&&$("#chatPane").scrollWidth<=$("#chatPane").clientWidth+2',
    ),
  )
  assert.equal(sent, 0)
})
