import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run('replaceDoc(engine.fromTemplate("car-t","Cell recognition"))')
  const file = 'examples/cell-pair.cellfolio'
  await p.locator('#open').setInputFiles(file)
  await wait('doc.name==="Fluorescence in paired cells"')
  await run('sel=["trace"];paint();acts.figureStudio()')
  const a = (k) => click('[data-ap="' + k + '"]'),
    field = (k) => p.locator('#ap' + k),
    preview = () => wait('!!$("#apPaper svg")&&!$("[data-ap=apply]").disabled')
  await preview()

  await field('Source').selectOption({ label: 'Cell recognition' })
  await wait('!$("[data-ap=add]").disabled')
  await a('add')
  await wait('$("#apCount").textContent==="2"')
  await field('Source').selectOption({ label: 'Fluorescence in paired cells' })
  await wait('$("#apBoard").options.length===2')
  await field('Board').selectOption({ index: 1 })
  await a('add')
  await wait('$("#apCount").textContent==="3"')
  await a('tall')
  await field('Slices').check()
  await field('Titles').check()
  await preview()

  await a('apply')
  await wait('doc.panelLayout?.panels?.length===3')
  assert.deepEqual(
    await run('[doc.sheets.length,doc.slices.length,doc.panelLayout.panels.length]'),
    [1, 3, 3],
  )

  await run('acts.figureStudio()')
  await preview()
  await a('strip')
  await field('FitHeight').check()
  await field('Labels').selectOption('upper')
  await click('#apList [data-panel="1"]')
  await field('Caption').fill('Target recognition')
  await a('up')
  await preview()

  await a('apply')
  await wait('doc.panelLayout?.settings?.labels==="upper"')
  assert.equal(await run('doc.panelLayout.panels[0].name'), 'Target recognition')
  await run('acts.undo()')
  assert.equal(await run('doc.panelLayout.settings.labels'), 'lower')
  await run('acts.redo()')
  assert.equal(await run('engine.validate(doc).panelLayout.panels[0].name'), 'Target recognition')
  assert.ok(await run('doc.h<900&&doc.h>200'))
  await run('acts.new()')
  await run('acts.placeFigure()')
  await p.locator('#placeFile').setInputFiles(file)
  await wait('!$("#dialog button.primary").disabled')
  await click('#dialog button.primary')
  await wait('!dialog.open&&doc.sheets?.length')
  assert.deepEqual(await run('engine.validate(doc).sheets.map(v=>v.rows.length)'), [52])
  await run('acts.new()')
  await run('acts.figureStudio()')
  await field('File').setInputFiles(file)
  await wait('!$("[data-ap=add]").disabled')
  await a('add')
  await preview()
  await field('Data').uncheck()
  await wait('$("#apSummary").textContent.includes("0 worksheets")')
  await p.setViewportSize({ width: 980, height: 633 })

  assert.equal(await run('$("#apStudio").scrollWidth>$("#apStudio").clientWidth'), false)
  await a('presets')
  await wait('dialog.open&&$("#figLayout")')
  await run('dialog.close()')
  await p.setViewportSize({ width: 1280, height: 840 })
  {
    const png = await run(
      '(async()=> (await LabUI.request("image",{sources:[{sample:"rgb"}],recipe:{steps:[]},export:"png"})).preview)()',
    )
    const file = (name, mimeType, buffer) => p.locator('#apFile').setInputFiles({ name, mimeType, buffer })
    const cmd = (k) => click('[data-ap="' + k + '"]')
    await run('acts.new()')
    await run('acts.figureStudio()')
    await file('Fluorescence.png', 'image/png', Buffer.from(png.split(',')[1], 'base64'))
    await wait('$("#apBoard").options.length&&!$("[data-ap=add]").disabled')
    await cmd('add')
    await wait('!$("[data-ap=apply]").disabled')
    await file(
      'Scheme.svg',
      'image/svg+xml',
      Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 600 400"><rect x="10" y="12" width="580" height="376" fill="#cae0f9"/><circle cx="293" cy="197" r="141" fill="#4a3299"/></svg>',
      ),
    )
    await wait('$("#apBoard").textContent.includes("2 layers")')
    await cmd('add')
    await wait('$("#apCount").textContent==="2"&&!$("[data-ap=apply]").disabled')
    await p.locator('#apTitles').check()
    await p.locator('#apFitHeight').check()
    await wait('!$("[data-ap=apply]").disabled')
    await cmd('apply')
    await wait('doc.panelLayout?.panels?.length===2')
    assert.equal(
      await run('doc.things.filter(o=>o.imageLab?.sources?.[0]?.name==="Fluorescence.png").length'),
      1,
    )
    assert.ok(await run('engine.validate(doc).things.length>=7'))
  }
})
