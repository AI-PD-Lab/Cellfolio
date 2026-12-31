import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { unzipSync, strFromU8 } from 'fflate'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  await run('openImageLab()')
  await wait('$("#ilBitmap").naturalWidth>0')
  const step = (cmd) => click('#lab [data-cmd="' + cmd + '"]:visible')
  const cmd = (k) => p.locator('[data-ijm="' + k + '"]'),
    field = (k) => p.locator('[data-parameter][aria-label="' + k + '"]')
  const ready = async () => {
    await wait(
      '!document.querySelector(".lab-pop [type=submit]").disabled || document.querySelector(".ijm-issue")',
    )
    assert.equal(await p.locator('.ijm-issue').count(), 0, await cmd('preview').innerText())
  }
  await step('leftView:history')
  await step('imageRecorder')
  await ready()
  await cmd('choice').selectOption({ label: 'Adjustable measurement rows' })
  await ready()
  await field('Shape').selectOption('Rectangle')
  await field('Keep regions').uncheck()
  await ready()
  await cmd('batch').click()
  await step('current')
  const sizes = [
    [320, 180],
    [240, 240],
    [144, 110],
  ]
  const inputs = []
  for (const [w, h] of sizes) {
    const png = await p.evaluate(
      ([w, h]) => {
        const c = document.createElement('canvas')
        c.width = w
        c.height = h
        const ctx = c.getContext('2d')
        ctx.fillStyle = '#2244aa'
        ctx.fillRect(0, 0, w, h)
        ctx.fillStyle = '#17cc99'
        ctx.fillRect(31, 35, 63, 41)
        return c.toDataURL()
      },
      [w, h],
    )
    inputs.push({
      name: 'Field ' + w + '.png',
      mimeType: 'image/png',
      buffer: Buffer.from(png.split(',')[1], 'base64'),
    })
  }
  await p.locator('#batchFiles').setInputFiles(inputs)
  const job = (k) => p.locator('[data-job="' + k + '"]')
  for (const [j, g] of ['Input', 'Group 1', 'Group 1', 'Group 2'].entries())
    await job(j).locator('input').fill(g)
  assert.equal(await p.locator('.il-batch [data-cmd=standard]').isDisabled(), true)
  await step('checkFiles')
  await wait('!!document.querySelector("[data-view-plan]")')
  for (const [i, w] of [80, 64, 48, 28].entries()) {
    await p.locator('[data-view-plan]').selectOption(String(i))
    assert.ok((await p.locator('[data-plan]').innerText()).includes('Rectangle · ' + w + ' × ' + w + ' px'))
  }
  await step('standard')
  await wait(
    '!!document.querySelector(".il-delivery [data-cmd=zip]") || !!document.querySelector(".lab-pop .lab-error").textContent',
  )
  assert.match(await p.locator('.il-progress').textContent(), /4 complete · 0 failed/)
  const [file] = await Promise.all([p.waitForEvent('download'), step('zip')])
  const archive = unzipSync(readFileSync(await file.path()))
  assert.equal(Object.keys(archive).filter((k) => k.endsWith('.png')).length, 4)
  assert.equal(Object.keys(archive).filter((k) => k.endsWith('.cfrecipe')).length, 4)
  assert.equal(JSON.parse(strFromU8(archive['Steps/004 Field 144.cfrecipe'])).recipe.steps[1].roi.w, 28)
  await step('tables')
  await wait('!!document.querySelector("#lab.dl")')
  assert.deepEqual(await run('doc.sheets.map(s=>s.rows.length)'), [4, 12])
  assert.equal(await run('doc.sheets[1].rows.at(-1)[2]'), 'Group 2')
  console.log(
    'PASS · Resolve steps for four source sizes and export separate recipes, images and pooled tables',
  )
})
