import assert from 'node:assert/strict'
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

  await cmd('choice').selectOption({ label: 'Columns inside a selection' })
  await ready()
  const map = cmd('geometry')
  const count = async () => await map.locator('g[data-map]').count()
  assert.equal(await count(), 3)
  await cmd('preview').locator('[data-map="1"]').first().focus()
  await wait('document.querySelector(".ijm-review figcaption").innerText.includes("Column 2")')
  await map.locator('g[data-map="0"] rect').click()
  assert.match(
    await cmd('source').evaluate((el) => el.value.slice(el.selectionStart, el.selectionEnd)),
    /makeRectangle/,
  )
  await map.locator('g[data-map="1"] rect').click()
  assert.match(
    await cmd('source').evaluate((el) => el.value.slice(el.selectionStart, el.selectionEnd)),
    /Roi.translate/,
  )
  await p.setViewportSize({ width: 1000, height: 730 })
  await p.setViewportSize({ width: 735, height: 660 })
  assert.ok(await map.isVisible())
  assert.ok(await p.locator('.lab-pop [type=submit]').isVisible())
  assert.ok(
    await run(
      'Array.from(document.querySelectorAll(".ijm-editor,.ijm-main,.ijm-review,.ijm-preview")).every(x=>x.scrollWidth<=x.clientWidth+1)',
    ),
  )
  await p.setViewportSize({ width: 1420, height: 926 })
  await cmd('source').fill('makeRectangle(37,71,249,159);')
  await ready()
  await submit()
  await valid()
  await step('imageRecorder')
  await ready()
  await cmd('choice').selectOption({ label: 'Columns inside a selection' })
  await ready()
  await cmd('preview').locator('[data-map="1"]').first().focus()
  await wait('document.querySelector(".ijm-review figcaption").innerText.includes("Column 2")')
  const first = await map.locator('g').first().locator('rect').getAttribute('x')
  assert.equal(first, '41')
  await cmd('mode').selectOption('replace')
  await ready()
  assert.equal(await map.locator('g').first().locator('rect').getAttribute('x'), '8')
  assert.match(await cmd('preview').innerText(), /117 × 284 px at 8, 8/)
  await cmd('mode').selectOption('append')
  await ready()
  assert.equal(await map.locator('g').first().locator('rect').getAttribute('x'), '41')
  await submit()
  await valid()

  assert.equal(await p.locator('#ilHistory .il-step').count(), 7)
  await step('imageRecorder')
  await ready()
  await cmd('mode').selectOption('append')
  await ready()
  await cmd('source').fill('n=roiManager("count");roiManager("Select",n-1);Roi.move(10,14);run("Measure");')
  await ready()
  assert.match(await cmd('preview').innerText(), /75 × 151 px at 10, 14/)
  await cmd('source').fill('makeOval(1,2,20,20);run("Fit Ellipse");getSelectionBounds(x,y,w,h);')
  await wait('document.querySelector(".ijm-issue")')
  assert.equal(await map.isVisible(), false)
  assert.equal(await p.locator('.lab-pop [type=submit]').isDisabled(), true)
})
