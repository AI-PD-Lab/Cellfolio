import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  const paired = async () => {
    const key = await run('activeDraft')
    await p.locator('#open').setInputFiles('examples/cell-pair.cellfolio')
    await p.waitForFunction((k) => activeDraft !== k && doc.name === 'Fluorescence in paired cells', key)
  }
  await paired()
  const first = await run('activeDraft')
  const name1 = 'Time series'
  await run(
    'change(()=>doc.name="Time series"); zoom=1.28;dx=45;dy=-29;sel=["trace"];chatInput="First graph";paint();acts.copy()',
  )
  const firstCount = await run('past.length')
  await paired()
  const other = await run('activeDraft')
  const baseline = await run('doc.things.length')
  assert.equal(await run('chatInput'), '')
  await run('acts.paste()')
  const pasted = await run(
    '({sheets:doc.sheets.length, kinds:current().map(o=>o.kind), source:one()?.chart?.composition?.series.map(k=>k.sheet), id:doc.sheets[1]?.id, toast:$("#toast")?.textContent})',
  )
  assert.equal(pasted.sheets, 2, JSON.stringify(pasted))
  assert.deepEqual(pasted.kinds, ['chart'])
  assert.notEqual(pasted.id, 'measurements')
  assert.deepEqual(pasted.source, [pasted.id, pasted.id])
  await run('engine.validate(doc)')

  await run('acts.undo()')
  assert.equal(await run('doc.sheets.length'), 1)
  await click('.ft-tab[data-tab="' + first + '"] .ft-name')
  await p.waitForFunction((k) => activeDraft === k, first)
  assert.deepEqual(await run('[doc.name,past.length,zoom,dx,dy,sel,chatInput]'), [
    name1,
    firstCount,
    1.28,
    45,
    -29,
    ['trace'],
    'First graph',
  ])
  await click('#ftAll')
  await p.locator('#ftFind').fill('Fluorescence')

  await p.locator('#ftFind').press('Enter')
  await p.waitForFunction((k) => activeDraft === k, other)
  assert.equal(await run('future.length'), 1)
  await run('acts.redo()')
  assert.equal(await run('doc.things.length'), baseline + 1)
  await run('change(()=>doc.name="Figure <B> & signal")')
  assert.equal(await run('$(".ft-active .ft-name").textContent'), 'Figure <B> & signal')
  await p.keyboard.press('Control+Alt+ArrowLeft')
  await p.waitForFunction((k) => activeDraft === k, first)
  await click('.ft-tab[data-tab="' + other + '"] .ft-close')
  await wait('!$$(".ft-name").some(b=>b.textContent.includes("Figure <B>"))')
  assert.equal(await run('activeDraft'), first)
  assert.equal(await run('(async()=> (await draftRead("' + other + '")).sheets.length)()'), 2)
  await run('showHome()')
  await wait('!home.hidden&&$(".figureCard")')
  await p.getByRole('button', { name: 'Open Figure <B> & signal', exact: true }).click()
  await p.waitForFunction((k) => activeDraft === k, other)
  assert.equal(await run('doc.sheets.length'), 2)
  await click('.ft-active .ft-close')
  await p.waitForFunction((k) => activeDraft === k, first)
})
