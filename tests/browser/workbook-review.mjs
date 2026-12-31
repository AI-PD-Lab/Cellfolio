import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
import { readFileSync } from 'node:fs'
import { zipSync, strToU8 } from 'fflate'
const parts = JSON.parse(readFileSync(new URL('../fixtures/workbook.json', import.meta.url)))
const zipped = (obj = parts) =>
  Buffer.from(
    zipSync(
      Object.fromEntries(
        Object.entries(obj).map(([k, v]) => [k, strToU8(typeof v === 'string' ? v : JSON.stringify(v))]),
      ),
    ),
  )

await inStudio(async ({ page: p, run, click, wait }) => {
  await p.setViewportSize({ width: 1472, height: 914 })
  await run("replaceDoc(engine.validate({name:'Recovery',w:1280,h:850,things:[]}))")
  const submit = '#labOverlay [type=submit]'
  const record = async () => {
    await p.setInputFiles('#open', {
      name: 'Study results.prism',
      mimeType: 'application/zip',
      buffer: zipped(),
    })
    await p.waitForSelector('#wbRecover')
    await click('#wbRecover')
  }
  const ready = async () => {
    await wait('!$("#labOverlay [type=submit]").disabled&&$("#wpPaper")&&$("#wpPaper img")?.complete')
  }
  await record()
  await ready()
  assert.equal(await run('$("#wpTotal").innerText'), '3 panels · 5 sheets')
  assert.equal(await run('document.querySelector("[data-wp-item=\\"3\\"]").disabled'), true)
  await click('[data-wp-tab=analyses]')
  await click('[data-wp-item="0"]')
  await click('[data-wp-item="2"]')
  await ready()
  await click('[data-wp-view=compare]')
  assert.equal(await p.locator('#wpPaper td').filter({ hasText: 'Agrees' }).count(), 5)
  await click('[data-wp-tab=records]')
  await click('[data-wp-item="0"]')
  await wait('$("#wpTotal").innerText.includes("6 sheets")')
  await click('[data-wp-view=page]')
  await ready()
  await p.locator('[data-wp-field=arrangement]').selectOption('feature')
  await ready()
  await click(submit)
  await wait('!$("#lab").open')
  assert.equal(await run('doc.things.filter(t=>t.chart).length'), 7)
  assert.equal(await run('doc.sheets.length'), 6)
  assert.equal(await run('doc.sheets.filter(s=>s.source).length'), 1)
  assert.equal(await run('doc.things.filter(t=>t.chart?.composition).length'), 1)
  await record()
  await ready()
  assert.equal(await run('document.querySelector("[data-wp-field=destination]").options.length'), 1)
  await click('[data-wp=clear]')
  await wait('$("#labOverlay [type=submit]").disabled')
  await click('[data-wp-tab=records]')
  await click('[data-wp-item="1"]')
  await wait('$("#wpPaper details")&&!$("#labOverlay [type=submit]").disabled')
  await click('#wpPaper details summary')
  await wait('$("#wpPaper td")')
  await click(submit)
  await wait('!$("#lab").open')
  assert.equal(await run('doc.sheets.length'), 7)
  assert.equal(await run('doc.things.filter(t=>t.chart).length'), 7)
})
