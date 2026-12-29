import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

await inStudio(async ({ page, run, click, wait, temp }) => {
  const xml =
    '<GraphPadPrismFile><Table ID="T"><Title>Growth</Title><YColumn><Title>A</Title><Subcolumn><d>8</d><d>12</d><d>9</d></Subcolumn></YColumn><YColumn><Title>B</Title><Subcolumn><d>12</d><d>14</d><d>11</d></Subcolumn></YColumn></Table><Table ID="S"><Title>Delay</Title><YColumn><Title>PT</Title><Subcolumn><d>2</d><d>3</d><d Excluded="1">39</d></Subcolumn></YColumn></Table></GraphPadPrismFile>'
  const field = (k) => page.locator('#labOverlay [data-bind="' + k + '"]')
  const submit = () => click('#labOverlay [type=submit]')
  const close = () => wait('!$("#lab").open')
  const save = () => click('#lab [data-cmd=saveOnly]')
  const open = () => click('#lab [data-cmd=exportData]')
  await page.setInputFiles('#open', {
    name: 'My results.pzfx',
    mimeType: 'application/xml',
    buffer: Buffer.from(xml),
  })
  await page.waitForSelector('#wbToggle')
  assert.equal(await page.locator('.wb-which').count(), 2)
  await click('#wbToggle')
  await submit()
  await page.getByText('Import notes', { exact: true }).waitFor()
  assert.match(await page.locator('#labOverlay').innerText(), /1 excluded/)
  await submit()
  await wait('$("#labOverlay").hidden')
  await page.waitForSelector('#dlGridWrap input')
  await open()
  await field('wbRange').selectOption('book')
  for (const format of ['xlsx', 'pzfx']) {
    if (format === 'pzfx') {
      await open()
      await field('wbRange').selectOption('book')
    }
    await field('wbFormat').selectOption(format)
    const awaiting = page.waitForEvent('download')
    await submit()
    const result = await awaiting
    const filepath = path.join(temp, 'data.' + format)
    await result.saveAs(filepath)
    const bytes = await readFile(filepath)
    if (format === 'xlsx') assert.equal(bytes.subarray(0, 2).toString(), 'PK')
    else assert.match(bytes.toString(), /<Title>Delay<\/Title>/)
    await wait('$("#labOverlay").hidden')
  }
  await save()
  await close()
  assert.deepEqual(await run('doc.sheets.map(t=>t.name)'), ['Growth', 'Delay'])
  assert.deepEqual(await run('doc.sheets[1].rows'), [[2], [3], [null]])
  await run('openDataLab()')
  await page.setInputFiles('#dlFile', path.join(temp, 'data.xlsx'))
  await click('#wbToggle')
  await submit()
  await wait('$("#labOverlay").hidden')
  await save()
  await close()
  assert.deepEqual(await run('doc.sheets.map(t=>t.name)'), ['Growth', 'Delay', 'Growth 2', 'Delay 2'])
  assert.deepEqual(await run('doc.sheets[0].rows'), await run('doc.sheets[2].rows'))
  console.log('Workbook import and selection, exclusions, Excel and Prism exports and reimport passed')
})
