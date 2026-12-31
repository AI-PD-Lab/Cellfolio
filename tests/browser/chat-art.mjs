import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  let sent = 0
  await p.route('**/api/assistant*', async (route) => {
    sent++
    await route.abort()
  })
  await p.setViewportSize({ width: 1410, height: 910 })
  await run('replaceDoc(engine.validate({name:"Lab illustration",w:850,h:540,things:[]}))')
  await wait('doc.name==="Lab illustration"')
  await run('openPanel("assistant")')
  await wait('$("#prompt")&&modelId==="built-in"')
  const send = async (q) => {
    const length = await run('messages.length')
    await p.locator('#prompt').fill(q)
    await p.keyboard.press('Enter')
    await wait('!chatBusy&&messages.length>=' + String(length + 2))

    assert.ok(await run('!!messages.at(-1).proposal'))
    await p.locator('.ar-review').last().click()
    await wait('$("#arPreview1")?.naturalWidth>0')

    await click('[data-ar=apply]')
    await wait('!$("#assistantReview")')
  }
  await send('Draw a 96-well plate with A1:B3 teal and D1:E4 orange')
  await run('sel=[doc.things.at(-1).id];paint()')
  await send('Paint A5:C8 purple and row H #008088')
  assert.equal(await run('doc.things[0].illustration.wells.H9'), '#008088')
  await send('Add a microtube half full')
  await run('sel=[doc.things.at(-1).id];paint()')
  await send('Open the lid to 87 degrees')
  assert.equal(await run('doc.things[1].illustration.values.opening'), 87)
  await send('Draw a synaptic contacts brush')
  await run('sel=[doc.things.at(-1).id];paint()')
  await send('Make the third bouton orange and 20% larger')

  assert.equal(await run('doc.things[2].ribbon.tracks[3].copies[0].size'), 1.2)
  assert.equal(sent, 0)
  await run('acts.undo()')
  assert.equal(await run('doc.things[2].ribbon.tracks[3].copies'), undefined)
})
