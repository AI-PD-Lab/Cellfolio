import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  const sl = (k) => p.locator('[data-slval="' + k + '"]'),
    cmd = (k) => click('#lab [data-cmd="' + k + '"]:visible')
  const ready = async () => {
    await wait('$("#slRoot")?.getAttribute("aria-busy")==="false"')
    const err = await p.locator('#labOverlay .lab-error').innerText()
    assert(!err, err)
  }
  const scanApply = async () => {
    await click('.lab-pop [type=submit]')
    await wait(
      '!$("#lab").open||$("#labOverlay")?.hidden||document.querySelector("#labOverlay .lab-error")?.textContent',
    )
    assert(
      await run('!$("#lab").open||$("#labOverlay")?.hidden'),
      await run('$("#labOverlay .lab-error")?.textContent'),
    )
  }
  const set = async (k, v) => {
    const field = sl(k)
    if (await field.evaluate((e) => e.tagName === 'SELECT')) await field.selectOption('' + v)
    else {
      await field.fill('' + v)
      await field.press('Tab')
    }
    await ready()
  }
  await run("openImageLab({command:'lineScan'})")
  await ready()
  await set('view', 'Kymograph')
  await scanApply()
  await wait('!!$(".il-graph svg image")')
  const over = async (host) => {
    const tag = p.locator(host + ' svg image').first()
    const box = await tag.boundingBox()
    await p.mouse.move(box.x + 0.501 * box.width, box.y + 0.501 * box.height)
    await wait(
      '!!document.querySelector("' +
        host +
        ' .scanValue")&&!document.querySelector("' +
        host +
        ' .scanValue").hidden',
    )
    const v = await p.locator(host + ' .scanValue').innerText()
    assert.match(v, /Distance .*26\.17.+Time .*11.*Intensity/)
  }
  await over('.il-graph')

  await cmd('placeGraph')
  await scanApply()
  await wait('!$("#lab").open&&doc.things.length>=2')
  assert.deepEqual(await run('doc.things.map(o=>o.kind)'), ['image', 'chart'])
  const data = await run('doc.things[1].chart.plot.raster')
  assert.equal(data.height, 45)

  await run('sel=[doc.things[1].id];paint();openDataLab({target:one()})')
  await wait('!!$("#dlPreview svg")')

  const style = (k) => p.locator('[data-bind="style.' + k + '"]')
  await style('heat').selectOption('ember')
  await style('scanPixels').check()
  await p.waitForTimeout(300)
  await wait('!!document.querySelector("#dlPreview svg image[image-rendering]")')
  await over('#dlPreview')
  await style('horizontal').check()
  await p.waitForTimeout(320)
  await over('#dlPreview')
  await style('horizontal').uncheck()
  await style('heat').selectOption('viridis')
  await p.waitForTimeout(320)
  await click('.lab-accept')
  await wait('!$("#lab").open')
  assert.equal(await run('doc.things[1].chart.style.heat'), 'viridis')
  assert.equal(await run('doc.things[1].chart.plot.raster.ramp'), 'night')

  await run('openImageLab({target:doc.things[0]})')
  await wait('$("#ilBitmap").naturalWidth>0&&!$("#labStatus").classList.contains("lab-busy")')
  await cmd('leftView:history')
  await cmd('editStep:0')
  await wait('!$("#labStatus").classList.contains("lab-busy")')
  await cmd('lineScan')
  await ready()
  assert.equal(await sl('view').inputValue(), 'Kymograph')
  await set('width', 8)
  await scanApply()
  await cmd('accept')
  await wait('!$("#lab").open')
  assert.equal(await run('doc.things[1].chart.style.heat'), 'viridis')
  assert.notEqual(await run('doc.things[1].chart.plot.raster.values'), data.values)
})
