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
  await run('setSelection([doc.things[0].id,doc.things[1].id])')
  await send('Set red levels from 12 to 220')
  assert.equal(await run('doc.things[0].appearance.effects[0].channels.red[1]'), 220 / 255)
  await run('setSelection([doc.things[1].id])')
  await send('Set blue channel gamma to 1.4')
  assert.equal(await run('doc.things[1].appearance.effects[0].channels.blue[2]'), 1.4)
  assert.equal(await run('doc.things[1].appearance.effects[0].channels.red[1]'), 220 / 255)
  assert.equal(await run('doc.things[0].appearance.effects[0].channels.blue'), undefined)
  await run(
    'replaceDoc(engine.validate({name:"Quantification", w:720,h:300,things:[{kind:"text",id:"legend",x:45,y:65,w:610,h:140,fs:30,align:"middle",color:"#152640",text:"Area (unit) and H2O / H2"}]}))',
  )
  await wait('doc.name==="Quantification"')
  await run('setSelection(["legend"]);openPanel("assistant")')
  await send('Replace “unit” with square micrometre')
  assert.equal(await run('doc.things[0].text'), 'Area (µm²) and H2O / H2')
  await send('Subscript “2” in “H2O”')
  assert.deepEqual(await run('doc.things[0].runs.filter(r=>r[2])'), [[16, 17, 16]])
  await send('Make “Area” blue')
  assert.equal(await run('doc.things[0].typeset.marks[0].style.color'), '#3069d2')
  await run('acts.undo()')
  assert.equal(await run('doc.things[0].typeset'), undefined)
  assert.deepEqual(await run('doc.things[0].runs.filter(r=>r[2])'), [[16, 17, 16]])
  assert.equal(sent, 0)
})
