import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run(
    'doc=engine.validate({name:"Signal study",w:850,h:580,things:[{id:"front",kind:"rect",x:162,y:187,w:488,h:222,color:"#e5ecfb",radius:23},{id:"cell",kind:"icon",x:175,y:197,w:191,h:191,key:"tc"},{id:"marker",kind:"ellipse",x:381,y:244,w:19,h:19,color:"#735abf"},{id:"header",kind:"text",x:411,y:234,w:225,h:50,fs:29,bold:true,color:"#192753",text:"Sample"},{id:"val",kind:"text",x:381,y:306,w:248,h:40,fs:19,color:"#384775",text:"Result"}]}); mode="select";sel=["header"];fit();toolbar();openPanel("tools");paint();loadDoc(doc)',
  )
  const start = (id) => run('sel=["' + id + '"];acts.dataField()'),
    f = (k) => p.locator('[data-df="' + k + '"]'),
    cmd = (k) => click('[data-dfc="' + k + '"]'),
    ok = () => click('#dialog button.primary'),
    ready = () => wait('$("#dfCanvas svg")&&!$("#dialog button.primary").disabled')
  await click('.wsLayout details:has([data-a=dataField]) summary')
  await click('[data-a="dataField"]:visible')
  await ready()
  await cmd('paste')
  await p
    .locator('#dfPaste')
    .fill(
      'Sample\tScore\tSE\tColor\nA01\t0.85\t0.021\t#5854c7\nB02\t0.66\t0.029\t#29a27d\nC03\t0.38\t0.051\t#bc6b3b\nD04\t0.92\t0.012\t#1a78ad\nE05\t0.71\t0.062\t#6d52cc',
    )
  await f('title').fill('Readout')
  await cmd('import')
  await f('pattern').fill('Sample {{Sample}}')
  await f('keyColumn').selectOption('Sample')
  await cmd('next')
  await ready()
  await wait('$("#dfState").textContent==="Sample B02"')
  await ok()
  await wait('!dialog.open && one()?.field')
  assert.equal(await run('one().field.keyValue'), 'B02')
  await start('val')
  await f('pattern').fill('{{Score|.1%}} ± {{SE|.1%}}')
  await ready()

  await ok()
  await start('marker')
  await f('mode').selectOption('fill')
  await f('column').selectOption('Color')
  await ready()
  await ok()
  await wait('!dialog.open && one().color==="#5854c7"')
  await run('sel=[];acts.mergeRecords()')
  await f('layout').selectOption('grid')
  await f('origin').selectOption('tr')
  await f('name').fill('Samples {{Sample}}')
  await ready()

  await cmd('next')
  await wait('$("#dfPage").textContent==="Page 2 / 2"')
  await ok()
  await wait('!dialog.open&&doc.artboards?.length===3&&doc.things.length===20')
  const fields = () => run('doc.things.filter(o=>o.field?.mode==="text").map(o=>o.text)')
  assert.deepEqual((await fields()).slice(0, 4), [
    'Sample A01',
    '85.0% ± 2.1%',
    'Sample B02',
    '66.0% ± 2.9%',
  ])

  await run('change(()=>{doc.sheets[0].rows[1][1]=.772;doc.sheets[0].revision++})')
  assert.equal((await fields())[3], '77.2% ± 2.9%')
  await run('acts.undo();acts.undo()')
  assert.equal(await run('doc.artboards?.length||1'), 1)
  await start('header')
  await cmd('detach')
  await wait('!dialog.open&&!one().field')
  await run('openPanel("icons")')
  await p.locator('[data-icon]').first().click({ button: 'right' })
  await wait('dialog.open&&$("#dfKey")')
  assert.ok(await p.locator('#dfKey').inputValue())
  await click('#dialog [data-a=close]')
  await start('header')
  await f('pattern').fill('Cell {{Sample}}')
  await f('layer').selectOption('marker')
  await f('mode').selectOption('tint')
  await f('column').selectOption('Score')
  await ready()
  await cmd('repeat')
  await ready()
  await ok()
  await wait('!dialog.open&&doc.artboards?.length===6')
  assert.equal(await run('doc.things[3].text'), 'Cell A01')
  assert.equal(await run('doc.things[2].field.mode'), 'tint')
  await run('acts.undo()')
  assert.equal(await run('doc.things[3].field'), undefined)
})
