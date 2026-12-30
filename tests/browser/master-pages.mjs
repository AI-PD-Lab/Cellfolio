import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run(
    'doc=engine.author.edit({name:"Research notebook",w:880,h:560,things:[{id:"rule",kind:"rect",x:48,y:84,w:784,h:4,layerName:"Header line",color:"#7551d9",radius:0},{id:"heading",kind:"text",x:48,y:36,w:620,h:40,bold:true,fs:25,color:"#212245",text:"Title"},{id:"page",kind:"text",x:747,y:39,w:86,h:36,align:"end",fs:20,color:"#5d4db3",text:"Page number"}]},[{op:"dataField",ids:["heading"],options:{field:{pattern:"Signal study    /    {{@artboard}}"}}},{op:"dataField",ids:["page"],options:{field:{pattern:"{{@page|02}} / {{@pages|02}}"}}},{op:"artboard",options:{action:"new",id:"a",name:"Microscopy",width:1060,height:695}},{op:"icon",options:{x:289,y:138,w:430,key:"tc"}},{op:"artboard",options:{action:"new",id:"b",name:"Outcomes",width:830,height:530}},{op:"artboard",options:{action:"switch",board:"board-1"}}]).doc;mode="select";sel=[];fit();toolbar();openPanel("tools");paint()',
  )
  const field = (k) => p.locator('[data-master="' + k + '"]'),
    cmd = (k) => click('[data-master-cmd="' + k + '"]'),
    show = (k) => click('[data-mp-board="' + k + '"]'),
    apply = () => click('#dialog button.primary')
  await click('.wsLayout details:has([data-a=masters]) summary')
  await click('[data-a=masters]:visible')
  await field('name').fill('Study header')
  await cmd('create')
  await cmd('all')
  await wait('$("#mpCanvas svg")&&$("[data-master=fit]")')
  await field('all').check()
  await field('fit').selectOption('width')
  await wait('$("#mpCanvas").textContent.includes("Microscopy")')

  await show('b')
  await click('#mpMembers summary')
  await p.locator('[data-mp-member="rule"]').uncheck()
  await apply()
  await wait('!dialog.open&&doc.masters?.[0].targets.length===2')
  assert.ok(await run('Artboards.page(doc,"b").things[0].hidden'))
  assert.ok(await run('Artboards.page(doc,"a").things[0].locked'))
  await run('change(()=>{doc.things[0].color="#fa8b64"});acts.boardNext()')
  await wait('doc.board==="a" && $("#paper").textContent.includes("Microscopy")')
  assert.equal(await run('doc.things[0].color'), '#fa8b64')
  assert.equal(await run('doc.things[2].text'), '02 / 03')

  await run('openPanel("layers")')
  await click('[data-group-id] [data-branch=locked]')
  await wait('$("#mpCanvas svg")')
  await cmd('detach')
  await apply()
  await wait('!dialog.open && doc.masters[0].targets.length===1')
  assert.ok(await run('!doc.things[0].locked'))
  await run('acts.undo()')
  assert.equal(await run('doc.masters[0].targets.length'), 2)
  await run('acts.masters()')
  await cmd('add')
  await wait('$$("[data-mp-board]").length===4')
  await apply()
  await wait('!dialog.open&&doc.artboards.length===4')
  assert.equal(await run('doc.masters[0].targets.length'), 3)
})
