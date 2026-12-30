import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await p.setViewportSize({ width: 1250, height: 800 })
  await run(
    "doc=engine.validate({name:'Chart studio',w:960,h:640,things:[]});sel=[];paint();fit();acts.seriesGraph()",
  )
  await click('#dialog button.primary')
  await wait('!dialog.open&&one()?.chart?.composition')
  const original = await run('JSON.stringify(engine.validate(doc))')
  await click('header [data-a=export]')
  await p.locator('#format').selectOption('pdf')
  const attach = p.locator('#pbEmbed')
  assert.ok(await attach.isVisible())
  assert.equal(await attach.isChecked(), false)
  await attach.check()
  assert.ok(await p.locator('#pbPrivate').isVisible())

  await p.locator('#format').selectOption('pptx')
  assert.ok(await attach.isHidden())
  await p.locator('#format').selectOption('pdf')
  assert.equal(await attach.isChecked(), false)
  await attach.check()
  await p.locator('#pbFlat').check()
  const save = p.waitForEvent('download')
  await click('[data-pub=publish]')
  const file = await save
  const name = path.join(temp, file.suggestedFilename())
  await file.saveAs(name)
  await wait('!$("#publish")')
  await run("doc=engine.validate({name:'Empty',w:750,h:500,things:[]});sel=[];paint();fit()")
  await p.locator('#open').setInputFiles(name)
  await wait('$("#pdf-count").textContent||$("#pdf-status.pd-error")')
  assert.equal(await run('$("#pdf-status.pd-error")?.textContent||""'), '')
  assert.ok(await p.locator('#pdf-inspect').isVisible())

  const inspect = async () => {
    await click('#pdf-inspect')
    await wait('$("#attached-preview svg")||$("#attached-preview").textContent==="Preview unavailable"')
    assert.equal(await run('$("#attached-open").disabled'), false)
    assert.match(await run('$("#attached-stats").textContent'), /2 worksheets/)
  }
  await inspect()

  await click('#attached-back')
  await wait('!$("#attached-figure")')
  assert.equal(await run('doc.name'), 'Empty')
  await inspect()
  await click('#attached-open')
  await wait('!dialog.open&&doc.name==="Chart studio"')
  assert.deepEqual(JSON.parse(await run('JSON.stringify(engine.validate(doc))')), JSON.parse(original))
  assert.equal(await run('doc.things.find(o=>o.chart).chart.composition.series.length'), 2)
})
