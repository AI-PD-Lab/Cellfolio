import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run(
    'openDataLab({method:"xy",view:"split",table:{name:"Readings",headers:["Subject","Visit","Score"],rows:[[1,2,4],[2,3,7],[1,1,2],[2,1,1],[1,3,6],[2,2,9]]}})',
  )
  const ready = () =>
    wait(
      '$("#dlPreview svg")&&!$("#lab .lab-accept").disabled && !$("#dlPreview").classList.contains("is-pending")',
    )
  await ready()
  await click('#lab [data-cmd=columns]:visible')
  const win = (k) => p.locator('#fcFields [data-window-key="' + k + '"]')
  const field = p.locator('#fcText')
  await click('[data-fold="fcWindowfcText"] summary')
  await win('metric').selectOption('SUM')
  await win('order').selectOption('B')
  await win('frame').selectOption('before')
  await win('name').fill('Cumulative')
  await click('#fcFields [data-window-place=add]')
  await wait('$("#fcOutput table")')
  assert.match(await field.inputValue(), /SUM\(C\) OVER A ORDER BY B ROWS UNBOUNDED PRECEDING/)
  await win('metric').selectOption('MEAN')
  await win('frame').selectOption('near')
  await win('name').fill('Centered mean')
  await click('#fcFields [data-window-place=add]')
  await wait('$("#fcOutput table")&&$("#fcOutput").textContent.includes("Centered mean")')
  await win('metric').scrollIntoViewIfNeeded()

  await click('#labOverlay button[type=submit]')
  await wait('$("#labOverlay").hidden')
  await ready()
  const cell = (i, j) => p.locator('[data-rc="' + i + ',' + j + '"]')
  assert.equal(await cell(0, 3).inputValue(), '6')
  assert.equal(await cell(0, 4).inputValue(), '4')
  assert.equal(await cell(5, 3).inputValue(), '10')
  await click('#lab .lab-accept')
  await wait('!$("#lab").open&&doc.sheets.at(-1)?.formulas.count===2')
  assert.ok(await run('doc.sheets.at(-1).formulas.tokens.some(v=>v.heading==="Visit")'))
})
