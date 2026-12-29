import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run('openImageLab()')
  const step = (cmd) => click('#lab [data-cmd="' + cmd + '"]:visible')
  const valid = async () => {
    await p.waitForTimeout(380)
    await wait('!$("#labStatus").classList.contains("lab-busy")')
    const err = await run('$("#labStatus").textContent')
    assert(!(await run('$("#labStatus").classList.contains("lab-error")')), err)
  }
  await wait('$("#ilBitmap").naturalWidth>0')
  const drag = async (x, y, x2, y2) => {
    const e = await p.locator('#ilFrame').boundingBox()
    const to = (a, b) => [e.x + (a * e.width) / 400, e.y + (b * e.height) / 300]
    await p.mouse.move(...to(x, y))
    await p.mouse.down()
    await p.mouse.move(...to(x2, y2), { steps: 10 })
    await p.mouse.up()
    await valid()
  }
  const save = async () => {
    await step('saveRegion')
    await click('#labOverlay .primary')
    await valid()
  }
  await step('tool:rect')
  await drag(50, 90, 160, 180)
  await save()
  await step('tool:oval')
  await drag(120, 115, 266, 242)
  await save()
  await step('selectRegion:0')
  await valid()
  await step('tool:move')
  await drag(160, 180, 180, 210)
  await drag(100, 135, 118, 126)
  await p.keyboard.press('ArrowDown')
  await valid()

  await step('selectRegion:1')
  await valid()
  await step('selectRegion:0')
  await valid()

  assert.equal(await p.locator('[data-bind="roi.x"]').inputValue(), '68')
  assert.equal(await p.locator('[data-bind="roi.y"]').inputValue(), '82')
  await step('roiSave')
  const dl = p.waitForEvent('download')
  await click('#labOverlay .primary')
  const res = await dl
  const name = path.join(temp, 'shapes.zip')
  await res.saveAs(name)
  await valid()
  await step('clearRegions')
  await valid()
  const picker = p.waitForEvent('filechooser')
  await step('roiOpen')
  await (await picker).setFiles(name)
  await click('#labOverlay .primary')
  await valid()
  assert.equal(await p.locator('.il-rois .lab-row').count(), 2)
  await step('op:regions.combine')
  await p.locator('[data-bind="arg.operation"]').selectOption('Subtract from first')
  await p.locator('[data-bind="arg.add"]').check()
  await valid()
  await step('apply')
  await valid()
  await step('side:region')

  assert.equal(await p.locator('.il-rois .lab-row').count(), 3)
  await step('op:regions.trace')
  await valid()
  await step('apply')
  await valid()

  await step('accept')
  await wait('!$("#lab").open')
  assert.equal(await run('doc.things.at(-1).imageLab.recipe.steps[0].rois[0].w'), 130)

  console.log('✓ Region editing, Fiji ZIP import and export, subtraction and intensity profiles')
})
