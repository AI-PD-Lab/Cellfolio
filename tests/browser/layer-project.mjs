import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run(
    'doc.importCredit="Illustration by Δ";doc.things=[{id:"p1",kind:"rect",x:40,y:70,w:180,h:120,color:"#B5D9D5",layerName:"Body",rot:0,opacity:1},{id:"p2",kind:"ellipse",x:80,y:100,w:75,h:64,color:"#45659B",layerName:"Nucleus",rot:0,opacity:0.6,blend:"multiply"}];finish()',
  )
  let last = null
  for (const fmt of ['ora', 'psd']) {
    await click('header [data-a=export]')
    await p.locator('#format').selectOption(fmt)
    await p.locator('#ratio').selectOption('1')
    await p.locator('#pbLayers').selectOption('objects')
    await p.locator('#bg').check()
    await wait('$("#pbStatus").textContent.includes("2 layers")')

    const download = p.waitForEvent('download')
    await click('[data-pub=publish]')
    const f = await download
    const chunks = []
    for await (const data of await f.createReadStream()) chunks.push(data)
    last = { name: 'Reimport.' + fmt, mimeType: 'application/octet-stream', buffer: Buffer.concat(chunks) }
    await wait('!$("#publish")')
  }
  await p.locator('#open').setInputFiles(last)
  await p.waitForSelector('#vectorTarget')

  await click('dialog:has(#vectorTarget) .primary')
  await wait('doc.name==="Reimport"')
  assert.equal(await run('doc.things[0].layerName'), 'Body')
  assert.equal(await run('doc.things[1].layerName'), 'Nucleus')
  assert.equal(await run('doc.things[1].blend'), 'multiply')
  assert.equal(await run('doc.things[1].x'), 80)
  assert.equal(await run('doc.importCredit'), 'Illustration by Δ')
})
