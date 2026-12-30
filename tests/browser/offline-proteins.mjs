import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  let downloads = 0
  await p.route('**/api/structure*', async (r) => {
    downloads++
    await r.abort()
  })
  await p.route('https://files.rcsb.org/**', async (r) => {
    downloads++
    await r.abort()
  })
  await run('acts.proteinIcon()')
  await wait('$("#prFind")&&$("#prLibrary img")?.naturalWidth>0')
  assert.equal(await p.locator('#prLibrary button[data-pr-code]').count(), 169)
  assert.ok(
    await run(
      'Array.from($("#prLibrary").querySelectorAll("[data-pr-code]")).every(o=>o.scrollHeight<=o.clientHeight+1&&o.clientHeight>=120)',
    ),
  )

  await p.locator('#prFind').fill('Ubiquitin')
  await wait('$("#prLibrary [data-pr-code=\\"1UBQ\\"]")?.innerText.includes("1UBQ")')
  await click('[data-pr-code="1UBQ"]')
  await wait('$("#prScene svg")&&$("#prSummary").textContent.includes("76 positions")')

  await click('#pr-save')
  await click('#dialog button.primary')
  await wait('!dialog.open&&one()?.pdbCode==="1UBQ"')
  assert.ok(await run('one().trace.drawing.chains[0].secondary.includes("HHHH")'))
  await run('acts.proteinIcon()')
  await click('#prArchive summary')
  await p.locator('#pdbEntry').fill('PDB_00004HHB')
  await click('#prArchive button.primary')
  await wait('$("#prScene svg")&&$("#prSummary").textContent.includes("4 chains")')
  await click('#dialog [data-a="close"]')
  await run('addIcon("p1UBQ")')
  await wait('one()?.key==="p1UBQ"')
  await click('[data-a="editProtein"]')
  await wait('!!$("#prScene svg")')
  await click('[data-pr="tab:turn"]')
  await click('[data-pr="angle:Right"]')
  await click('#dialog button.primary')
  await wait('!dialog.open&&one()?.pdbCode==="1UBQ"&&one()?.trace?.drawing')
  assert.equal(await run('one().kind'), 'image')
  assert.ok(await run('Math.abs(one().trace.view.yaw)===90'))
  await run('acts.undo()')
  assert.equal(await run('one()?.key||doc.things.at(-1)?.key'), 'p1UBQ')
  await run('acts.proteinIcon()')
  await p.setViewportSize({ width: 620, height: 680 })
  await p.locator('#prFind').fill('test coding')
  await click('#prLibrary [data-pr-open]')
  await wait('$("#prArchive").open')

  assert.ok(await run('dialog.scrollWidth<=dialog.clientWidth+1'))
  assert.equal(downloads, 0)
})
