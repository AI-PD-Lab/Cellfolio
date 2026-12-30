import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  const { engine } = await import('../../scripts/common.mjs')
  const initial = {
    name: 'Visits',
    w: 840,
    h: 600,
    things: [
      {
        id: 'label',
        kind: 'text',
        text: 'A & B',
        fs: 24,
        x: 51,
        y: 34,
        w: 250,
        h: 60,
        color: '#45659B',
        bold: true,
        align: 'start',
      },
      { id: 'under', kind: 'rect', x: 55, y: 96, w: 170, h: 8, color: '#197D92', radius: 0 },
    ],
  }
  const d = engine.author.edit(initial, [
    { op: 'table', options: { preset: 'groups', id: 'grid', x: 80, y: 135, w: 604 } },
    { op: 'artboard', options: { action: 'setup', name: 'Day 0' } },
    { op: 'artboard', options: { action: 'duplicate', name: 'Day 7', id: 'second' } },
    { op: 'artboard', options: { action: 'duplicate', name: 'Day 14', id: 'third' } },
  ]).doc
  const out = await engine.press().publish(d, { format: 'pptx' })
  const testFile = { name: 'Trial.pptx', mimeType: out.mimeType, buffer: Buffer.from(out.data) }
  await p.setViewportSize({ width: 1320, height: 840 })
  const openDeck = async () => {
    const file = p.waitForEvent('filechooser')
    await run('acts.openSlides()')
    await (await file).setFiles(testFile)
    await wait('$("#deck-preview svg")||$("#deck-status.deck-error")')
    assert.equal(await run('$("#deck-status.deck-error")?.textContent||""'), '')
  }
  const submit = async () => {
    await click('#dialog button.primary')
    await wait('!$("#dialog").open')
  }
  await openDeck()
  assert.ok(
    await run(
      '$("#deck-list").getBoundingClientRect().right+10<$("#deck-preview").getBoundingClientRect().left',
    ),
  )

  await click('#deck-next')

  await click('#deck-next')

  await click('#deck-none')
  await p.locator('#deck-range').fill('1,3')
  await p.locator('#deck-range').press('Enter')
  await wait('$("#deck-preview svg")&&$("#deck-index").textContent==="1 of 2"')
  await p.locator('#deck-target').selectOption('add')
  const n = await run('Artboards.records(doc).length')
  await submit()
  assert.equal(await run('Artboards.records(doc).length'), n + 2)
  assert.ok(await run('doc.things.some(o=>o.table)&&valid(doc)'))

  await run('acts.undo()')
  await wait('Artboards.records(doc).length===' + n)
  await openDeck()
  await submit()
  await wait('doc.artboards?.length===3')
  assert.deepEqual(await run('Artboards.records(doc).map(p=>p.things.length)'), [3, 3, 3])
  assert.ok(await run('valid(doc)'))

  await openDeck()
  await p.locator('#deck-range').fill('1')
  await p.locator('#deck-range').press('Enter')
  await wait('$("#deck-preview svg")&&$("#deck-index").textContent==="1 of 1"')
  await p.locator('#deck-target').selectOption('group')
  await submit()
  assert.ok(await run('sel.length>1&&current().every(o=>o.group)'))
  assert.ok(
    await run('doc.things.some(o=>o.table?.merges.length===3)&&doc.things.some(o=>o.text==="A & B")'),
  )
  const wire = await run('JSON.stringify(doc)')
  await p
    .locator('#open')
    .setInputFiles({ name: 'Trial.cellfolio', mimeType: 'application/json', buffer: Buffer.from(wire) })
  await wait('doc.artboards?.length===3&&!sel.length&&doc.things.length===6')
})
