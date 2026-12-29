import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run('openImageLab()')
  const step = (cmd) => click('#lab [data-cmd="' + cmd + '"]:visible')
  const valid = async () => {
    await p.waitForTimeout(330)
    await wait('!$("#labStatus").classList.contains("lab-busy")')
    const err = await run('$("#labStatus").textContent')
    assert(!(await run('$("#labStatus").classList.contains("lab-error")')), err)
  }
  await wait('$("#ilBitmap").naturalWidth>0')

  const src = await run(
    '(()=>{const c=document.createElement("canvas");c.width=120;c.height=100;c.getContext("2d").drawImage($("#ilBitmap"),0,0,c.width,c.height);return c.toDataURL()})()',
  )
  const buffer = Buffer.from(src.split(',')[1], 'base64')
  await p
    .locator('#ilFile')
    .setInputFiles(
      ['Overview A.png', 'Overview B.png'].map((name) => ({ name, mimeType: 'image/png', buffer })),
    )
  await valid()
  const search = (text) => p.locator('#ilSearch').fill(text)
  await search('B-spline registration')
  await step('op:registration.spline_align')
  await step('markPairs')
  await wait('document.querySelector(".reg-view img")?.naturalWidth>0')
  for (const [x, y] of [
    [0.25, 0.25],
    [0.6, 0.47],
    [0.5, 0.75],
  ]) {
    for (const i of [0, 1]) {
      const rect = await p.locator('.reg-view img').nth(i).boundingBox()
      await p.mouse.click(rect.x + x * rect.width, rect.y + y * rect.height)
    }
  }
  assert.equal(await p.locator('.reg-dot').count(), 6)
  await click('.reg-editor [data-action=delete]')
  assert.equal(await p.locator('.reg-dot').count(), 4)
  await click('.reg-editor [data-action=undo]')
  assert.equal(await p.locator('.reg-dot').count(), 6)

  await click('.lab-pop [type=submit]')
  await valid()
  await step('apply')
  await valid()
  await search('Stitch a tile grid')
  await step('op:registration.tile_grid')
  await p.locator('[data-bind="arg.images"]').fill('1, 2')
  await p.keyboard.press('Tab')
  await step('arrangeTiles')
  await wait('document.querySelector(".reg-tile img")?.naturalWidth>0')
  await click('.reg-side [data-pick="1"]')
  await p.locator('[data-reg=x]').fill('120')
  await p.keyboard.press('Tab')
  await p.locator('[data-reg=refine]').uncheck()
  await p.locator('.reg-mosaic').focus()
  await p.keyboard.press('ArrowUp')
  assert.equal(await p.locator('[data-reg=y]').inputValue(), '-1')
  await click('.reg-editor [data-action=undo]')
  assert.equal(await p.locator('[data-reg=y]').inputValue(), '0')

  await click('.lab-pop [type=submit]')
  await valid()
  await step('apply')
  await valid()
  await step('downloads')
  assert.match(await p.locator('.lab-pop').innerText(), /registered tile positions/)
  await click('.lab-pop [data-cmd=dismiss]')
  await step('accept')
  await wait('!$("#lab").open')
  const data = await run('doc.things.at(-1).imageLab')
  assert.equal(data.recipe.steps[1].op, 'registration.tile_collection')
  assert.equal(data.recipe.steps[0].op, 'registration.spline_align')
  assert.equal(data.recipe.steps[0].params.source_landmarks.split('\n').length, 3)
  assert.equal(data.recipe.steps[1].params.refine, false)
  assert.match(data.recipe.steps[1].params.positions, /120, 0/)
})
