import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await p.setViewportSize({ width: 1080, height: 740 })
  await run(
    'doc=engine.validate({name:"Exchange",w:850,h:530,things:[]});sel=[];paint();fit();acts.seriesGraph()',
  )
  await click('#dialog button.primary')
  await wait('!$("#dialog").open&&one()?.chart?.composition')
  await click('header [data-a=export]')
  await p.locator('#format').selectOption('pptx')
  assert.ok(await p.locator('#pbCharts').isVisible())
  assert.equal(await p.locator('#pbCharts').isChecked(), false)
  await p.locator('#pbCharts').check()
  await p.locator('#pbFlat').check()
  assert.ok(await p.locator('#pbCharts').isHidden())
  await p.locator('#pbFlat').uncheck()
  assert.match(await run('$("#pbExplanation").textContent'), /plotted values/)

  const download = p.waitForEvent('download')
  await click('[data-pub=publish]')
  const file = await download
  const fileName = path.join(temp, file.suggestedFilename())
  await file.saveAs(fileName)
  await wait('!$("#publish")')
  const picker = p.waitForEvent('filechooser')
  await run('acts.openSlides()')
  await (await picker).setFiles(fileName)
  await wait('$("#deck-preview svg")||$("#deck-status.deck-error")')
  assert.equal(await run('$("#deck-status.deck-error")?.textContent||""'), '')

  await click('#dialog button.primary')
  await wait('!$("#dialog").open&&doc.w===1280&&doc.things.filter(o=>o.chart?.composition).length===1')
  assert.equal(await run('doc.sheets.length'), 1)
  assert.equal(await run('doc.things.find(o=>o.chart).chart.composition.series.length'), 2)
  await run('sel=[doc.things.find(o=>o.chart).id];paint();acts.editChart()')
  await wait('$("#dialog").open&&$("#sg-preview svg")')
  await click('[data-sg="choose:1"]')
  assert.equal(await run('$("[data-sgv=shape]").value'), 'error')
})
