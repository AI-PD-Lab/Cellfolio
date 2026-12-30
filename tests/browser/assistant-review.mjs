import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  let sent,
    reply = {},
    pause
  await p.route('**/api/assistant', async (route) => {
    sent = route.request().postDataJSON()
    if (pause) await pause
    await route.fulfill({ json: reply })
  })
  await run(
    'replaceDoc(engine.validate({name:"Cell recognition",w:960,h:610,things:[{id:"heading",kind:"text",x:45,y:34,w:830,h:75,fs:44,bold:true,text:"A  Lymphocyte recognition of tumor cells",color:"#20314c"},pic("tc",217,310,293),pic("tum",704,310,316),{id:"caption",kind:"text",x:81,y:518,w:279,h:55,fs:38,bold:true,text:"T lymphocyte",color:"#167a83"},{id:"cap2",kind:"text",x:595,y:505,w:269,h:55,fs:38,bold:true,text:"Tumor cell",color:"#b73b63"},{id:"notes",kind:"text",text:"hidden private info",x:100,y:300,w:500,h:20,fs:16,color:"#111122",hidden:true}]}))',
  )
  await wait('doc.name==="Cell recognition"')
  await run(
    'providers=[{id:"codex",name:"Codex",connected:true},{id:"apple",name:"Apple Intelligence"}];modelId="codex";sel=["caption","cap2"];openPanel("assistant")',
  )
  await p.locator('#chatMode').selectOption('edit')

  const message = async (text) => {
    await p.locator('#prompt').fill(text)
    await p.keyboard.press('Enter')
    await wait('!chatBusy&&messages.length')
  }
  reply = {
    text: 'Shorten the T cell label, align both captions, and add an arrow between the cells.',
    used: true,
    commands: [
      { op: 'set', ids: ['L1'], options: { values: { text: 'T cell', x: 161 } } },
      { op: 'align', ids: ['L1', 'L2'], options: { edge: 'top' } },
      {
        op: 'add',
        options: {
          objects: [{ kind: 'arrow', x: 403, y: 310, w: 112, h: 0, color: '#4f4b77', weight: 5 }],
        },
      },
    ],
  }
  const original = await run('JSON.stringify(doc)')
  await message('Shorten the T cell label, align the two captions and draw an arrow between the cells')
  assert.equal(sent.edit, true)
  const ctx = JSON.parse(sent.context)
  assert.equal(ctx.scope, 'selected')
  assert.equal(ctx.layers.length, 2)
  assert.ok(!sent.context.includes('hidden private info'))

  assert.equal(await run('JSON.stringify(doc)'), original)
  await click('.ar-review')
  await wait('$("#arPreview1")?.naturalWidth>0')

  await click('[data-ar-i="0"]')
  await wait('$("#arPreview1")?.naturalWidth>0&&$("#arPreview1").naturalWidth<900')

  await click('[data-ar=fit]')
  await click('[data-ar=apply]')
  await wait('!$("#assistantReview")&&doc.things.length===7')
  assert.equal(await run('doc.things.find(o=>o.id==="caption").text'), 'T cell')

  await run('acts.undo()')
  assert.equal(await run('JSON.stringify(doc)'), original)
  await run('sel=["caption","cap2"]')
  await message('Try again')
  await click('.ar-review')
  await click('[data-ar=discard]')
  await wait('!$("#assistantReview")&&!$(".ar-review")')
  assert.equal(await run('JSON.stringify(doc)'), original)
  reply = { used: true, text: 'Unsafe', commands: [{ op: 'delete', ids: ['L1'] }] }
  await message('Reject unsafe commands')
  assert.match(await run('messages.at(-1).text'), /supported/)
  assert.equal(await run('JSON.stringify(doc)'), original)
  reply = {
    used: true,
    text: 'Change the label',
    commands: [{ op: 'set', ids: ['L1'], options: { values: { text: 'Changed' } } }],
  }
  let release
  pause = new Promise((r) => (release = r))
  await p.locator('#prompt').fill('Shorten the label')
  await p.keyboard.press('Enter')
  await wait('chatBusy')
  await run('sel=[];paint()')
  release()
  await wait('!chatBusy')
  assert.match(await run('messages.at(-1).text'), /selection changed/)
  assert.equal(await run('JSON.stringify(doc)'), original)
  await p.locator('#models').selectOption('apple')
  assert.equal(await run('$("#chatMode").value'), 'chat')
  assert.equal(await p.locator('#chatMode [value=edit]').count(), 0)
})
