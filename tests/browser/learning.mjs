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
    '(()=>{const c=document.createElement("canvas");c.width=192;c.height=144;const ctx=c.getContext("2d");ctx.fillStyle="#11141a";ctx.fillRect(0,0,192,144);ctx.fillStyle="#f1c289";for(let i=0;i<8;i++){ctx.beginPath();ctx.arc(64+Math.sin(i*3)*47,12+16*i,9,0,7);ctx.fill()}ctx.beginPath();ctx.arc(130,72,48,0,7);ctx.fill();return c.toDataURL()})()',
  )
  const buffer = Buffer.from(src.split(',')[1], 'base64')
  await p.locator('#ilFile').setInputFiles([{ name: 'Training.png', mimeType: 'image/png', buffer }])
  await valid()
  const choose = async (id, label) => {
    await p.locator('#ilSearch').fill(label)
    await step('op:segment.' + id)
    await valid()
  }
  const px = (k) => p.locator('[data-px="' + k + '"]')
  const press = (k) => px(k).click()
  const ready = async () => {
    await wait('document.querySelector(".learn-progress")?.hidden')
    assert.equal(await p.locator('.lab-pop .lab-error').innerText(), '')
  }
  const submit = async () => {
    await click('.lab-pop [type=submit]')
    await wait('$("#labOverlay").hidden')
  }
  await choose('train_classifier', 'Train Pixel')
  await step('learn')
  await ready()
  const box = await p.locator('.learn-editor canvas').boundingBox()
  assert.ok(box.width > 480 && box.height > 260)
  const scale = 0.96 * Math.min(box.width / 192, box.height / 144)
  const point = (x, y) => [
    box.x + box.width / 2 + (x - 96) * scale,
    box.y + box.height / 2 + (y - 72) * scale,
  ]
  const stroke = async (i, x, y, j, k) => {
    await click('[data-class="' + i + '"]')
    await p.mouse.move(...point(x, y))
    await p.mouse.down()
    await p.mouse.move(...point(j, k), { steps: 20 })
    await p.mouse.up()
  }
  await stroke(0, 11, 11, 30, 33)
  await stroke(1, 111, 58, 136, 51)
  await px('name').fill('Object')
  await p.keyboard.press('Tab')
  await press('undo')
  await press('redo')
  await press('preview')
  await ready()
  assert.match(await px('results').innerText(), /Random forest/)

  await press('check')
  await stroke(0, 24, 106, 38, 122)
  await stroke(1, 138, 88, 162, 94)
  await press('preview')
  await ready()
  assert.match(await px('results').innerText(), /check pixels matched/)

  await px('display').selectOption('uncertainty')
  await ready()
  assert.match(await px('results').innerText(), /flagged/)

  await submit()
  await step('apply')
  await valid()
  await choose('assess', 'Check classifier')
  await step('apply')
  await valid()
  await step('downloads')
  await p.locator('#labOverlay select').selectOption('classifier')
  const [file] = await Promise.all([p.waitForEvent('download'), submit()])
  assert.match(file.suggestedFilename(), /\.cftrain$/)
  await step('accept')
  await wait('!$("#lab").open')
  const data = await run('doc.things.at(-1).imageLab')
  assert.equal(data.recipe.steps[0].rois.length, 4)
  assert.equal(data.recipe.steps[0].params.classes, 'background,Object')
  assert.equal(data.recipe.steps[1].op, 'segment.assess')
  await run('openImageLab({target:doc.things.at(-1)})')
  await wait('$("#ilBitmap").naturalWidth>0')
  await valid()
  await step('leftView:history')
  await step('editStep:0')
  await valid()
  await step('learn')
  await ready()
  assert.equal(await p.locator('[data-class="1"] b').innerText(), '1')
  await press('check')
  assert.equal(await p.locator('[data-class="0"] b').innerText(), '1')
  await click('.lab-pop [data-cmd=dismiss]')
  await step('discard')
  await step('leftView:tools')
  await choose('restore_training', 'Reuse classifier')
  const [chooser] = await Promise.all([p.waitForEvent('filechooser'), step('loadTraining')])
  await chooser.setFiles(await file.path())
  await wait('document.querySelector(".it-action")?.textContent.includes("training loaded")')
  await step('apply')
  await valid()
  await step('accept')
  await wait('!$("#lab").open')
  assert.equal(await run('doc.things.at(-1).imageLab.recipe.steps.at(-1).op'), 'segment.restore_training')
})
