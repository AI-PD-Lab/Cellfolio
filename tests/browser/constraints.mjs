import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run(
    'doc=engine.validate({name:"Responsive layout",w:1000,h:700,things:[{id:"plate",kind:"rect",x:140,y:170,w:420,h:280,color:"#D8DFED",layerName:"Image panel"},{id:"mark",kind:"rect",x:352,y:216,w:74,h:70,color:"#6353BC",layerName:"Marker"},{id:"label",kind:"text",x:425,y:386,w:110,h:38,text:"Panel A",fs:24,color:"#323759"},{id:"bar",kind:"rect",x:100,y:615,w:800,h:12,color:"#3D8D84",layerName:"Scale"}]});mode="select";sel=["label"];fit();paint();toolbar();openPanel("arrange");',
  )
  const pc = async () => click('#inspector [data-a=constraints]')
  const choose = (k, v) => p.locator('#pc-' + k).selectOption(v)
  const ok = async () => {
    await click('#dialog button.primary')
    await wait('!dialog.open')
  }
  const rect = async (id) => await run('(({x,y,w,h})=>[x,y,w,h])(doc.things.find(o=>o.id==="' + id + '"))')
  await pc()
  await choose('frame', 'plate')
  await click('[data-pc-anchor="8"]')

  assert.match(await run('$("#pc-result").textContent'), /593/)
  await ok()
  assert.equal(await run('doc.things[2].pins.frame'), 'plate')
  await run('setSelection(["plate"])')
  await pc()
  await choose('frame', 'label')
  assert.equal(await run('$("#dialog button.primary").disabled'), true)
  await choose('frame', '')
  await click('[data-pc=fit]')
  await ok()
  await run('setSelection(["bar"])')
  await pc()
  await click('[data-pc=bar]')
  await ok()
  const box = await p.locator('#paper').boundingBox()
  const xy = (x, y) => [box.x + (x * box.width) / 1000, box.y + (y * box.height) / 700]
  await p.mouse.move(...xy(206, 220))
  await p.mouse.down()
  await p.mouse.move(...xy(306, 256), { steps: 6 })
  const during = await rect('label')
  assert.ok(Math.abs(during[0] - 525) < 2)
  await p.mouse.up()
  assert.deepEqual(await rect('label'), during)
  await run('acts.undo()')
  assert.deepEqual(await rect('label'), [425, 386, 110, 38])
  await run('acts.pages()')
  assert.equal(await run('$("#bdFit").checked'), false)
  assert.equal(await run('$("#bdPins").checked'), true)
  const changeSize = async (k, v) => {
    const node = p.locator('#boards [data-field="' + k + '"]')
    await node.fill(String(v))
    await node.press('Tab')
  }
  await changeSize('width', 1500)
  await changeSize('height', 1050)

  await click('#boards [data-board=accept]')
  await wait('!$("#boards")')
  assert.deepEqual(await rect('plate'), [210, 255, 630, 420])
  assert.deepEqual(await rect('label'), [705, 611, 110, 38])
  assert.deepEqual(await rect('bar'), [100, 965, 1300, 12])
  await run('setSelection(["label"])')
  await pc()
  await click('#pcRemove')
  assert.equal(await run('doc.things[2].pins'), undefined)
  await run('acts.undo()')
  assert.equal(await run('doc.things[2].pins.frame'), 'plate')
  await run('engine.validate(doc)')
})
