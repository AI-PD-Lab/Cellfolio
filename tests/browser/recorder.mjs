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

  const cmd = (k) => p.locator('[data-ijm="' + k + '"]')
  const press = (k) => cmd(k).click()
  const ready = async () => {
    await wait(
      '!document.querySelector(".lab-pop [type=submit]").disabled || document.querySelector(".ijm-issue")',
    )
    assert.equal(await p.locator('.ijm-issue').count(), 0, await cmd('preview').innerText())
  }
  const submit = async () => {
    await click('.lab-pop [type=submit]')
    await wait('$("#labOverlay").hidden || document.querySelector(".lab-pop p.lab-error")?.innerText')
    assert.ok(
      await run('$("#labOverlay").hidden'),
      await run('document.querySelector(".lab-pop p.lab-error")?.innerText'),
    )
  }
  await step('leftView:history')
  await step('imageRecorder')
  await ready()
  assert.equal(await cmd('preview').locator('[data-line]').count(), 5)

  await cmd('source').fill('run("Gaussian Blur...", "sigma=1");')
  await ready()
  assert.match(await cmd('preview').innerText(), /Image Lab/)
  await cmd('native').check()
  await ready()
  assert.match(await cmd('preview').innerText(), /ImageJ tools/)
  await cmd('native').uncheck()
  await ready()
  await cmd('source').fill('run("Measure");\nrun("Open...", "open=forbidden.jpg");')
  await wait('document.querySelector(".ijm-issue")')
  await click('.ijm-issue [data-line]')
  assert.equal(await cmd('source').evaluate((el) => el.selectionStart), 16)
  await cmd('choice').selectOption('1')
  await ready()

  await submit()
  await valid()
  assert.equal(await p.locator('#ilHistory .il-step').count(), 5)
  await step('imageRecorder')
  await ready()
  assert.equal(await cmd('mode').inputValue(), 'replace')
  const [file] = await Promise.all([p.waitForEvent('download'), press('save')])
  assert.match(file.suggestedFilename(), /\.ijm$/)
  await cmd('search').fill('gaussian blur')
  await p.locator('[data-add^="run"][data-add*="Gaussian Blur..."]').first().click()
  await ready()
  assert.equal(await cmd('preview').locator('[data-line]').count(), 6)
  await submit()
  await valid()
  assert.equal(await p.locator('#ilHistory .il-step').count(), 6)
  await step('undo')
  await valid()
  assert.equal(await p.locator('#ilHistory .il-step').count(), 5)
  await step('imageRecorder')
  await ready()
  await cmd('upload').setInputFiles({
    name: 'Steps.ijm',
    mimeType: 'text/plain',
    buffer: Buffer.from('run("Add...", "value=3 stack");'),
  })
  await wait('document.querySelector("[data-ijm=mode]").value==="append"')
  await ready()
  await submit()
  await valid()
  await step('accept')
  await wait('!$("#lab").open')
  const data = await run('doc.things.at(-1).imageLab')
  assert.equal(data.recipe.steps[5].op, 'math.add')
  assert.equal(data.recipe.steps[3].roi.x, 110)
})
