import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  await p.setViewportSize({ width: 1450, height: 1110 })
  await run('openImageLab()')
  const step = (cmd) => click('#lab [data-cmd="' + cmd + '"]:visible')
  const arg = (k) => p.locator('#ilSettings [data-bind="arg.' + k + '"]')
  const cmd = (k) => p.locator('[data-ijm="' + k + '"]')
  const ready = async () => {
    await wait(
      '!document.querySelector(".lab-pop [type=submit]").disabled || document.querySelector(".ijm-issue")',
    )
    assert.equal(await p.locator('.ijm-issue').count(), 0, await cmd('preview').innerText())
  }
  const valid = async () => {
    await p.waitForTimeout(360)
    await wait('!$("#labStatus").classList.contains("lab-busy")')
    const err = await run('$("#labStatus").textContent')
    assert(!(await run('$("#labStatus").classList.contains("lab-error")')), err)
  }
  const submit = async () => {
    await click('.lab-pop [type=submit]')
    await wait('$("#labOverlay").hidden || document.querySelector(".lab-pop p.lab-error")?.innerText')
    assert.ok(
      await run('$("#labOverlay").hidden'),
      await run('document.querySelector(".lab-pop p.lab-error")?.innerText'),
    )
    await valid()
  }
  await wait('$("#ilBitmap").naturalWidth>0')
  await step('leftView:history')
  await step('imageRecorder')
  await ready()

  const choose = async (label) => {
    await cmd('choice').selectOption({ label })
    await ready()
  }
  const reads = cmd('preview').locator('.ijm-reading')
  await choose('Attach a caption to an outline')
  assert.equal(await reads.count(), 1)
  assert.match(await reads.first().innerText(), /Annotation bounds/)
  await reads.first().click()
  assert.match(
    await cmd('source').evaluate((e) => e.value.slice(e.selectionStart, e.selectionEnd)),
    /Overlay.getBounds/,
  )
  await submit()
  assert.equal(await p.locator('#ilHistory .il-step').count(), 6)
  await step('imageRecorder')
  await ready()
  assert.match(await cmd('source').inputValue(), /Overlay.moveSelection/)
  await cmd('mode').selectOption('append')
  await cmd('source').fill(
    'n = Overlay.size; Overlay.getBounds(0,x,y,w,h); if(n==3){Overlay.activateSelection(0);run("Measure");}',
  )
  await p.locator('[data-read-pixels]').click()
  await ready()
  assert.equal(await reads.count(), 2)
  assert.match(await reads.first().innerText(), /Annotation count[\s\S]+3/)
  await cmd('mode').selectOption('replace')
  await wait('document.querySelector(".ijm-issue")')
  assert.equal(await p.locator('.lab-pop [type=submit]').isDisabled(), true)
  await choose('Label and measure two fields')
  await cmd('mode').selectOption('replace')
  await ready()
  await submit()
  assert.equal(await p.locator('#ilHistory .il-step').count(), 7)
  await step('view:table')
  const rows = p.locator('#ilTables .lab-results tbody tr')
  assert.equal(await rows.count(), 2)
  assert.match(await rows.nth(1).innerText(), /Field 2/)
  await step('view:image')
  await step('side:region')
  await step('op:overlay.edit')
  await valid()
  await arg('action').selectOption('Move to')
  await valid()
  await step('annotationPick:2')
  await valid()
  assert.equal(await arg('indices').inputValue(), '2')
  const before = +(await arg('target_x').inputValue())
  const box = await p.locator('#ilBitmap').boundingBox()
  await p.mouse.click(box.x + box.width * 0.36, box.y + box.height * 0.15)
  await valid()
  assert(+(await arg('target_x').inputValue()) < before)
  await step('apply')
  await valid()
  await step('accept')
  await wait('!$("#lab").open')
  const steps = await run('doc.things.at(-1).imageLab.recipe.steps')
  assert.equal(steps.length, 8)
  const move = steps.at(-1).params
  assert.equal(move.action, 'Move to')
  assert.equal(move.indices, '2')
  assert(move.target_x > 1 && move.target_x < before && move.target_y > 1)
})
