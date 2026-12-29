import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run('openImageLab()')
  const step = (cmd) => click('#lab [data-cmd="' + cmd + '"]:visible')
  const ready = async () => {
    await wait(
      '$("#labOverlay .lab-error")?.textContent || ($("#labOverlay .primary")&&!$("#labOverlay .primary").disabled&&$(".il-sequence-screen img").naturalWidth>0)',
    )
    assert.equal(await run('$("#labOverlay .lab-error").textContent'), '')
  }
  await wait('$("#ilBitmap").naturalWidth>0')
  await step('play:z')
  await ready()
  const current = await run('$(".il-sequence-transport input").value')
  await p.waitForTimeout(475)
  assert.notEqual(await run('$(".il-sequence-transport input").value'), current)
  await step('seqPlay')

  await step('seqMode:sheet')
  await ready()

  await p.locator('[data-bind="series.axis"]').selectOption('c')
  await ready()

  await click('#labOverlay .primary')
  await wait('$("#labOverlay").hidden')
  await step('accept')
  await wait('!$("#lab").open')
  assert.equal(await run('doc.things.at(-1).imageLab.recipe.presentation.axis'), 'c')
  assert((await run('doc.things.at(-1).w/doc.things.at(-1).h')) > 3.5)
  await click('[data-a=editImageLab]')
  await wait('$("#ilBitmap").naturalWidth>0')
  await step('panels')
  await ready()
  await step('seriesRemove')
  await wait('$("#labOverlay").hidden')
  await step('accept')
  await wait('!$("#lab").open')
  assert.equal(await run('doc.things.at(-1).imageLab.recipe.presentation'), undefined)
  assert(Math.abs((await run('doc.things.at(-1).w/doc.things.at(-1).h')) - 4 / 3) < 1e-4)

  console.log('✓ Stack playback, merged channel grid, editing and restoring single-plane images')
})
