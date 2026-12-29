import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run('openImageLab()')
  const step = (cmd) => click('#lab [data-cmd="' + cmd + '"]:visible')
  await wait('$("#ilBitmap").naturalWidth>0')
  await step('batch')
  await step('current')
  await step('current')
  await p.locator('[aria-label="Group for image 1"]').fill('Control')
  await p.locator('[aria-label="Group for image 2"]').fill('Treated')
  await step('standard')
  await wait('!$(".il-delivery").hidden||$("#labOverlay .lab-error").textContent')
  assert.equal(await run('$("#labOverlay .lab-error").textContent'), '')

  assert.equal(await p.locator('.job-complete').count(), 2)
  const save = p.waitForEvent('download')
  await step('zip')
  await (await save).saveAs(path.join(temp, 'cf-batch.zip'))
  await step('tables')
  await wait('!!$("#dlSheetBar")?.childElementCount')
  await wait('!$("#labStatus").classList.contains("lab-busy")')

  assert.equal(await run('doc.sheets.at(-1).rows[1][2]'), 'Treated')

  assert(
    !(await run(
      '[...document.querySelectorAll(".dl-columns .lab-check")].some(x=>x.textContent.includes("Batch index")&&x.querySelector("input").checked)',
    )),
  )
  console.log('✓ Process a batch, group file results, download a report and inspect pooled tables')
})
