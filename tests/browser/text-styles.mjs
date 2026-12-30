import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run(
    'doc=engine.validate({name:"Linked type",w:840,h:520,things:[{id:"sample",kind:"text",x:55,y:50,w:394,h:236,text:"Figure 1. Group comparison\\nEach dot marks one observation. The line indicates the median.\\nReference\\t12.35\\nStudy group\\t2.4",fs:20,align:"start",color:"#353752"}]});sel=["sample"];mode="select";fit();toolbar();openPanel("text");paint()',
  )
  const field = (k) => p.locator('[data-ts-key="' + k + '"]'),
    cmd = (k) => click('[data-ts="' + k + '"]'),
    choose = (k) => click('[data-ts-style="style-journal-' + k + '"]'),
    save = () => click('#dialog button.primary'),
    side = (k) => click('[data-ts-section="' + k + '"]>summary')
  await click('[data-a=textStyles]:visible')
  await choose('title')
  assert.ok(await field('thenNext').isChecked())
  await cmd('apply')
  await choose('body')
  await side('tabs')
  await cmd('tab')
  await field('tab.0.at').fill('231')
  await field('tab.0.at').press('Enter')
  await field('tab.0.align').selectOption('decimal')
  await field('tab.0.leader').selectOption('dots')
  await wait('$("#tsPreview svg path[stroke-dasharray]")')

  await choose('accent')
  await p.locator('#tsCopy').selectText()
  await run('$("#tsCopy").focus();$("#tsCopy").setSelectionRange(0,8)')
  await wait('$("#tsCount").textContent==="8 selected"')
  await cmd('apply')
  await cmd('derive')
  await field('name').fill('Figure number')
  await field('name').press('Enter')
  await field('v.italic').check()
  await cmd('apply')

  await save()
  await wait('!dialog.open&&doc.typeStyles?.length===9')
  assert.ok(await run('TypeLayout.layout(one()).glyphs[1].italic'))
  assert.ok(await run('TypeLayout.layout(one()).glyphs[1].bold'))
  assert.ok(
    await run(
      'TypeLayout.layout(one()).glyphs.filter(v=>v.c===".").slice(-2).every(v=>Math.abs(v.x-231)<.01)',
    ),
  )
  await run('acts.textStyles()')
  await choose('body')
  await field('v.fs').fill('21')
  await field('v.fs').press('Enter')
  await cmd('undo')
  await cmd('redo')
  await save()
  await wait('!dialog.open&&doc.typeStyles[0].values.fs===21')
  assert.ok(await run('TypeLayout.layout(one()).glyphs.find(g=>g.position===32).fs===21'))
  await run('acts.undo()')
  assert.equal(await run('doc.typeStyles[0].values.fs'), 16)
  await run('sel=["sample"];acts.typeStudio()')
  await wait('!!$("[data-bind=book]")')
  await p.locator('#tyText').focus()
  await p.locator('#tyText').press('Control+End')
  const beforeTabs = await p.locator('#tyText').inputValue()
  await p.locator('#tyText').press('Tab')
  assert.equal((await p.locator('#tyText').inputValue()).length, beforeTabs.length + 1)
  await p.locator('[data-bind=book]').selectOption('style-journal-species')
  await click('#lab [data-cmd=accept]')
  await wait('one().typeset.marks.some(m=>m.style.character?.id==="style-journal-species")')
})
