import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await p.setViewportSize({ width: 1320, height: 840 })
  const act = (k) => click('[data-tb="' + k + '"]'),
    field = (k) => p.locator('[data-tv="' + k + '"]')
  const cell = (k) => p.locator('[data-tb-cell="' + k + '"]')
  const ok = async () => {
    if (await run('!!$("#tb-status.tb-error")')) throw Error(await run('$("#tb-status").textContent'))
    await click('#dialog button.primary')
    await wait('!$("#dialog").open')
  }
  const region = async (ref) => {
    await p.locator('#tb-address').fill(ref)
    await p.locator('#tb-address').press('Enter')
  }
  await run('acts.figureTable()')
  await wait('$("#tb-box")')

  await cell('A1').dblclick()
  await p.locator('#tb-inline').fill('Compound')
  await p.locator('#tb-inline').press('Tab')
  await p.keyboard.type('Results')
  await p.keyboard.press('Enter')
  assert.equal(await run('$("#tb-address").value'), 'B2')
  await region('B1:D1')
  await act('merge')
  assert.equal(await cell('C1').count(), 0)
  await act('unmerge')
  await act('undo')
  assert.equal(await cell('C1').count(), 0)
  await p.locator('#tb-start').selectOption('results')

  await act('tab:grid')
  await field('theme').selectOption('ocean')
  await act('insertRow')
  await act('undo')
  const box = await p.locator('[data-tb-resize="width:0"]').boundingBox()
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await p.mouse.down()
  await p.mouse.move(box.x + 45, box.y + 3, { steps: 5 })
  await p.mouse.up()

  await region('C2:C4')
  await act('tab:rules')
  await field('mode').selectOption('bar')
  await act('addRule')

  await ok()
  await wait('one()?.table?.rules?.some(x=>x.mode==="bar")')
  await run('acts.editTable()')
  await wait('$("#tb-box")')
  await region('A2')
  await click('[data-tb-group="Icon in cell"] summary')
  await field('query').fill('cell')
  await p.locator('#tb-icons button').first().click()
  await wait('$("#tb-canvas image")')

  await ok()
  await wait('!!one()?.table?.styles["A2"].icon')

  await run('acts.releaseTable()')
  assert.ok(await run('sel.length>12&&doc.things.filter(x=>sel.includes(x.id)).every(x=>!x.table)'))
  await run('acts.undo()')
  await wait('doc.things.some(o=>o.table?.styles?.A2?.icon)')
  await run(
    'doc=engine.validate({name:"Paired summaries",w:840,h:600,things:[],sheets:[Worksheets.asSheet({headers:["Group","Mean","N"],rows:[["Reference",0.824,250],["Median",0.705,194],["Follow-up",0.38,88]]},"Outcomes","s1")]});sel=[];fit();paint();inspector()',
  )
  await run('acts.figureTable()')
  await wait('$("#tb-box")')
  await act('tab:data')
  await act('useSheet')
  assert.ok(await run('$("#tb-value").readOnly'))
  assert.equal(await run('$("#tb-value").value'), 'Group')

  const start = await cell('B2').boundingBox(),
    end = await cell('B4').boundingBox()
  await p.mouse.move(start.x + 14, start.y + 13)
  await p.mouse.down()
  await p.mouse.move(end.x + 14, end.y + 13, { steps: 5 })
  await p.mouse.up()
  assert.equal(await run('$("#tb-address").value'), 'B2:B4')
  await act('tab:cell')
  await field('cell:format').selectOption('percent')
  await field('cell:digits').fill('1')
  await field('cell:digits').press('Enter')
  await act('tab:rules')
  await act('addRule')

  await ok()
  await wait('one()?.table?.link?.sheet==="s1"')
  assert.equal(await run('one().table.styles.B4.digits'), 1)
  await run(
    'doc.sheets[0].rows[2][1]=0.98;doc.sheets[0].revision++;doc=engine.validate(doc);paint();acts.editTable()',
  )
  await wait('$("#tb-box")')
  await region('B4')
  assert.equal(await run('$("#tb-value").value'), '0.98')
  await act('tab:data')
  await act('detach')
  await p.locator('#tb-scroll').focus()
  await run(
    '(()=>{const data=new DataTransfer;data.setData("text/plain","42\\t22\\n-9\\t0.4");$("#tb-scroll").dispatchEvent(new ClipboardEvent("paste",{clipboardData:data,bubbles:true,cancelable:true}))})()',
  )
  await ok()
  assert.equal(await run('one().table.rows.length'), 5)
  assert.equal(await run('String(one().table.rows[4][1])'), '-9')
  assert.ok(await run('!one().table.link'))
  await run('acts.editTable()')
  await p.setViewportSize({ width: 980, height: 675 })
  await wait('$("#tb-box")')
  await act('fit')

  await act('tab:data')
  await click('[data-tb-group="Paste or import"] summary')
  await p
    .locator('#tb-file')
    .setInputFiles({ name: 'one.csv', mimeType: 'text/csv', buffer: Buffer.from('x,y\n1,4\n2,6') })
  await wait('$("#tb-paste").value.startsWith("x,y")')
  await act('pasteNew')
  await ok()
  assert.equal(await run('one().table.rows.length'), 3)
  await run(
    'sel=[];doc=engine.validate({...doc,things:[{id:"res",x:30,y:50,w:500,h:200,kind:"chart",chart:{type:"scientific",table:{headers:["Sample","A","B"],rows:[["First",54,19],["Second",24,65]],name:"Plate"},style:{startRow:1,startCol:1,rowCount:1,colCount:2}}}]});sel=["res"];paint();acts.tableFromChart()',
  )
  await wait('$("#tb-box")')
  await ok()
  assert.deepEqual(await run('one().table.rows'), [
    ['A', 'B'],
    [24, 65],
  ])
  await p.setViewportSize({ width: 1250, height: 773 })
  await run(
    'openDataLab({method:"hist",view:"data",table:{headers:["Scores","Units"],rows:[[1,10],[2,11],[3,12],[4,13],[5,14]]}})',
  )
  await wait('!!$("#lab [data-cmd=gridTable]")')
  await click('#lab [data-cmd=gridTable]')
  await wait('!!$("#dlTableSpan")')

  await p.locator('#dlTableSpan').fill('A1:B4')
  await click('#labOverlay button[type=submit]')
  await wait('!!$("#tb-box")')
  assert.equal(await run('$("#tb-value").value'), 'Scores')
  await click('#dialog button.primary')
  await wait('!$("#dialog").open')
  assert.equal(await run('one().table.rows.length'), 4)
  assert.ok(
    await run('!!one().table.link && selectionFigure().sheets.some(s=>s.id===one().table.link.sheet)'),
  )
})
