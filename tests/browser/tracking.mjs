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

  await step('examples')
  await p.locator('#labOverlay select').selectOption('timelapse')
  await click('.lab-pop [type=submit]')
  await wait('$("#labOverlay").hidden')
  await valid()
  const start = async () => {
    await step('tracks')
    await wait(
      'document.querySelector(".it-callout")?.hidden||document.querySelector(".lab-pop .lab-error")?.textContent',
    )
    assert.equal(await p.locator('.lab-pop .lab-error').innerText(), '')
  }
  const it = (k) => p.locator('[data-it="' + k + '"]')
  const press = async (k) => await it(k).click()
  const use = async () => {
    await click('.lab-pop [type=submit]')
    await wait('$("#labOverlay").hidden')
    await step('apply')
    await valid()
  }
  const choose = async (id, label) => {
    await p.locator('#ilSearch').fill(label)
    await step('op:tracking.' + id)
  }
  await start()
  const canvas = await p.locator('.it-editor canvas').boundingBox()
  for (let i = 0; i < 5; i++) {
    await p.mouse.click(
      canvas.x + canvas.width * (0.4 + i * 0.045),
      canvas.y + canvas.height * (0.4 + i * 0.032),
    )
    await wait(
      'document.querySelector("[data-it=time]").value===' +
        JSON.stringify(String(i + 1)) +
        '&&!document.querySelector(".lab-pop [type=submit]").disabled',
    )
  }
  assert.match(await it('summary').innerText(), /5 spots · 4 links/)
  await press('undo')
  assert.match(await it('summary').innerText(), /4 spots · 3 links/)
  await press('redo')
  await it('name').fill('Test path')
  await p.keyboard.press('Tab')
  await press('move')
  await it('x').fill('102.5')
  await p.keyboard.press('Tab')
  await press('focus')

  await use()
  await choose('motion', 'Mean squared')
  await step('apply')
  await valid()

  await step('downloads')
  await p.locator('#labOverlay select').selectOption('trackmate')
  const [file] = await Promise.all([p.waitForEvent('download'), click('.lab-pop [type=submit]')])
  assert.match(file.suggestedFilename(), /\.xml$/)
  await wait('$("#labOverlay").hidden')
  await step('accept')
  await wait('!$("#lab").open')
  const data = await run('doc.things.at(-1).imageLab')
  assert.equal(data.recipe.steps[1].op, 'tracking.motion')
  assert.ok(JSON.parse(data.recipe.steps[0].params.changes).some((cmd) => cmd.action === 'style'))
  await run('openImageLab({target:doc.things.at(-1)})')
  await wait('$("#ilBitmap").naturalWidth>0')
  await valid()
  await start()
  assert.match(await it('path').innerText(), /Test path/)
  await click('.lab-pop [data-cmd=dismiss]')
  await step('discard')
  await choose('load_model', 'Import track model')
  const [chooser] = await Promise.all([p.waitForEvent('filechooser'), step('trackXML')])
  await chooser.setFiles(await file.path())
  await wait('document.querySelector(".it-action").textContent.includes("model loaded")')
  await step('apply')
  await valid()
  await choose('track', 'Track')
  await step('apply')
  await valid()
  await start()
  assert.match(await it('summary').innerText(), /479 spots/)
  await it('path').selectOption({ index: 1 })

  await click('.lab-pop [data-cmd=dismiss]')
  await step('discard')
  await choose('profiles', 'Plot trajectories')
  await step('apply')
  await valid()
  assert.equal(await p.locator('#ilTables [data-bind=plot] option:checked').innerText(), 'XY paths')

  await step('placeGraph')
  await click('.lab-pop [type=submit]')
  await wait('!$("#lab").open')
  const plotted = await run('doc.things.filter(t=>t.chart?.plot?.title==="XY paths").at(-1)?.chart')
  assert.equal(plotted.plot.series.length, 34)
  assert.equal(plotted.style.tones.length, 34)
})
