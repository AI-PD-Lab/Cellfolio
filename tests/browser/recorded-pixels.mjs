import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { unzipSync, strFromU8 } from 'fflate'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  await p.setViewportSize({ width: 1420, height: 926 })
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

  await cmd('choice').selectOption({ label: 'Highlight bright pixels' })
  await ready()
  const reads = cmd('preview').locator('.ijm-reading')
  assert.equal(await reads.count(), 2)
  const raw = await reads.first().innerText()
  assert.match(raw, /Mean.+SD/)
  await cmd('controls').locator('[type=checkbox]').first().check()
  await ready()
  assert.notEqual(await reads.first().innerText(), raw)
  assert.match(await reads.last().innerText(), /Threshold/)
  assert.equal(await cmd('preview').locator('[data-step]').count(), 4)
  await reads.first().click()
  assert.match(
    await cmd('source').evaluate((el) => el.value.slice(el.selectionStart, el.selectionEnd)),
    /getRawStatistics/,
  )
  await p.setViewportSize({ width: 735, height: 660 })
  await p.setViewportSize({ width: 1420, height: 926 })
  await cmd('choice').selectOption({ label: 'Compare two strips' })
  await ready()
  assert.equal(await reads.count(), 4)
  assert.match(await reads.last().innerText(), /Mean · Row 2/)
  await submit()
  await valid()
  assert.equal(await p.locator('#ilHistory .il-step').count(), 3)
  await step('imageRecorder')
  await ready()
  await cmd('mode').selectOption('append')
  await cmd('source').fill(
    'v = getResult("Mean", nResults-1); makeRectangle(0,0,20,20); getRawStatistics(n,m); setMinAndMax(0,maxOf(m,v));',
  )
  await ready()
  assert.match(await cmd('preview').innerText(), /Pixels 400/)
  assert.match(await reads.nth(1).innerText(), /Mean · Row 2/)
  await cmd('mode').selectOption('replace')
  await wait('document.querySelector(".ijm-issue")')
  assert.match(await cmd('preview').innerText(), /Measure/)
  assert.equal(await reads.count(), 0)
  assert.equal(await p.locator('.lab-pop [type=submit]').isDisabled(), true)
  await cmd('mode').selectOption('append')
  await ready()
  await submit()
  await valid()
  await step('imageRecorder')
  await ready()
  await cmd('choice').selectOption({ label: 'Highlight bright pixels' })
  await ready()
  await cmd('batch').click()
  await step('current')
  await step('checkFiles')
  await wait('!!document.querySelector("[data-view-plan]")')
  assert.match(await p.locator('[data-plan]').innerText(), /Mean.+SD/)
  await step('standard')
  await wait(
    '!!document.querySelector(".il-delivery [data-cmd=zip]") || !!document.querySelector(".lab-pop .lab-error").textContent',
  )
  assert.match(await p.locator('.il-progress').textContent(), /1 complete · 0 failed/)
  const [file] = await Promise.all([p.waitForEvent('download'), step('zip')])
  const archive = unzipSync(readFileSync(await file.path()))
  const key = Object.keys(archive).find((k) => /Recorder readings.*csv/.test(k))
  assert.ok(key)
  assert.match(strFromU8(archive[key]), /getRawStatistics/)
  assert.match(strFromU8(archive[key]), /getThreshold/)
})
