import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  const { engine: E } = await import('../../scripts/common.mjs')
  const first = {
    name: 'Test',
    w: 820,
    h: 604,
    things: [
      { id: 'box', kind: 'rect', x: 72, y: 60, w: 124, h: 130, color: '#4966ae' },
      {
        id: 'word',
        kind: 'text',
        x: 213,
        y: 92,
        w: 320,
        h: 48,
        text: 'Group A',
        fs: 31,
        color: '#303962',
        align: 'start',
      },
      { id: 'curve', kind: 'line', x: 100, y: 273, w: 235, h: 60, color: '#1F947F', weight: 5 },
    ],
  }
  const pages = E.author.edit(first, [
    { op: 'artboard', options: { action: 'setup', name: 'First', printWidth: 170 } },
    { op: 'artboard', options: { action: 'duplicate', id: 'second', name: 'Second', printWidth: 145 } },
  ]).doc
  const out = await E.press().publish(pages, { format: 'pdf' })
  const testFile = { name: 'Trial.pdf', mimeType: 'application/pdf', buffer: Buffer.from(out.data) }
  const review = async () => {
    await wait('$("#pdf-count").textContent||$("#pdf-status.pd-error")')
    assert.equal(await run('$("#pdf-status.pd-error")?.textContent||""'), '')
    await wait('$("#pdf-image").complete&&$("#pdf-image").naturalWidth>0')
  }
  const openDoc = async () => {
    const evt = p.waitForEvent('filechooser')
    await run('acts.openPdf()')
    await (await evt).setFiles(testFile)
    await review()
  }
  const setMode = async (k) => {
    await click('[data-pdf-kind="' + k + '"]')
    await review()
  }
  const applyPdf = async () => {
    await click('#dialog button.primary')
    await wait('!dialog.open||$("#pdf-status.pd-error")')
    assert.equal(await run('dialog.open'), false)
  }
  await p.setViewportSize({ width: 1320, height: 840 })
  await openDoc()

  await setMode('editable')

  assert.match(await run('$("#pdf-count").textContent'), /3 paths .*1 label/)
  await click('#pdf-crop')
  await wait('$("#pdf-image").naturalWidth>600')
  const box = await p.locator('#pdf-art').boundingBox()
  await p.mouse.move(box.x + box.width * 0.06, box.y + box.height * 0.06)
  await p.mouse.down()
  await p.mouse.move(box.x + box.width * 0.46, box.y + box.height * 0.76, { steps: 10 })
  await p.mouse.up()
  await review()
  assert.ok(await run('+document.querySelector("[data-pdf-measure=w]").value<44'))

  await click('#pdf-result')
  await review()

  await p.locator('#pdf-target').selectOption('group')
  const n = await run('doc.things.length')
  await applyPdf()
  await wait('sel.length>0')
  assert.equal(await run('doc.things.length===sel.length+' + n), true)

  await openDoc()
  await click('#pdf-none')
  assert.ok(await run('$("#dialog button.primary").disabled'))
  await p.locator('#pdf-range').fill('3')
  await p.locator('#pdf-range').press('Enter')
  assert.ok(await run('$("#dialog button.primary").disabled'))
  await p.locator('#pdf-range').fill('2–1')
  await p.locator('#pdf-range').press('Enter')
  await review()
  await setMode('labels')
  assert.ok(await run('$("#pdf-target option[value=group]").disabled'))
  await p.locator('#pdf-target').selectOption('add')
  const records = await run('Artboards.records(doc).length')
  await applyPdf()
  assert.equal(await run('Artboards.records(doc).length'), records + 2)
  assert.equal(await run('doc.things.filter(x=>x.kind==="text").length'), 1)
  assert.equal(await run('Artboards.page(doc).name'), 'Page 2')
  await run('acts.undo()')
  assert.equal(await run('Artboards.records(doc).length'), records)
  await p.locator('#open').setInputFiles(testFile)
  await review()
  await click('#pdf-trim')
  await review()
  await applyPdf()
  await wait('doc.name==="Trial"')
  assert.equal(await run('doc.things[0].kind'), 'image')
  assert.ok(await run('doc.printWidth<160'))
})
