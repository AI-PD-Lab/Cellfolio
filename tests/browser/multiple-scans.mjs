import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  const sl = (k) => p.locator('[data-slval="' + k + '"]'),
    btn = (k) => click('[data-sl="' + k + '"]'),
    cmd = (k) => click('#lab [data-cmd="' + k + '"]:visible')
  const ready = async () => {
    await wait('$("#slRoot")?.getAttribute("aria-busy")==="false"')
    const err = await p.locator('#labOverlay .lab-error').innerText()
    assert(!err, err)
  }
  const scanApply = async () => {
    await click('.lab-pop [type=submit]')
    await wait('$("#labOverlay").hidden||document.querySelector("#labOverlay .lab-error")?.textContent')
    assert(await run('$("#labOverlay").hidden'), await run('$("#labOverlay .lab-error")?.textContent'))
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
  await cmd('lineScan')
  await ready()
  await set('c', '1')
  await set('view', 'Kymograph')
  await set('width', 7)
  await scanApply()
  await wait('document.querySelectorAll("[data-bind=plot] option").length===2')
  const plots = p.locator('[data-bind=plot]')
  assert.equal(await plots.inputValue(), '1')
  await plots.selectOption('0')
  await cmd('editLastScan')
  await ready()
  assert.equal(await sl('c').inputValue(), '0')
  await set('width', 9)
  await scanApply()
  assert.equal(await plots.inputValue(), '0')
  await cmd('editLastScan')
  await ready()
  assert.equal(await sl('width').inputValue(), '9')
  await scanApply()
  await plots.selectOption('1')
  await cmd('editLastScan')
  await ready()
  assert.equal(await sl('c').inputValue(), '1')
  assert.equal(await sl('width').inputValue(), '7')
  await scanApply()
  await cmd('accept')
  await wait('!$("#lab").open&&doc.things.length>0')
  assert.deepEqual(await run('doc.things[0].imageLab.recipe.steps.map(s=>[s.position.c,s.params.width])'), [
    [0, 9],
    [1, 7],
  ])
})
