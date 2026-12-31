import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await p.setViewportSize({ width: 1420, height: 940 })
  const examples = await run(
    '(async()=>{await replaceDoc(engine.fromTemplate("car-t"));const v=[];for(const [k,name] of [["cnn","Feature extraction"],["gene-expression","Transcription and translation"],["immune-cells","Cell atlas"],["unet","Image segmentation"],["imaging","Microscope setup"],["cell-comparison","Cell morphology"]]){const project={...engine.fromTemplate(k),name};v.push(await requestProject("",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(project)}))}return v})()',
  )
  await run('showHome()')
  await wait('$("#cards .figureTile")&&$("#libNew")&&!$("#libNew").hidden')
  const btn = (k) => click('[data-lib="' + k + '"]')
  const folder = async (name) => {
    await click('#libNew')
    await p.locator('#libName').fill(name)
    await click('#dialog button.primary')
    await p.locator('#libNav button').filter({ hasText: name }).first().waitFor()
    await wait('!home.inert')
  }
  const saved = examples.map((v) => '#cards [data-figure-id="' + v.id + '"]')
  const active = await run('activeDraft')
  const localCard = '#cards [data-figure-id="' + active + '"]'
  await folder('Cell atlas')
  await folder('Model figures')
  await click('#libTop [data-lib="new-folder"]')
  await p.locator('#libName').fill('Analysis')
  await click('#dialog #libColors label:nth-of-type(3)')
  await click('#dialog button.primary')
  await wait('!home.inert&&$("#libNav").textContent.includes("Analysis")')
  await btn('all')
  await click(saved[0] + ' .lib-check')
  await click(saved[3] + ' .lib-check')
  await btn('organize')
  await p.locator('#libTarget').selectOption({ label: 'Model figures / Analysis' })
  await p.locator('#libTags').fill('Main text, Model')
  await click('#dialog button.primary')
  await wait('!home.inert&&document.querySelectorAll("#libNav .lib-tags button").length>=2')
  await click(saved[2] + ' .lib-star')
  await wait('!home.inert&&$(".lib-starred")')
  await p
    .locator(saved[2])
    .dragTo(p.locator('#libNav .lib-folder-row').filter({ hasText: 'Cell atlas' }).first())
  await wait(
    '!home.inert&&[...document.querySelectorAll(".lib-folder-row")].some(v=>v.innerText.includes("Cell atlas")&&v.innerText.includes("1"))',
  )
  await click(localCard + ' .moreFigure')
  await click('[data-figure-action=organize]')
  await p.locator('#libTarget').selectOption({ label: 'Cell atlas' })
  await p.locator('#libTags').fill('Main text, Overview')
  await p.locator('#libFavorite').check()
  await click('#dialog button.primary')
  await wait('!home.inert&&document.querySelectorAll("#cards .lib-starred").length>=2')
  await wait('$("#toast").hidden')
  await btn('list')

  await btn('favorites')

  await btn('all')
  await btn('grid')
  await p.setViewportSize({ width: 392, height: 833 })

  await p.setViewportSize({ width: 1420, height: 940 })

  assert.equal(await run('!!(document.body.scrollWidth>innerWidth)'), false)
  await p.reload()
  await wait('!home.hidden&&$("#libNav [data-lib=favorites]")')
  await wait('document.querySelectorAll(".figureTile .lib-starred").length===2')
  assert.ok(
    (await run('(async()=> JSON.stringify(await requestProject("?library=1")))()')).indexOf('Overview') < 0,
  )
  await btn('favorites')
  assert.equal(await p.locator('#cards .figureTile').count(), 2)
  await btn('all')
  await p.locator('#findFigure').fill('Main analysis')
  assert.equal(await p.locator('#cards .figureTile').count(), 2)
  await btn('select')
  await btn('check-all')
  assert.equal(await p.locator('#cards .lib-checked').count(), 2)
  const downloading = p.waitForEvent('download')
  await btn('archive')
  const archive = await downloading
  assert.equal(archive.suggestedFilename(), 'Cellfolio projects.zip')
  const archiveData = await import('node:fs/promises').then(async (f) => f.readFile(await archive.path()))
  const files = await p.evaluate(
    (raw) =>
      Object.entries(CellfolioZip.unzipSync(Uint8Array.from(atob(raw), (c) => c.charCodeAt(0)))).map(
        ([k, v]) => ({ name: k, doc: JSON.parse(new TextDecoder().decode(v)).name }),
      ),
    archiveData.toString('base64'),
  )
  assert.deepEqual(files.map((v) => v.doc).sort(), ['Feature extraction', 'Image segmentation'])
  await btn('trash')
  await click('#dialog button.primary')
  await wait('!home.inert&&$("#myTrash").textContent.includes("(2)")')
  await click('#myTrash')
  await wait('document.querySelectorAll("#cards .figureTile").length===2')
  await btn('select')
  await btn('check-all')
  await click('#libActions [data-lib=restore]')
  await wait(
    '!home.inert&&$("#galleryNotice")&&$("#libTop")&&!$("#myTrash").textContent.includes("(2)")&&!!$("#cards .galleryEmpty")',
  )
  await click('#myFigures')
  await wait('document.querySelectorAll("#libNav .lib-folder-row").length===3')
  await p
    .locator('.lib-folder-row')
    .filter({ hasText: 'Model figures' })
    .locator('[data-lib=folder]')
    .click()
  assert.equal(await p.locator('#cards .figureTile').count(), 2)
  await btn('recursive')
  assert.equal(await p.locator('#cards .figureTile').count(), 0)
  await btn('recursive')
  await p
    .locator('.lib-folder-row')
    .filter({ hasText: 'Analysis' })
    .locator('[data-lib=edit-folder]')
    .click()
  await p.locator('#libName').fill('Comparisons')
  await click('#dialog button.primary')
  await wait('!home.inert&&$("#libNav").textContent.includes("Comparisons")')
  await p
    .locator('.lib-folder-row')
    .filter({ hasText: 'Model figures' })
    .locator('[data-lib=edit-folder]')
    .click()
  await click('#dialog [data-lib=remove]')
  await click('#dialog button.primary')
  await wait('!home.inert&&document.querySelectorAll(".lib-folder-row").length===2')
  await p.locator('.lib-folder-row').filter({ hasText: 'Comparisons' }).locator('[data-lib=folder]').click()
  assert.equal(await p.locator('#cards .figureTile').count(), 2)
  await click(saved[0] + ' .moreFigure')
  await click('[data-figure-action=duplicate]')
  await wait('!home.inert&&document.querySelectorAll("#cards .figureTile").length===3')
  await click(saved[0] + ' .figureCard')
  await wait('home.hidden&&doc.name==="Feature extraction"')
  await run('showHome()')
  await wait('document.querySelectorAll("#cards .figureTile").length===4')
  await btn('all')
  await p.locator('#sortFigures').selectOption('opened')
  assert.ok(await run('$(".figureTile .cardLabel span").textContent.startsWith("Opened")'))
  await click('#myTemplates')
  assert.equal(await p.locator('#cards .figureCard').count(), await run('engine.author.ExampleShelf.search(engine).total'))
})
