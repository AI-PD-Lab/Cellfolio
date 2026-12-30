import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await p.setViewportSize({ width: 1360, height: 850 })
  await run(
    'doc=engine.validate({w:800,h:600,name:"Fluorescence",things:[{id:"cell",kind:"icon",key:"tc",x:150,y:134,w:280,h:280},{id:"nucleus",kind:"icon",key:"tc",x:490,y:160,w:170,h:170},{id:"box",kind:"rect",x:50,y:505,w:700,h:30,color:"#228C9F"}]});sel=["cell","nucleus","box"];paint();inspector()',
  )
  await click('#nav [data-a=panel-tools]')
  await click('.wsLayout [data-a=colorStudio]')
  const ac = (key) => click('#colorStudio [data-cs="' + key + '"]'),
    csSel = (name, value) => p.locator('#cs-' + name).selectOption(value)
  await wait('document.querySelector("#cs-sheet svg")&&document.querySelector("[data-source]")')

  await click('[data-source="#228C9F"]')
  await click('[data-cs-item="1"]')
  await wait('!document.querySelector("[data-cs=apply]").disabled')

  assert.equal(await run('doc.things[2].color'), '#228C9F')
  await csSel('method', 'tune')
  await csSel('proof', 'protan')

  await ac('extract')
  await wait('document.querySelector("#cs-status").textContent.includes("Sampled")')
  await ac('reverse')
  await ac('shelf')
  await ac('saveColors')
  await csSel('method', 'exact')
  await ac('apply')
  await wait('!document.querySelector("#colorStudio")')
  assert.equal(await run('doc.things[2].color'), '#D64C38')
  assert.equal(await run('doc.things[0].inkMap["#228C9F"]'), '#D64C38')
  assert.ok(await run('doc.swatches.length>0'))
  await run('acts.undo()')
  assert.equal(await run('doc.things[2].color'), '#228C9F')
  await run('acts.redo()')
  assert.equal(await run('doc.things[2].color'), '#D64C38')
  await p.setViewportSize({ width: 993, height: 714 })
  await run('acts.colorPalettes()')
  await wait('document.querySelector("#cs-sheet svg")&&document.querySelector("[data-source]")')
  const csField = (name) => p.locator('#cs-' + name)
  await csSel('mode', 'triad')
  await ac('generate')
  assert.equal(await p.locator('[data-cs-item]').count(), 3)
  await csField('label').fill('Nucleus Δ')
  const colors = await run('Array.from(document.querySelectorAll("[data-cs-item]"),b=>b.title)')
  await csSel('format', 'ase')
  const event = p.waitForEvent('download')
  await ac('export')
  const dl = await event
  assert.match(dl.suggestedFilename(), /\.ase$/)
  await csSel('library', 'kit:meadow')
  assert.equal(await p.locator('[data-cs-item]').count(), 8)
  const nodeFs = await import('node:fs/promises')
  await csField('file').setInputFiles({
    name: 'Example.ase',
    mimeType: 'application/octet-stream',
    buffer: await nodeFs.readFile(await dl.path()),
  })
  await wait('document.querySelectorAll("[data-cs-item]").length===3')
  assert.deepEqual(await run('Array.from(document.querySelectorAll("[data-cs-item]"),b=>b.title)'), colors)
  await csSel('method', 'tint')
  await click('#cs-more summary')

  const metrics = await run(
    'Array.from(document.querySelectorAll("#colorStudio .cs-left,#colorStudio .cs-right,#colorStudio .cs-center,#colorStudio .cs-row,#colorStudio .cs-body"),el=>[el.className,el.scrollWidth-el.clientWidth]).filter(a=>a[1]>2)',
  )
  assert.deepEqual(metrics, [])
  await csSel('space', 'rgb')
  await csField('c0').press('Home')
  assert.equal((await csField('hex').inputValue()).slice(0, 3), '#00')
  await ac('pick')
  await click('#cs-sheet')
  await wait('document.querySelector("#cs-hex").value.slice(0,3)!=="#00"')
  await csSel('method', 'exact')
  await ac('close')
  await wait('!document.querySelector("#colorStudio")')
  assert.equal(await run('doc.things[2].color'), '#D64C38')
})
